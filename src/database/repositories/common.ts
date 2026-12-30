import type { AppDb } from '../database';
import { nowIso } from '../database';

type Table =
  | 'accounts'
  | 'categories'
  | 'transactions'
  | 'budgets'
  | 'people'
  | 'person_entries'
  | 'subscriptions'
  | 'goals'
  | 'planned_payments'
  | 'groups';
export const active = 'deleted_at IS NULL';

export async function requireActiveAccount(
  db: AppDb,
  id: string | null | undefined,
): Promise<void> {
  if (
    !id ||
    !(await db.getFirstAsync(
      'SELECT id FROM accounts WHERE id = ? AND deleted_at IS NULL AND is_archived = 0;',
      id,
    ))
  )
    throw new Error('Choose an active account.');
}

export async function requireActivePerson(
  db: AppDb,
  id: string | null | undefined,
): Promise<void> {
  if (
    !id ||
    !(await db.getFirstAsync(
      'SELECT id FROM people WHERE id = ? AND deleted_at IS NULL AND is_archived = 0;',
      id,
    ))
  )
    throw new Error('Choose an active person.');
}

export async function requireActiveCategory(
  db: AppDb,
  id: string | null | undefined,
  type: 'EXPENSE' | 'INCOME',
): Promise<void> {
  if (
    !id ||
    !(await db.getFirstAsync(
      'SELECT id FROM categories WHERE id = ? AND type = ? AND deleted_at IS NULL AND is_archived = 0;',
      id,
      type,
    ))
  )
    throw new Error(`Choose an active ${type.toLowerCase()} category.`);
}

export async function softDelete(
  db: AppDb,
  table: Table,
  id: string,
): Promise<void> {
  if (table === 'transactions' || table === 'person_entries')
    throw new Error(
      'Financial records must be changed through their complete activity.',
    );
  if (table === 'groups')
    throw new Error(
      'Use Archive Group to preserve historical expenses and members.',
    );
  if (table === 'subscriptions')
    throw new Error('Use Cancel Tracking to preserve subscription history.');
  await db.runAsync(
    `UPDATE ${table} SET deleted_at = ?, updated_at = ? WHERE id = ?;`,
    nowIso(),
    nowIso(),
    id,
  );
}
