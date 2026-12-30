import { isPersonalSpendingTransaction } from '../services/budget/BudgetService';
import type { Transaction } from '../types/models';
import { getFirstDateOffset, getWeekdayLabels } from '../utils/calendar';
import { addDays, parseDateKey } from '../utils/date';
import { formatMoney } from '../utils/money';

export function weekRange(today: string, start?: string) {
  const offset = getFirstDateOffset(parseDateKey(today), start);
  return { from: addDays(today, -offset), to: today };
}

type Row = Pick<
  Transaction,
  'account_id' | 'type' | 'deleted_at' | 'occurred_on' | 'amount_minor'
>;

function comparison(current: number, previous: number, currency: string) {
  if (!current && !previous) return 'No spending yet';
  if (current < 0 || previous < 0)
    return 'Last week: ' + formatMoney(previous, currency);
  if (!previous) return 'No spending last week so far';
  if (current === previous) return 'Same as last week';
  const change = (Math.abs(current - previous) / previous) * 100;
  const percent =
    change < 1 ? '<1' : change > 999 ? '>999' : String(Math.round(change));
  return (
    percent + '% ' + (current < previous ? 'less' : 'more') + ' than last week'
  );
}

// Group once, even when preparing several days of launcher updates. A supplied
// account map filters unscoped ledger rows to the main currency, as in CurrencyScope.
export function weekReader(
  rows: Row[],
  currency: string,
  start: string | undefined,
  today: string,
  accountCurrency?: ReadonlyMap<string, string>,
) {
  const first = addDays(weekRange(today, start).from, -7);
  const last = addDays(today, 13);
  const sums = new Map<string, number>();
  for (const row of rows) {
    const date = row.occurred_on;
    if (date < first || date > last || !isPersonalSpendingTransaction(row))
      continue;
    if (
      accountCurrency &&
      row.account_id &&
      (accountCurrency.get(row.account_id) ?? currency) !== currency
    )
      continue;
    const sum = (sums.get(date) ?? 0) + row.amount_minor;
    if (!Number.isSafeInteger(sum))
      throw new RangeError('Daily total outside supported range');
    sums.set(date, sum);
  }
  const labels = getWeekdayLabels(start);
  return (day: string) => {
    const { from } = weekRange(day, start);
    let total = 0;
    let previous = 0;
    const days = labels.map((label, index) => {
      const date = addDays(from, index);
      const amount = date <= day ? (sums.get(date) ?? 0) : 0;
      if (date <= day) {
        total += amount;
        previous += sums.get(addDays(date, -7)) ?? 0;
        if (!Number.isSafeInteger(total) || !Number.isSafeInteger(previous))
          throw new RangeError('Weekly total outside supported range');
      }
      return { label, amount, date };
    });
    const peak = Math.max(1, ...days.map((d) => Math.abs(d.amount)));
    return {
      total: formatMoney(total, currency),
      comparison: comparison(total, previous, currency),
      days: days.map(({ label, amount, date }) => ({
        label: label[0],
        today: date === day,
        description:
          date > day
            ? label
            : (date === day ? 'Today, ' : '') +
              label +
              ', ' +
              formatMoney(amount, currency),
        fraction: amount / peak,
      })),
    };
  };
}

// Android can advance the local date without starting JS or reading the ledger.
// Expired snapshots prompt a refresh instead of presenting an old week as current.
export function weekSnapshots(
  rows: Row[],
  currency: string,
  start: string,
  today: string,
  accountCurrency: ReadonlyMap<string, string>,
) {
  const read = weekReader(rows, currency, start, today, accountCurrency);
  return Object.fromEntries(
    Array.from({ length: 14 }, (_, index) => {
      const day = addDays(today, index);
      return [day, read(day)];
    }),
  );
}
