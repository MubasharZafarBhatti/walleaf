import type { AppDb } from '../database';
import type {
  Account,
  Budget,
  Category,
  Goal,
  GoalEntry,
  Group,
  GroupMember,
  Person,
  PersonEntry,
  PlannedPayment,
  PlannedPaymentOccurrence,
  Settings,
  SplitParticipant,
  SplitGroup,
  Subscription,
  Transaction,
} from '../../types/models';
import { active } from './common';

/** Every account's currency, archived and removed ones included, so old records keep theirs. */
export async function listAccountCurrencies(
  db: AppDb,
): Promise<{ id: string; currency: string; name: string }[]> {
  return db.getAllAsync('SELECT id, currency, name FROM accounts;');
}

export async function listAccounts(db: AppDb): Promise<Account[]> {
  return db.getAllAsync(
    `SELECT * FROM accounts WHERE ${active} AND is_archived = 0 ORDER BY name;`,
  );
}
export async function listCategories(
  db: AppDb,
  type?: string,
): Promise<Category[]> {
  return db.getAllAsync(
    `SELECT * FROM categories WHERE ${active} ${type ? 'AND type = ?' : ''} ORDER BY name COLLATE NOCASE, name, id;`,
    ...(type ? [type] : []),
  );
}
export async function listTransactions(db: AppDb): Promise<Transaction[]> {
  return db.getAllAsync(
    `SELECT * FROM transactions WHERE ${active} ORDER BY occurred_on DESC, created_at DESC;`,
  );
}
export async function listBudgets(db: AppDb, month: string): Promise<Budget[]> {
  return db.getAllAsync(
    `SELECT * FROM budgets WHERE ${active} AND month_key = ? ORDER BY category_id IS NOT NULL, category_id;`,
    month,
  );
}
export async function listPeople(db: AppDb): Promise<Person[]> {
  return db.getAllAsync(
    `SELECT * FROM people WHERE ${active} AND is_archived = 0 ORDER BY name;`,
  );
}
export async function listAllPeople(db: AppDb): Promise<Person[]> {
  return db.getAllAsync(`SELECT * FROM people WHERE ${active} ORDER BY name;`);
}
export async function listPersonEntries(
  db: AppDb,
  personId?: string,
): Promise<PersonEntry[]> {
  return db.getAllAsync(
    `SELECT * FROM person_entries WHERE ${active} ${personId ? 'AND person_id = ?' : ''} ORDER BY occurred_on DESC, created_at DESC;`,
    ...(personId ? [personId] : []),
  );
}
export async function listSubscriptions(db: AppDb): Promise<Subscription[]> {
  return db.getAllAsync(
    `SELECT * FROM subscriptions WHERE ${active} ORDER BY next_renewal_date;`,
  );
}
export async function listSplitParticipants(
  db: AppDb,
  splitGroupId: string,
): Promise<SplitParticipant[]> {
  return db.getAllAsync(
    'SELECT s.*, coalesce(p.name, s.name) name FROM split_participants s LEFT JOIN people p ON p.id = s.person_id WHERE s.split_group_id = ? ORDER BY s.created_at;',
    splitGroupId,
  );
}
export async function listSplitGroups(
  db: AppDb,
  groupId?: string,
): Promise<SplitGroup[]> {
  return db.getAllAsync(
    `SELECT s.*, coalesce(p.name, s.payer_name) payer_name FROM split_groups s LEFT JOIN people p ON p.id = s.payer_person_id WHERE s.${active} ${groupId ? 'AND s.group_id = ?' : ''} ORDER BY s.occurred_on DESC, s.created_at DESC;`,
    ...(groupId ? [groupId] : []),
  );
}
export async function listGoals(
  db: AppDb,
  includeArchived = false,
): Promise<Goal[]> {
  return db.getAllAsync(
    `SELECT g.*, a.name AS linked_account_name FROM goals g LEFT JOIN accounts a ON a.id = g.linked_account_id WHERE g.${active} ${includeArchived ? '' : 'AND g.is_archived = 0'} ORDER BY g.is_archived, g.target_date IS NULL, g.target_date, g.name;`,
  );
}
export async function listGoalEntries(
  db: AppDb,
  goalId?: string,
): Promise<GoalEntry[]> {
  return db.getAllAsync(
    `SELECT * FROM goal_entries WHERE ${active} ${goalId ? 'AND goal_id = ?' : ''} ORDER BY occurred_on DESC, created_at DESC;`,
    ...(goalId ? [goalId] : []),
  );
}
export async function listGroups(
  db: AppDb,
  includeArchived = false,
): Promise<Group[]> {
  return db.getAllAsync(
    `SELECT g.*, COUNT(gm.id) as member_count FROM groups g LEFT JOIN group_members gm ON gm.group_id = g.id WHERE g.${active} ${includeArchived ? '' : 'AND g.is_archived = 0'} GROUP BY g.id ORDER BY g.name;`,
  );
}
export async function listGroupMembers(
  db: AppDb,
  groupId?: string,
): Promise<GroupMember[]> {
  return db.getAllAsync(
    `SELECT * FROM group_members ${groupId ? 'WHERE group_id = ?' : ''} ORDER BY created_at;`,
    ...(groupId ? [groupId] : []),
  );
}
export async function listPlannedPayments(
  db: AppDb,
): Promise<PlannedPayment[]> {
  return db.getAllAsync(
    `SELECT p.*, a.name AS account_name FROM planned_payments p LEFT JOIN accounts a ON a.id = p.account_id WHERE p.${active} ORDER BY CASE p.status WHEN 'ACTIVE' THEN 0 WHEN 'PAUSED' THEN 1 ELSE 2 END, p.next_due_date, p.name;`,
  );
}

export async function getPlannedPayment(
  db: AppDb,
  id: string,
): Promise<PlannedPayment | null> {
  return db.getFirstAsync(
    `SELECT * FROM planned_payments WHERE ${active} AND id = ?;`,
    id,
  );
}

export async function listPlannedPaymentOccurrences(
  db: AppDb,
  plannedPaymentId: string,
): Promise<PlannedPaymentOccurrence[]> {
  return db.getAllAsync(
    `SELECT o.*, t.deleted_at AS transaction_deleted_at,
       t.amount_minor AS transaction_amount_minor,
       t.type AS transaction_type,
       t.title AS transaction_title
     FROM planned_payment_occurrences o
     LEFT JOIN transactions t ON t.id = o.transaction_id
     WHERE o.planned_payment_id = ?
     ORDER BY o.scheduled_date DESC, o.created_at DESC;`,
    plannedPaymentId,
  );
}

export async function getSettings(db: AppDb): Promise<Settings> {
  const rows = await db.getAllAsync<{ key: keyof Settings; value: string }>(
    'SELECT key, value FROM app_settings;',
  );
  return rows.reduce(
    (settings, row) => ({ ...settings, [row.key]: row.value }),
    {} as Settings,
  );
}
