import type { AppDb } from '../database';
import { makeId, nowIso } from '../database';
import type { PersonEntry, Transaction } from '../../types/models';
import {
  requireActiveAccount,
  requireActivePerson,
  requireActiveCategory,
} from './common';
import { receivedAmountFor } from './accounts';

export async function saveTransaction(
  db: AppDb,
  input: Omit<
    Transaction,
    'id' | 'created_at' | 'updated_at' | 'deleted_at' | 'sync_status'
  >,
): Promise<string> {
  if(input.source==='REFUND')throw new Error('Use Record refund on the original purchase.');
  if(input.type!=='ADJUSTMENT' && (!Number.isSafeInteger(input.amount_minor)||input.amount_minor<=0))
    throw new Error('Enter a valid positive amount.');
  if (input.cash_effect_minor != null)
    throw new Error(
      'Shared cash effects must be posted through SharedExpenseService.',
    );
  if (input.type === 'ADJUSTMENT')
    throw new Error('Use Adjust Balance to record a balance correction.');
  await requireActiveAccount(db, input.account_id);
  if (input.type === 'TRANSFER') {
    await requireActiveAccount(db, input.destination_account_id);
    if (input.destination_account_id === input.account_id)
      throw new Error('Choose different accounts.');
  }
  const destinationAmount = await receivedAmountFor(db, input);
  if (input.type === 'EXPENSE' || input.type === 'INCOME')
    await requireActiveCategory(db, input.category_id, input.type);
  const id = makeId('tx');
  const ts = nowIso();
  await db.runAsync(
    'INSERT INTO transactions (id, type, amount_minor, account_id, destination_account_id, destination_amount_minor, category_id, title, note, occurred_on, source, group_id, financial_event_id, created_at, updated_at, sync_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);',
    id,
    input.type,
    input.amount_minor,
    input.account_id,
    input.destination_account_id ?? null,
    destinationAmount,
    input.category_id ?? null,
    input.title.trim(),
    input.note ?? null,
    input.occurred_on,
    input.source,
    input.group_id ?? null,
    input.financial_event_id ?? null,
    ts,
    ts,
    'LOCAL',
  );
  return id;
}

export async function savePerson(
  db: AppDb,
  name: string,
  note = '',
): Promise<string> {
  const cleanName = name.trim();
  if (!cleanName) throw new Error('Enter a person name.');
  let id = '';
  await db.withExclusiveTransactionAsync(async (txn) => {
    const existing = await txn.getFirstAsync<{
      id: string;
      is_archived: number;
    }>(
      'SELECT id, is_archived FROM people WHERE lower(trim(name)) = lower(?) AND deleted_at IS NULL LIMIT 1;',
      cleanName,
    );
    if (existing?.is_archived)
      throw new Error('A person with this name is archived.');
    if (existing) {
      id = existing.id;
      return;
    }
    id = makeId('person');
    const ts = nowIso();
    await txn.runAsync(
      'INSERT INTO people (id, name, note, created_at, updated_at, sync_status) VALUES (?, ?, ?, ?, ?, ?);',
      id,
      cleanName,
      note.trim() || null,
      ts,
      ts,
      'LOCAL',
    );
  });
  return id;
}
export async function savePersonEntry(
  db: AppDb,
  input: Omit<
    PersonEntry,
    'id' | 'created_at' | 'updated_at' | 'deleted_at' | 'sync_status'
  >,
): Promise<string> {
  await requireActiveAccount(db, input.account_id);
  await requireActivePerson(db, input.person_id);
  const id = makeId('entry');
  const ts = nowIso();
  await db.runAsync(
    'INSERT INTO person_entries (id, person_id, type, amount_minor, account_id, title, note, occurred_on, split_group_id, financial_event_id, created_at, updated_at, sync_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);',
    id,
    input.person_id,
    input.type,
    input.amount_minor,
    input.account_id,
    input.title.trim(),
    input.note ?? null,
    input.occurred_on,
    input.split_group_id ?? null,
    input.financial_event_id ?? null,
    ts,
    ts,
    'LOCAL',
  );
  return id;
}
