import { isPersonalSpendingTransaction } from '../services/budget/BudgetService';
import type { Transaction } from '../types/models';
import { getFirstDateOffset, getWeekdayLabels } from '../utils/calendar';
import { addDays, parseDateKey } from '../utils/date';
import { formatMoney, minorUnitsToMoney } from '../utils/money';

export type WeekMode = 'rolling' | 'calendar';
const weekdays = getWeekdayLabels('SUNDAY');
const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

export function weekRange(
  today: string,
  start?: string,
  mode: WeekMode = 'calendar',
) {
  const offset =
    mode === 'rolling' ? 6 : getFirstDateOffset(parseDateKey(today), start);
  return { from: addDays(today, -offset), to: today };
}

// Use the currency in the heading once. Keep full amounts for speech and Activity.
function dailyValue(minor: number) {
  const exact = minorUnitsToMoney(minor);
  if (exact.length <= 5) return exact;
  const value = Math.abs(minor) / 100;
  const sign = minor < 0 ? '-' : '';
  const suffix = ['', 'k', 'M', 'B', 'T'];
  let unit = Math.floor(Math.log10(value) / 3);
  let scaled = value / 1000 ** unit;
  if (scaled >= 999.5) {
    scaled /= 1000;
    unit++;
  }
  return (
    sign +
    Number(scaled.toFixed(scaled < 10 ? 2 : scaled < 100 ? 1 : 0)) +
    suffix[unit]
  );
}

type Row = Pick<
  Transaction,
  'account_id' | 'type' | 'deleted_at' | 'occurred_on' | 'amount_minor'
>;

function comparison(
  current: number,
  previous: number,
  currency: string,
  mode: WeekMode,
) {
  const rolling = mode === 'rolling';
  const period = rolling ? 'the previous 7 days' : 'last week';
  if (!current && !previous) return 'No spending yet';
  if (current < 0 || previous < 0)
    return (
      (rolling ? 'Previous 7 days · ' : 'Last week · ') +
      formatMoney(previous, currency)
    );
  if (!previous)
    return rolling
      ? 'No spending in the previous 7 days'
      : 'No spending last week so far';
  if (current === previous) return 'Same as ' + period;
  const change = (Math.abs(current - previous) / previous) * 100;
  const percent =
    change < 1 ? '<1' : change > 999 ? '>999' : String(Math.round(change));
  return (
    percent + '% ' + (current < previous ? 'less' : 'more') + ' than ' + period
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
  const first = addDays(today, -13);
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
  return (day: string, mode: WeekMode = 'calendar') => {
    const { from } = weekRange(day, start, mode);
    let total = 0;
    let previous = 0;
    const days = Array.from({ length: 7 }, (_, index) => {
      const date = addDays(from, index);
      const local = parseDateKey(date);
      const label = weekdays[local.getDay()];
      const stamp = local.getDate() + ' ' + months[local.getMonth()];
      const amount = date <= day ? (sums.get(date) ?? 0) : 0;
      if (date <= day) {
        total += amount;
        previous += sums.get(addDays(date, -7)) ?? 0;
        if (!Number.isSafeInteger(total) || !Number.isSafeInteger(previous))
          throw new RangeError('Weekly total outside supported range');
      }
      return { label, amount, date, stamp };
    });
    const peak = Math.max(1, ...days.map((d) => Math.abs(d.amount)));
    return {
      total: formatMoney(total, currency),
      comparison: comparison(total, previous, currency, mode),
      days: days.map(({ label, amount, date, stamp }) => ({
        label,
        stamp,
        value: date > day ? '–' : dailyValue(amount),
        today: date === day,
        description:
          date > day
            ? label + ' ' + stamp
            : (date === day ? 'Today, ' : '') +
              label +
              ' ' +
              stamp +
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
      return [
        day,
        { rolling: read(day, 'rolling'), calendar: read(day, 'calendar') },
      ];
    }),
  );
}
