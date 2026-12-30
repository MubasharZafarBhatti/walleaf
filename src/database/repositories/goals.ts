import type { AppDb } from '../database';
import { makeId, nowIso } from '../database';
import type { Goal, GoalEntry } from '../../types/models';
import { currencyRows } from '../../utils/currency';
import { requireActiveAccount } from './common';
import { mainCurrency } from './accounts';

export async function saveGoal(
  db: AppDb,
  input: {
    name: string;
    target_amount_minor: number;
    initial_saved_minor: number;
    target_date?: string | null;
    linked_account_id?: string | null;
    note?: string | null;
    /** Used when no account is linked; a linked account decides the currency. */
    currency?: string;
  },
): Promise<string> {
  if (!input.name.trim()) throw new Error('Enter a goal name.');
  if (
    !Number.isSafeInteger(input.target_amount_minor) ||
    input.target_amount_minor <= 0
  )
    throw new Error('Enter a target amount greater than zero.');
  if (
    !Number.isSafeInteger(input.initial_saved_minor) ||
    input.initial_saved_minor < 0
  )
    throw new Error('Enter a valid saved amount.');
  if (input.linked_account_id)
    await requireActiveAccount(db, input.linked_account_id);
  const linked = input.linked_account_id
    ? await db.getFirstAsync<{ currency: string }>(
        'SELECT currency FROM accounts WHERE id = ?;',
        input.linked_account_id,
      )
    : null;
  const currency =
    linked?.currency ?? input.currency ?? (await mainCurrency(db));
  if (!currencyRows.some(([code]) => code === currency))
    throw new Error('Choose a valid currency.');
  const id = makeId('goal');
  const ts = nowIso();
  await db.runAsync(
    'INSERT INTO goals (id, name, target_amount_minor, initial_saved_minor, target_date, linked_account_id, note, currency, created_at, updated_at, sync_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);',
    id,
    input.name.trim(),
    input.target_amount_minor,
    input.initial_saved_minor,
    input.target_date ?? null,
    input.linked_account_id ?? null,
    input.note ?? null,
    currency,
    ts,
    ts,
    'LOCAL',
  );
  return id;
}
export async function saveGoalEntry(
  db: AppDb,
  input: {
    goal_id: string;
    type: GoalEntry['type'];
    amount_minor: number;
    occurred_on: string;
    note?: string | null;
  },
): Promise<string> {
  const id = makeId('goal_entry');
  if (input.type !== 'ADD' && input.type !== 'WITHDRAW')
    throw new Error('Choose whether to add or withdraw money.');
  if (!Number.isSafeInteger(input.amount_minor) || input.amount_minor <= 0)
    throw new Error('Enter an amount greater than zero.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.occurred_on))
    throw new Error('Enter a valid date.');
  await db.withExclusiveTransactionAsync(async (txn) => {
    const goal = await txn.getFirstAsync<Goal>(
      'SELECT * FROM goals WHERE id = ? AND deleted_at IS NULL;',
      input.goal_id,
    );
    if (!goal) throw new Error('Goal no longer exists.');
    if (goal.is_archived) throw new Error('Archived goals cannot be changed.');
    const entries = await txn.getAllAsync<GoalEntry>(
      'SELECT * FROM goal_entries WHERE goal_id = ? AND deleted_at IS NULL;',
      goal.id,
    );
    const savedMinor =
      goal.initial_saved_minor +
      entries.reduce(
        (total, entry) =>
          total +
          (entry.type === 'WITHDRAW'
            ? -entry.amount_minor
            : entry.amount_minor),
        0,
      );
    if (input.type === 'WITHDRAW' && input.amount_minor > savedMinor)
      throw new Error(
        `You can withdraw up to ${savedMinor} minor units currently tracked in this goal.`,
      );
    const ts = nowIso();
    await txn.runAsync(
      'INSERT INTO goal_entries (id, goal_id, type, amount_minor, occurred_on, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?);',
      id,
      input.goal_id,
      input.type,
      input.amount_minor,
      input.occurred_on,
      input.note?.trim() || null,
      ts,
      ts,
    );
  });
  return id;
}

export async function updateGoal(
  db: AppDb,
  id: string,
  expectedUpdatedAt: string,
  input: Pick<
    Goal,
    | 'name'
    | 'target_amount_minor'
    | 'target_date'
    | 'linked_account_id'
    | 'note'
  >,
): Promise<void> {
  const name = input.name.trim();
  if (!name) throw new Error('Enter a goal name.');
  if (
    !Number.isSafeInteger(input.target_amount_minor) ||
    input.target_amount_minor <= 0
  )
    throw new Error('Enter a target amount greater than zero.');
  await db.withExclusiveTransactionAsync(async (txn) => {
    const goal = await txn.getFirstAsync<Goal>(
      'SELECT * FROM goals WHERE id = ? AND deleted_at IS NULL;',
      id,
    );
    if (!goal) throw new Error('Goal no longer exists.');
    if (goal.is_archived) throw new Error('Archived goals cannot be edited.');
    if (goal.updated_at !== expectedUpdatedAt)
      throw new Error('Goal changed. Reopen it before editing.');
    if (input.linked_account_id)
      await requireActiveAccount(txn, input.linked_account_id);
    if (
      input.linked_account_id &&
      (
        await txn.getFirstAsync<{ currency: string }>(
          'SELECT currency FROM accounts WHERE id = ?;',
          input.linked_account_id,
        )
      )?.currency !== goal.currency
    )
      throw new Error("Link an account that uses the goal's currency.");
    const entries = await txn.getAllAsync<GoalEntry>(
      'SELECT * FROM goal_entries WHERE goal_id = ? AND deleted_at IS NULL;',
      id,
    );
    const savedMinor =
      goal.initial_saved_minor +
      entries.reduce(
        (total, entry) =>
          total +
          (entry.type === 'WITHDRAW'
            ? -entry.amount_minor
            : entry.amount_minor),
        0,
      );
    if (input.target_amount_minor < savedMinor)
      throw new Error(
        'The target cannot be lower than the amount already saved.',
      );
    await txn.runAsync(
      'UPDATE goals SET name = ?, target_amount_minor = ?, target_date = ?, linked_account_id = ?, note = ?, updated_at = ?, sync_status = ? WHERE id = ?;',
      name,
      input.target_amount_minor,
      input.target_date ?? null,
      input.linked_account_id ?? null,
      input.note?.trim() || null,
      new Date(
        Math.max(Date.now(), Date.parse(goal.updated_at) + 1),
      ).toISOString(),
      'LOCAL',
      id,
    );
  });
}

export async function archiveGoal(
  db: AppDb,
  id: string,
  expectedUpdatedAt: string,
): Promise<void> {
  await db.withExclusiveTransactionAsync(async (txn) => {
    const goal = await txn.getFirstAsync<Goal>(
      'SELECT * FROM goals WHERE id = ? AND deleted_at IS NULL;',
      id,
    );
    if (!goal) throw new Error('Goal no longer exists.');
    if (goal.is_archived) return;
    if (goal.updated_at !== expectedUpdatedAt)
      throw new Error('Goal changed. Reopen it before archiving.');
    await txn.runAsync(
      'UPDATE goals SET is_archived = 1, updated_at = ?, sync_status = ? WHERE id = ?;',
      new Date(
        Math.max(Date.now(), Date.parse(goal.updated_at) + 1),
      ).toISOString(),
      'LOCAL',
      id,
    );
  });
}

export async function restoreGoal(
  db: AppDb,
  id: string,
  expectedUpdatedAt: string,
): Promise<void> {
  await db.withExclusiveTransactionAsync(async (txn) => {
    const goal = await txn.getFirstAsync<Goal>(
      'SELECT * FROM goals WHERE id = ? AND deleted_at IS NULL;',
      id,
    );
    if (!goal) throw new Error('Goal no longer exists.');
    if (goal.updated_at !== expectedUpdatedAt)
      throw new Error('Goal changed. Reopen it before restoring.');
    if (!goal.is_archived) throw new Error('This goal is already active.');
    // Reference accounts may be archived; restoring tracking moves no money.
    await txn.runAsync(
      'UPDATE goals SET is_archived = 0, updated_at = ?, sync_status = ? WHERE id = ?;',
      new Date(
        Math.max(Date.now(), Date.parse(goal.updated_at) + 1),
      ).toISOString(),
      'LOCAL',
      id,
    );
  });
}

export async function deleteEmptyGoal(
  db: AppDb,
  id: string,
  expectedUpdatedAt: string,
): Promise<void> {
  await db.withExclusiveTransactionAsync(async (txn) => {
    const goal = await txn.getFirstAsync<Goal>(
      'SELECT * FROM goals WHERE id = ? AND deleted_at IS NULL;',
      id,
    );
    if (!goal) throw new Error('Goal no longer exists.');
    if (goal.updated_at !== expectedUpdatedAt)
      throw new Error('Goal changed. Reopen it before deleting.');
    const history = await txn.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) as count FROM goal_entries WHERE goal_id = ? AND deleted_at IS NULL;',
      id,
    );
    if ((history?.count ?? 0) > 0 || goal.initial_saved_minor > 0)
      throw new Error(
        'Goals with saved money or history must be archived to preserve their record.',
      );
    await txn.runAsync(
      'UPDATE goals SET deleted_at = ?, updated_at = ? WHERE id = ?;',
      nowIso(),
      nowIso(),
      id,
    );
  });
}
