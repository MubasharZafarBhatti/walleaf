import { selectedSections } from '../features/homeOptions';
import { defaults, localTime, quietAdjusted, snoozeDate } from '../features/alertOptions';
import { planAlerts } from '../features/alertPlan';
import { prepareAlerts } from '../features/alertJournal';
import { bills, calendarPages, capacity, nextPayday, totals } from '../features/overview';
import { buildDesiredReminders } from '../services/notifications/NotificationService';
import type { PlannedPayment, PersonEntry, Transaction } from '../types/models';

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));
const today = '2026-02-15';
const now = localTime(today, '07:30');
const cfg = { ...defaults, weekly: false, privacy: false };
const bill = {
  id: 'p1',
  name: 'Internet',
  amount_minor: 5000,
  account_id: 'a',
  type: 'EXPENSE',
  next_due_date: today,
  recurrence_type: 'NONE',
  recurrence_interval: 1,
  completed_occurrences: 0,
  status: 'ACTIVE',
  reminder_enabled: 1,
  reminder_days_before: 0,
} as PlannedPayment;
function snapshot(): Parameters<typeof planAlerts>[0] {
  return {
    main: 'PKR',
    currencies: new Map([
      ['a', 'PKR'],
      ['b', 'USD'],
    ]),
    plans: [],
    subs: [],
    categories: [],
    entries: [],
    transactions: [],
    budgets: [],
    accounts: [],
    people: [],
    lastBackup: '',
  };
}
test('one active panel from an ordered selection with a maximum of three', () => {
  expect(selectedSections('recent')).toEqual(['recent']);
  expect(selectedSections('none')).toEqual(['none']);
  expect(selectedSections('old')).toEqual(['recent']);
  expect(selectedSections('safe,calendar,safe,today,month')).toEqual(['safe', 'calendar', 'today']);
});
test('quiet hours and snooze cross midnight using local time', () => {
  expect(quietAdjusted(localTime(today, '23:30'), cfg)).toEqual(localTime('2026-02-16', '08:00'));
  expect(snoozeDate(localTime(today, '22:00').getTime(), cfg)).toEqual(localTime('2026-02-16', '08:00'));
  expect(snoozeDate(now.getTime(), { ...cfg, snooze: '30' })).toEqual(localTime(today, '08:00'));
  expect(quietAdjusted(now, { ...cfg, quiet: false })).toBe(now);
});
test('new time, review-only grouping, privacy and disabled schedules', () => {
  const list = buildDesiredReminders([bill, { ...bill, id: 'p2' }], [], now, new Set(), { ...cfg, time: '10:30' });
  expect(list[0].triggerAt).toEqual(localTime(today, '10:30'));
  expect(prepareAlerts(list, defaults)).toMatchObject([
    { title: 'Walleaf', panel: 'centre', kind: 'NOTICE', category: 'review' },
  ]);
  expect(prepareAlerts(list, { ...cfg, combine: false, actions: 'quick' })).toHaveLength(2);
  expect(buildDesiredReminders([bill], [], now, new Set(), { ...cfg, planned: false })).toEqual([]);
});
test('People updates use obligations rather than cash, cancel after settlement and keep currencies separate', () => {
  const s = snapshot();
  s.people = [{ id: 'p', name: 'Demo' } as never];
  const loan = { person_id: 'p', account_id: 'a', type: 'GIVEN', amount_minor: 64250 } as PersonEntry;
  s.entries = [loan, { ...loan, account_id: 'b', type: 'BORROWED_FROM', amount_minor: 1200 }];
  const options = { ...cfg, owed: true, peopleFrequency: '0' };
  const result = () => planAlerts(s, options, now, {}).rows;
  expect(result()).toHaveLength(1);
  s.entries.push({ ...loan, type: 'RECEIVED_BACK', amount_minor: 64000 });
  expect(result()[0].body).toContain('2.50');
  s.entries[2] = { ...loan, type: 'RECEIVED_BACK', settlement_cash_minor: 64000 };
  expect(result()).toHaveLength(0);
  expect(planAlerts(s, { ...options, owe: true }, now, {}).rows[0].body).toContain('You owe Demo');
});
test('budget alerts retain the first due time and do not repeat milestones', () => {
  const s = snapshot();
  s.transactions = [{ account_id: 'a', type: 'EXPENSE', amount_minor: 8000, occurred_on: today } as Transaction];
  s.budgets = [{ id: '1', amount_minor: 10000, currency: 'PKR', month_key: '2026-02' } as never];
  const opts = { ...cfg, budget: true };
  const first = planAlerts(s, opts, now, {});
  expect(first.rows).toHaveLength(1);
  expect(planAlerts(s, opts, new Date(now.getTime() + 3000), first.next).rows).toEqual(first.rows);
  expect(planAlerts(s, opts, localTime(today, '09:00'), first.next).rows).toHaveLength(0);
});
test('cash estimates exclude income, count repeated bills and cap spending', () => {
  expect(
    bills(
      [
        { ...bill, recurrence_type: 'WEEKLY' },
        { ...bill, type: 'INCOME' },
      ],
      [],
      '2026-03-01',
    ),
  ).toHaveLength(3);
  expect(nextPayday(today, '2026-01-31', 'month')).toBe('2026-02-28');
  expect(nextPayday(today, '2026-02-01', 'fortnight')).toBe('2026-03-01');
  expect(capacity(25000, 7500, 5000, 20000, 20)).toEqual({ safe: 12500, daily: 625 });
  expect(capacity(3000, 7500, 0, null, 1).safe).toBe(0);
  expect(
    totals([{ type: 'TRANSFER', amount_minor: 20, occurred_on: today } as Transaction], today, today).count,
  ).toBe(0);
});
test('low balances, upcoming shortfalls and check-ins respond to recorded data', () => {
  const s = snapshot();
  s.accounts = [{ id: 'a', name: 'Cash', currency: 'PKR', opening_balance_minor: 1000 } as never];
  s.plans = [bill];
  const opts = { ...cfg, overdue: false, low: true, shortfall: true, floors: { a: '20' }, expense: 'empty' };
  const rows = () => planAlerts(s, opts, now, {}).rows.map((r) => r.key);
  expect(rows()).toEqual(expect.arrayContaining(['wl19_low:a', 'wl19_funds:a', 'wl19_log:' + today]));
  s.transactions = [{ account_id: 'a', type: 'EXPENSE', amount_minor: 100, occurred_on: today } as Transaction];
  expect(rows()).not.toContain('wl19_log:' + today);
});

test('backup interval only resets with a confirmed checkpoint and catches changes', () => {
  const s = snapshot();
  const opts = { ...cfg, backup: '7', backupStart: now.toISOString(), backupChanges: '1' };
  s.transactions = [{ updated_at: new Date(now.getTime() + 1000).toISOString() } as Transaction];
  const first = planAlerts(s, opts, now, {});
  expect(first.rows.some((r) => r.key.startsWith('wl19_changes:'))).toBe(true);
  s.lastBackup = new Date(now.getTime() + 2000).toISOString();
  const later = planAlerts(s, opts, now, first.next);
  expect(later.rows.some((r) => r.key.startsWith('wl19_changes:'))).toBe(false);
  expect(later.rows[0].triggerAt).toEqual(localTime('2026-02-22', '09:00'));
});
test('unpaid followups stop when a bill is no longer active', () => {
  const s = snapshot();
  s.plans = [bill];
  const reminders = () => planAlerts(s, cfg, now, {}).rows;
  expect(reminders().map((r) => r.occurrenceDate)).toEqual([
    '2026-02-16',
    '2026-02-18',
    '2026-02-22',
    '2026-03-01',
  ]);
  s.plans = [];
  expect(reminders()).toHaveLength(0);
});

test('calendar skips empty months, ignores removed transactions and permits one preview month',()=>{
 const day='2026-12-20';
 expect(calendarPages([],day)).toEqual(['2026-12-01','2027-01-01']);
 const rows=[{occurred_on:'2026-08-31'},{occurred_on:'2026-08-01'},{occurred_on:'2025-02-01',deleted_at:day}] as Transaction[];
 expect(calendarPages(rows,day)).toEqual(['2026-08-01','2026-12-01','2027-01-01']);
});
