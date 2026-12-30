import type { AppDb } from '../../database/database';
import type { Transaction } from '../../types/models';
import { makeId } from '../../utils/id';
import { todayLocal } from '../../utils/date';
import { isActivityDate } from '../activity/ActivityService';

// Signed expense credits use the original account and category. The cash and
// spending effects both belong to the day the money was actually returned.
export function refundBalance(purchase: Transaction, rows: Transaction[]) {
  const refunds = rows.filter(
    (r) =>
      !r.deleted_at &&
      r.source === 'REFUND' &&
      r.financial_event_id === 'refund:' + purchase.id,
  );
  const returned = refunds.reduce((n, r) => n - r.amount_minor, 0);
  return { refunds, returned, remaining: purchase.amount_minor - returned };
}

export async function recordRefund(
  db: AppDb,
  purchase: Transaction,
  expectedRemaining: number,
  amount: number,
  date: string,
) {
  await db.withExclusiveTransactionAsync(async (txn) => {
    const current = await txn.getFirstAsync<Transaction>(
      'SELECT t.* FROM transactions t JOIN accounts a ON a.id=t.account_id WHERE t.id=? AND t.deleted_at IS NULL AND a.deleted_at IS NULL AND a.is_archived=0',
      purchase.id,
    );
    if (
      !current ||
      current.updated_at !== purchase.updated_at ||
      current.type !== 'EXPENSE' ||
      current.source !== 'MANUAL' ||
      current.group_id
    )
      throw Error('Reopen an active manual expense to refund it.');
    if (
      !isActivityDate(date) ||
      date < current.occurred_on ||
      date > todayLocal()
    )
      throw Error('Choose a date from the purchase through today.');
    const link = 'refund:' + current.id;
    const rows = await txn.getAllAsync<Transaction>(
      "SELECT * FROM transactions WHERE financial_event_id=? AND source='REFUND' AND deleted_at IS NULL",
      link,
    );
    const { remaining } = refundBalance(current, rows);
    if (
      remaining !== expectedRemaining ||
      !Number.isSafeInteger(amount) ||
      amount <= 0 ||
      amount > remaining
    )
      throw Error(
        'The refundable balance changed. Reopen the purchase and check the amount.',
      );
    const now = new Date().toISOString();
    await txn.runAsync(
      "INSERT INTO transactions (id,type,source,amount_minor,account_id,category_id,title,occurred_on,financial_event_id,created_at,updated_at) VALUES (?,'EXPENSE','REFUND',?,?,?,?,?,?,?,?)",
      makeId('tx'),
      -amount,
      current.account_id,
      current.category_id ?? null,
      'Refund · ' + current.title,
      date,
      link,
      now,
      now,
    );
  });
}

export async function undoRefund(db: AppDb, refund: Transaction) {
  await db.withExclusiveTransactionAsync(async (txn) => {
    const now = new Date().toISOString();
    const result = await txn.runAsync(
      "UPDATE transactions SET deleted_at=?, updated_at=? WHERE id=? AND updated_at=? AND source='REFUND' AND deleted_at IS NULL AND account_id IN (SELECT id FROM accounts WHERE is_archived=0 AND deleted_at IS NULL)",
      now,
      now,
      refund.id,
      refund.updated_at,
    );
    if (result.changes !== 1)
      throw Error('Reopen the refund and check the account is active.');
  });
}
