import type { AppDb } from '../database';
import { makeId, nowIso } from '../database';
import type { Subscription, SubscriptionPayment } from '../../types/models';
import {
  calculateNextRenewal,
  getSubscriptionDueStatus,
  validateSubscriptionInput,
  type SubscriptionInput,
} from '../../services/subscriptions/SubscriptionService';
import { todayLocal } from '../../utils/date';
import { newScheduleProvenance } from '../../services/planned/ScheduleProvenance';
import { isValidDateKey } from '../../services/planned/PlannedPaymentService';
import { requireActiveAccount, requireActiveCategory } from './common';
import { saveTransaction } from './ledger';

export async function saveSubscription(
  db: AppDb,
  input: SubscriptionInput,
  options: { recordToday?: boolean } = {},
): Promise<string> {
  validateSubscriptionInput(input);
  const paymentDate = todayLocal();
  if (
    options.recordToday &&
    (input.start_date !== paymentDate ||
      input.next_renewal_date !== paymentDate)
  )
    throw new Error(
      'Record Today requires a subscription starting today. Check the start date again.',
    );
  const id = makeId('sub');
  const ts = nowIso();
  await db.withExclusiveTransactionAsync(async (txn) => {
    await requireActiveAccount(txn, input.account_id);
    await requireActiveCategory(txn, input.category_id, 'EXPENSE');
    await txn.runAsync(
      'INSERT INTO subscriptions (id, name, amount_minor, category_id, account_id, frequency_type, frequency_interval, start_date, next_renewal_date, end_date, total_cycles, completed_cycles, reminder_enabled, reminder_days_before, cancellation_reminder_enabled, cancellation_reminder_date, status, note, created_at, updated_at, sync_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);',
      id,
      input.name.trim(),
      input.amount_minor,
      input.category_id,
      input.account_id,
      input.frequency_type,
      input.frequency_interval,
      input.start_date,
      input.next_renewal_date,
      input.end_date ?? null,
      input.total_cycles ?? null,
      0,
      input.reminder_enabled,
      input.reminder_days_before,
      input.cancellation_reminder_enabled,
      input.cancellation_reminder_date ?? null,
      'ACTIVE',
      input.note ?? null,
      ts,
      ts,
      'LOCAL',
    );
    await txn.runAsync(
      'UPDATE subscriptions SET recurrence_anchor_day = ?, schedule_provenance = ? WHERE id = ?;',
      Number(input.start_date.slice(8)),
      newScheduleProvenance(
        input.next_renewal_date,
        input.frequency_type,
        input.frequency_interval,
        input.end_date,
        input.total_cycles,
        Number(input.start_date.slice(8)),
      ),
      id,
    );
    if (options.recordToday)
      await recordSubscriptionPayment(txn, id, paymentDate, ts, paymentDate);
  });
  return id;
}
export async function getSubscription(db: AppDb, id: string) {
  return db.getFirstAsync<
    Subscription & { account_name: string | null; category_name: string | null }
  >(
    'SELECT s.*, a.name account_name, c.name category_name FROM subscriptions s LEFT JOIN accounts a ON a.id = s.account_id LEFT JOIN categories c ON c.id = s.category_id WHERE s.id = ? AND s.deleted_at IS NULL;',
    id,
  );
}

export async function listSubscriptionPayments(
  db: AppDb,
  id: string,
): Promise<SubscriptionPayment[]> {
  return db.getAllAsync<SubscriptionPayment>(
    `SELECT p.*, t.title transaction_title, t.amount_minor transaction_amount_minor, t.occurred_on transaction_date,
      CASE WHEN t.id IS NOT NULL AND t.deleted_at IS NULL THEN 1 ELSE 0 END transaction_available,
      a.name account_name, c.name category_name
     FROM subscription_payments p LEFT JOIN transactions t ON t.id = p.transaction_id AND t.financial_event_id = p.id AND t.source = 'SUBSCRIPTION' AND t.type = 'EXPENSE'
     LEFT JOIN accounts a ON a.id = t.account_id LEFT JOIN categories c ON c.id = t.category_id
     WHERE p.subscription_id = ? ORDER BY p.scheduled_date DESC, p.id;`,
    id,
  );
}

function nextSubscriptionVersion(sub: Subscription): string {
  return new Date(
    Math.max(Date.now(), Date.parse(sub.updated_at) + 1),
  ).toISOString();
}

export async function markSubscriptionPaid(
  db: AppDb,
  id: string,
  scheduledDate: string,
  expectedUpdatedAt: string,
  paymentDate = todayLocal(),
): Promise<string> {
  let transactionId = '';
  await db.withExclusiveTransactionAsync(async (txn) => {
    transactionId = await recordSubscriptionPayment(
      txn,
      id,
      scheduledDate,
      expectedUpdatedAt,
      paymentDate,
    );
  });
  return transactionId;
}

// The caller owns the transaction, including creation + an optional first payment.
// scheduledDate consumes one occurrence; paymentDate is when real cash moved.
async function recordSubscriptionPayment(
  txn: AppDb,
  id: string,
  scheduledDate: string,
  expectedUpdatedAt: string,
  paymentDate: string,
): Promise<string> {
  if (!isValidDateKey(paymentDate) || paymentDate > todayLocal())
    throw new Error('Payment date must be today or an earlier valid date.');
  const sub = await getSubscription(txn, id);
  if (!sub) throw new Error('Subscription no longer exists.');
  if (
    await txn.getFirstAsync(
      'SELECT id FROM subscription_payments WHERE subscription_id = ? AND scheduled_date = ?;',
      id,
      scheduledDate,
    )
  )
    throw new Error('This subscription occurrence was already paid.');
  if (
    sub.updated_at !== expectedUpdatedAt ||
    sub.next_renewal_date !== scheduledDate
  )
    throw new Error(
      'Subscription changed. Reopen it before recording payment.',
    );
  if (
    sub.status !== 'ACTIVE' ||
    getSubscriptionDueStatus(sub, todayLocal()).status === 'ENDED'
  )
    throw new Error('Only active subscriptions can be paid.');
  validateSubscriptionInput(sub);
  // For legacy definitions the original start date is the saved billing anchor.
  // No old financial records are inferred or backfilled.
  const anchor = sub.recurrence_anchor_day ?? Number(sub.start_date.slice(8));
  const next = calculateNextRenewal(
    scheduledDate,
    sub.frequency_type,
    sub.frequency_interval,
    anchor,
  );
  if (!/^\d{4}-\d{2}-\d{2}$/.test(next) || next <= scheduledDate)
    throw new Error('The next renewal is outside the supported date range.');
  const ended =
    (sub.end_date && next > sub.end_date) ||
    (sub.total_cycles != null && sub.completed_cycles + 1 >= sub.total_cycles);
  const paymentId = makeId('subscription_payment');
  const transactionId = await saveTransaction(txn, {
    type: 'EXPENSE',
    amount_minor: sub.amount_minor,
    account_id: sub.account_id,
    category_id: sub.category_id,
    title: sub.name,
    note: sub.note,
    occurred_on: paymentDate,
    source: 'SUBSCRIPTION',
    financial_event_id: paymentId,
  });
  await txn.runAsync(
    'INSERT INTO subscription_payments (id, subscription_id, scheduled_date, transaction_id, created_at, schedule_provenance) VALUES (?, ?, ?, ?, ?, ?);',
    paymentId,
    id,
    scheduledDate,
    transactionId,
    nowIso(),
    sub.schedule_provenance ?? null,
  );
  await txn.runAsync(
    'UPDATE subscriptions SET completed_cycles = completed_cycles + 1, next_renewal_date = ?, recurrence_anchor_day = ?, status = ?, updated_at = ?, sync_status = ? WHERE id = ?;',
    ended ? scheduledDate : next,
    anchor,
    ended ? 'ENDED' : 'ACTIVE',
    nextSubscriptionVersion(sub),
    'LOCAL',
    id,
  );
  return transactionId;
}

export async function updateSubscription(
  db: AppDb,
  id: string,
  expectedUpdatedAt: string,
  input: SubscriptionInput,
): Promise<void> {
  validateSubscriptionInput(input);
  await db.withExclusiveTransactionAsync(async (txn) => {
    const sub = await getSubscription(txn, id);
    if (!sub || sub.updated_at !== expectedUpdatedAt)
      throw new Error('Subscription changed. Reopen it before editing.');
    if (!['ACTIVE', 'PAUSED'].includes(sub.status))
      throw new Error('This subscription has no future tracking to edit.');
    await requireActiveAccount(txn, input.account_id);
    await requireActiveCategory(txn, input.category_id, 'EXPENSE');
    if (input.start_date !== sub.start_date)
      throw new Error(
        'The original start date is kept for history. Edit the next billing date instead.',
      );
    if (
      input.total_cycles != null &&
      input.total_cycles <= sub.completed_cycles
    )
      throw new Error('The cycle limit must leave a future payment.');
    if (
      await txn.getFirstAsync(
        'SELECT id FROM subscription_payments WHERE subscription_id = ? AND scheduled_date = ?;',
        id,
        input.next_renewal_date,
      )
    )
      throw new Error(
        'That occurrence was already paid. Choose a future billing date.',
      );
    const anchor =
      input.next_renewal_date !== sub.next_renewal_date
        ? Number(input.next_renewal_date.slice(8))
        : (sub.recurrence_anchor_day ?? Number(sub.start_date.slice(8)));
    const scheduleChanged =
      input.next_renewal_date !== sub.next_renewal_date ||
      input.frequency_type !== sub.frequency_type ||
      input.frequency_interval !== sub.frequency_interval ||
      (input.end_date ?? null) !== (sub.end_date ?? null) ||
      (input.total_cycles ?? null) !== (sub.total_cycles ?? null);
    if (scheduleChanged)
      await txn.runAsync(
        'UPDATE subscriptions SET schedule_provenance = ? WHERE id = ?;',
        newScheduleProvenance(
          input.next_renewal_date,
          input.frequency_type,
          input.frequency_interval,
          input.end_date,
          input.total_cycles,
          anchor,
        ),
        id,
      );
    await txn.runAsync(
      `UPDATE subscriptions SET name = ?, amount_minor = ?, category_id = ?, account_id = ?, frequency_type = ?, frequency_interval = ?, next_renewal_date = ?, recurrence_anchor_day = ?, end_date = ?, total_cycles = ?, reminder_enabled = ?, reminder_days_before = ?, cancellation_reminder_enabled = ?, cancellation_reminder_date = ?, note = ?, updated_at = ?, sync_status = 'LOCAL', user_managed = 1 WHERE id = ?;`,
      input.name.trim(),
      input.amount_minor,
      input.category_id,
      input.account_id,
      input.frequency_type,
      input.frequency_interval,
      input.next_renewal_date,
      anchor,
      input.end_date ?? null,
      input.total_cycles ?? null,
      input.reminder_enabled,
      input.reminder_days_before,
      input.cancellation_reminder_enabled,
      input.cancellation_reminder_date ?? null,
      input.note?.trim() || null,
      nextSubscriptionVersion(sub),
      id,
    );
  });
}

export async function changeSubscriptionStatus(
  db: AppDb,
  id: string,
  expectedUpdatedAt: string,
  status: 'ACTIVE' | 'PAUSED' | 'CANCELLED',
): Promise<void> {
  await db.withExclusiveTransactionAsync(async (txn) => {
    const sub = await getSubscription(txn, id);
    if (!sub || sub.updated_at !== expectedUpdatedAt)
      throw new Error('Subscription changed. Reopen it before continuing.');
    if (
      status === 'ACTIVE'
        ? sub.status !== 'PAUSED'
        : !['ACTIVE', 'PAUSED'].includes(sub.status)
    )
      throw new Error('This subscription status cannot be changed.');
    if (status === 'ACTIVE') {
      await requireActiveAccount(txn, sub.account_id);
      await requireActiveCategory(txn, sub.category_id, 'EXPENSE');
    }
    await txn.runAsync(
      "UPDATE subscriptions SET status = ?, updated_at = ?, sync_status = 'LOCAL', user_managed = 1 WHERE id = ?;",
      status,
      nextSubscriptionVersion(sub),
      id,
    );
  });
}
