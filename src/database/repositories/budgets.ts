import type { AppDb } from '../database';
import { makeId, nowIso } from '../database';
import { currencyRows } from '../../utils/currency';
import { mainCurrency } from './accounts';

export async function saveBudget(
  db: AppDb,
  input: {
    month_key: string;
    category_id?: string | null;
    amount_minor: number;
    /** Each currency has its own plan; the main currency when not given. */
    currency?: string;
  },
): Promise<void> {
  const currency = input.currency ?? (await mainCurrency(db));
  if (!currencyRows.some(([code]) => code === currency))
    throw new Error('Choose a valid currency.');
  const ts = nowIso();
  await db.runAsync(
    "INSERT OR REPLACE INTO budgets (id, month_key, category_id, amount_minor, currency, created_at, updated_at, sync_status, ownership) VALUES (COALESCE((SELECT id FROM budgets WHERE month_key = ? AND ifnull(category_id, ?) = ifnull(?, ?) AND currency = ? AND deleted_at IS NULL), ?), ?, ?, ?, ?, ?, ?, ?, 'USER');",
    input.month_key,
    'TOTAL',
    input.category_id ?? null,
    'TOTAL',
    currency,
    makeId('budget'),
    input.month_key,
    input.category_id ?? null,
    input.amount_minor,
    currency,
    ts,
    ts,
    'LOCAL',
  );
}
