import type { AppDb } from '../database';
import { makeId, nowIso } from '../database';
import type { PlannedPayment } from '../../types/models';
import {
  decodeScheduleProvenance,
  newScheduleProvenance,
} from '../../services/planned/ScheduleProvenance';
import {
  nextPlannedDueDateAfterAction,
  validatePlannedPaymentInput,
  type PlannedPaymentInput,
} from '../../services/planned/PlannedPaymentService';
import { requireActiveAccount, requireActiveCategory } from './common';
import { saveTransaction } from './ledger';

export async function savePlannedPayment(
  db: AppDb,
  input: PlannedPaymentInput,
): Promise<string> {
  validatePlannedPaymentInput(input);
  await requireActiveAccount(db, input.account_id);
  await requireActiveCategory(db, input.category_id, input.type);
  const id = makeId('planned');
  const ts = nowIso();
  await db.runAsync(
    'INSERT INTO planned_payments (id, name, type, amount_minor, category_id, account_id, next_due_date, recurrence_type, recurrence_interval, end_date, occurrence_limit, completed_occurrences, reminder_enabled, reminder_days_before, subscription_metadata, status, note, created_at, updated_at, sync_status, schedule_provenance) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);',
    id,
    input.name.trim(),
    input.type,
    input.amount_minor,
    input.category_id,
    input.account_id,
    input.next_due_date,
    input.recurrence_type,
    input.recurrence_interval,
    input.end_date ?? null,
    input.occurrence_limit ?? null,
    0,
    input.reminder_enabled,
    input.reminder_days_before,
    input.subscription_metadata ?? null,
    'ACTIVE',
    input.note ?? null,
    ts,
    ts,
    'LOCAL',
    newScheduleProvenance(
      input.next_due_date,
      input.recurrence_type,
      input.recurrence_interval,
      input.end_date,
      input.occurrence_limit,
    ),
  );
  return id;
}
export async function markPlannedPaymentPaid(
  db: AppDb,
  plannedPaymentId: string,
  scheduledDate: string,
): Promise<string> {
  let transactionId = '';
  await db.withExclusiveTransactionAsync(async (txn) => {
    const planned = await txn.getFirstAsync<PlannedPayment>(
      'SELECT * FROM planned_payments WHERE id = ? AND deleted_at IS NULL;',
      plannedPaymentId,
    );
    if (!planned) throw new Error('Planned payment no longer exists.');
    const existing = await txn.getFirstAsync(
      'SELECT id FROM planned_payment_occurrences WHERE planned_payment_id = ? AND scheduled_date = ?;',
      plannedPaymentId,
      scheduledDate,
    );
    if (existing)
      throw new Error('This scheduled occurrence was already handled.');
    if (planned.status !== 'ACTIVE')
      throw new Error('Only active planned payments can be recorded.');
    if (planned.next_due_date !== scheduledDate)
      throw new Error('This occurrence changed. Reopen the planned payment.');
    await requireActiveAccount(txn, planned.account_id);
    await requireActiveCategory(txn, planned.category_id, planned.type);
    const nextDueDate = nextPlannedDueDateAfterAction(
      planned,
      planned.schedule_provenance
        ? decodeScheduleProvenance(planned.schedule_provenance).anchorDay
        : undefined,
    );
    const occurrenceId = makeId('planned_occurrence');
    transactionId = await saveTransaction(txn, {
      type: planned.type,
      amount_minor: planned.amount_minor,
      account_id: planned.account_id,
      destination_account_id: null,
      category_id: planned.category_id,
      title: planned.name,
      note: planned.note,
      occurred_on: scheduledDate,
      source: 'PLANNED',
      financial_event_id: occurrenceId,
    });
    await txn.runAsync(
      'INSERT INTO planned_payment_occurrences (id, planned_payment_id, scheduled_date, outcome, transaction_id, created_at, schedule_provenance) VALUES (?, ?, ?, ?, ?, ?, ?);',
      occurrenceId,
      planned.id,
      scheduledDate,
      'RECORDED',
      transactionId,
      nowIso(),
      planned.schedule_provenance ?? null,
    );
    await txn.runAsync(
      'UPDATE planned_payments SET completed_occurrences = completed_occurrences + 1, next_due_date = COALESCE(?, next_due_date), status = CASE WHEN ? IS NULL THEN ? ELSE status END, updated_at = ? WHERE id = ?;',
      nextDueDate,
      nextDueDate,
      'ENDED',
      nowIso(),
      planned.id,
    );
  });
  return transactionId;
}
export async function skipPlannedPayment(
  db: AppDb,
  plannedPaymentId: string,
  scheduledDate: string,
): Promise<void> {
  await db.withExclusiveTransactionAsync(async (txn) => {
    const planned = await txn.getFirstAsync<PlannedPayment>(
      'SELECT * FROM planned_payments WHERE id = ? AND deleted_at IS NULL;',
      plannedPaymentId,
    );
    if (!planned) throw new Error('Planned payment no longer exists.');
    const existing = await txn.getFirstAsync(
      'SELECT id FROM planned_payment_occurrences WHERE planned_payment_id = ? AND scheduled_date = ?;',
      plannedPaymentId,
      scheduledDate,
    );
    if (existing)
      throw new Error('This scheduled occurrence was already handled.');
    if (planned.status !== 'ACTIVE')
      throw new Error('Only active planned payments can be skipped.');
    if (planned.next_due_date !== scheduledDate)
      throw new Error('This occurrence changed. Reopen the planned payment.');
    const nextDueDate = nextPlannedDueDateAfterAction(
      planned,
      planned.schedule_provenance
        ? decodeScheduleProvenance(planned.schedule_provenance).anchorDay
        : undefined,
    );
    await txn.runAsync(
      'INSERT INTO planned_payment_occurrences (id, planned_payment_id, scheduled_date, outcome, transaction_id, created_at, schedule_provenance) VALUES (?, ?, ?, ?, NULL, ?, ?);',
      makeId('planned_occurrence'),
      planned.id,
      scheduledDate,
      'SKIPPED',
      nowIso(),
      planned.schedule_provenance ?? null,
    );
    await txn.runAsync(
      'UPDATE planned_payments SET next_due_date = COALESCE(?, next_due_date), status = CASE WHEN ? IS NULL THEN ? ELSE status END, updated_at = ? WHERE id = ?;',
      nextDueDate,
      nextDueDate,
      'ENDED',
      nowIso(),
      planned.id,
    );
  });
}

export async function updatePlannedPayment(
  db: AppDb,
  id: string,
  expectedUpdatedAt: string,
  input: PlannedPaymentInput,
): Promise<void> {
  validatePlannedPaymentInput(input);
  await db.withExclusiveTransactionAsync(async (txn) => {
    const planned = await txn.getFirstAsync<PlannedPayment>(
      'SELECT * FROM planned_payments WHERE id = ? AND deleted_at IS NULL;',
      id,
    );
    if (!planned) throw new Error('Planned payment no longer exists.');
    if (planned.updated_at !== expectedUpdatedAt)
      throw new Error('Planned payment changed. Reopen it before editing.');
    if (planned.status === 'ENDED')
      throw new Error(
        'Ended planned payments have no future schedule to edit.',
      );
    const history = await txn.getFirstAsync<{ count: number }>(
      "SELECT COUNT(*) AS count FROM planned_payment_occurrences WHERE planned_payment_id = ? AND outcome = 'RECORDED';",
      id,
    );
    if ((history?.count ?? 0) > 0 && input.type !== planned.type)
      throw new Error(
        'Type cannot change after occurrence history has been recorded.',
      );
    if (
      input.next_due_date !== planned.next_due_date &&
      (await txn.getFirstAsync(
        'SELECT id FROM planned_payment_occurrences WHERE planned_payment_id = ? AND scheduled_date = ?;',
        id,
        input.next_due_date,
      ))
    )
      throw new Error(
        'That scheduled date was already handled. Review the payment history or choose another date.',
      );
    await requireActiveAccount(txn, input.account_id);
    await requireActiveCategory(txn, input.category_id, input.type);
    const scheduleChanged =
      input.next_due_date !== planned.next_due_date ||
      input.recurrence_type !== planned.recurrence_type ||
      input.recurrence_interval !== planned.recurrence_interval ||
      (input.end_date ?? null) !== (planned.end_date ?? null) ||
      (input.occurrence_limit ?? null) !== (planned.occurrence_limit ?? null);
    const anchorDay =
      input.next_due_date !== planned.next_due_date
        ? Number(input.next_due_date.slice(8))
        : planned.schedule_provenance
          ? decodeScheduleProvenance(planned.schedule_provenance).anchorDay
          : Number(planned.next_due_date.slice(8));
    if (scheduleChanged)
      await txn.runAsync(
        'UPDATE planned_payments SET schedule_provenance = ? WHERE id = ?;',
        newScheduleProvenance(
          input.next_due_date,
          input.recurrence_type,
          input.recurrence_interval,
          input.end_date,
          input.occurrence_limit,
          anchorDay,
        ),
        id,
      );
    await txn.runAsync(
      `UPDATE planned_payments SET name = ?, type = ?, amount_minor = ?, category_id = ?, account_id = ?, next_due_date = ?, recurrence_type = ?, recurrence_interval = ?, end_date = ?, occurrence_limit = ?, reminder_enabled = ?, reminder_days_before = ?, subscription_metadata = ?, note = ?, updated_at = ?, sync_status = 'LOCAL' WHERE id = ?;`,
      input.name.trim(),
      input.type,
      input.amount_minor,
      input.category_id,
      input.account_id,
      input.next_due_date,
      input.recurrence_type,
      input.recurrence_interval,
      input.end_date ?? null,
      input.occurrence_limit ?? null,
      input.reminder_enabled,
      input.reminder_days_before,
      input.subscription_metadata ?? null,
      input.note?.trim() || null,
      new Date(
        Math.max(Date.now(), Date.parse(planned.updated_at) + 1),
      ).toISOString(),
      id,
    );
  });
}

export async function pausePlannedPayment(
  db: AppDb,
  id: string,
  expectedUpdatedAt: string,
): Promise<void> {
  await changePlannedPaymentStatus(
    db,
    id,
    expectedUpdatedAt,
    'ACTIVE',
    'PAUSED',
  );
}

export async function resumePlannedPayment(
  db: AppDb,
  id: string,
  expectedUpdatedAt: string,
): Promise<void> {
  await changePlannedPaymentStatus(
    db,
    id,
    expectedUpdatedAt,
    'PAUSED',
    'ACTIVE',
  );
}

async function changePlannedPaymentStatus(
  db: AppDb,
  id: string,
  expectedUpdatedAt: string,
  from: PlannedPayment['status'],
  to: PlannedPayment['status'],
): Promise<void> {
  await db.withExclusiveTransactionAsync(async (txn) => {
    const planned = await txn.getFirstAsync<PlannedPayment>(
      'SELECT * FROM planned_payments WHERE id = ? AND deleted_at IS NULL;',
      id,
    );
    if (!planned) throw new Error('Planned payment no longer exists.');
    if (planned.updated_at !== expectedUpdatedAt)
      throw new Error('Planned payment changed. Reopen it before continuing.');
    if (planned.status !== from)
      throw new Error(
        `This planned payment is already ${planned.status.toLowerCase()}.`,
      );
    if (to === 'ACTIVE') {
      await requireActiveAccount(txn, planned.account_id);
      await requireActiveCategory(txn, planned.category_id, planned.type);
    }
    await txn.runAsync(
      "UPDATE planned_payments SET status = ?, updated_at = ?, sync_status = 'LOCAL' WHERE id = ?;",
      to,
      new Date(
        Math.max(Date.now(), Date.parse(planned.updated_at) + 1),
      ).toISOString(),
      id,
    );
  });
}

export async function stopTrackingPlannedPayment(
  db: AppDb,
  id: string,
  expectedUpdatedAt: string,
): Promise<void> {
  await db.withExclusiveTransactionAsync(async (txn) => {
    const planned = await txn.getFirstAsync<PlannedPayment>(
      'SELECT * FROM planned_payments WHERE id = ? AND deleted_at IS NULL;',
      id,
    );
    if (!planned) throw new Error('Planned payment no longer exists.');
    if (planned.updated_at !== expectedUpdatedAt)
      throw new Error(
        'Planned payment changed. Reopen it before stopping tracking.',
      );
    const timestamp = nowIso();
    await txn.runAsync(
      "UPDATE planned_payments SET status = 'ENDED', deleted_at = ?, updated_at = ?, sync_status = 'LOCAL' WHERE id = ?;",
      timestamp,
      timestamp,
      id,
    );
  });
}
