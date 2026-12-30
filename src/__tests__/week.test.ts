import { weekRange, weekReader, weekSnapshots } from '../features/week';
import { device } from '../features/device';
import { publishWeek } from '../features/weekWidget';
import type { Settings, Transaction } from '../types/models';

jest.mock('../features/device', () => ({
  device: { updateWeek: jest.fn(async () => {}) },
}));

const accounts = new Map([
  ['cash', 'PKR'],
  ['card', 'USD'],
]);
const tx = (
  occurred_on: string,
  amount_minor: number,
  change: Partial<Transaction> = {},
) =>
  ({
    occurred_on,
    amount_minor,
    account_id: 'cash',
    type: 'EXPENSE',
    ...change,
  }) as Transaction;

test('matches elapsed weekdays across the year boundary, in one currency, including split portions and refunds', () => {
  const today = '2026-01-01';
  expect(weekRange(today, 'MONDAY')).toEqual({ from: '2025-12-29', to: today });
  const rows = [
    tx('2025-12-22', 400000),
    tx('2025-12-26', 20000),
    tx('2025-12-29', 350000),
    tx('2025-12-30', 12000, { source: 'SPLIT' }),
    tx(today, -10000, { source: 'REFUND' }),
    tx(today, 500, { type: 'INCOME' }),
    tx(today, 8000, { type: 'TRANSFER' }),
    tx(today, 500, { deleted_at: today }),
    tx(today, 600, { account_id: 'card' }),
    tx('2026-01-02', 100),
  ];
  const data = weekSnapshots(rows, 'PKR', 'MONDAY', today, accounts);
  expect(data[today].rolling.days.map(d => d.stamp)).toEqual(['26 Dec','27 Dec','28 Dec','29 Dec','30 Dec','31 Dec','1 Jan']);
  expect(data[today].rolling.days[6].today).toBe(true);
  expect(data[today].calendar.days.map(d => d.today)).toEqual([false,false,false,true,false,false,false]);
  expect(data['2026-01-05'].calendar.days[0].today).toBe(true);
  expect(data[today].calendar.total).toBe('Rs. 3,520');
  expect(data[today].calendar.comparison).toBe('12% less than last week');
  expect(data[today].calendar.days.map((day) => day.label).join('')).toBe('MonTueWedThuFriSatSun');
  expect(data[today].calendar.days.map((day) => day.fraction)).toEqual([
    1,
    12000 / 350000,
    0,
    -10000 / 350000,
    0,
    0,
    0,
  ]);
  expect(data['2026-01-02'].calendar.total).toBe('Rs. 3,521');
  expect(data['2026-01-05'].calendar.total).toBe('Rs. 0');
  expect(data['2026-01-05'].calendar.comparison).toBe('100% less than last week');
  expect(data['2026-01-15']).toBeUndefined();
});

test('Sunday start, fractional amounts, empty weeks and net refunds never divide by zero', () => {
  const day = '2026-01-04';
  const read = (rows: Transaction[]) =>
    weekReader(rows, 'USD', 'SUNDAY', day)(day);
  expect(
    read([])
      .days.map((d) => d.label)
      .join(''),
  ).toBe('SunMonTueWedThuFriSat');
  expect(read([]).comparison).toBe('No spending yet');
  expect(read([tx(day, 123)]).total).toBe('$1.23');
  expect(read([tx(day, 123)]).comparison).toBe('No spending last week so far');
  expect(read([tx(day, -123), tx('2025-12-28', -45)]).comparison).toBe(
    'Last week · - $0.45',
  );
  expect(read([tx(day, 500), tx('2025-12-28', 400)]).comparison).toBe(
    '25% more than last week',
  );
});

test('only aggregates cross the native bridge and stale totals are cleared on failure, masking or incomplete setup', async () => {
  const settings = {
    setup_complete: 'true',
    currency: 'PKR',
    week_start: 'MONDAY',
  } as Settings;
  const today = '2026-12-29';
  const update = device!.updateWeek as jest.Mock;
  await publishWeek(
    settings,
    [tx(today, 500, { title: 'Private name' })],
    accounts,
    today,
  );
  const payload = update.mock.calls[0][0];
  expect(payload).not.toContain('Private name');
  expect(JSON.parse(payload)[today].rolling.total).toBe('Rs. 5');
  await publishWeek(null, [], accounts, today);
  await publishWeek(
    { ...settings, setup_complete: 'false' },
    [],
    accounts,
    today,
  );
  await publishWeek(
    settings,
    [tx(today, Number.MAX_SAFE_INTEGER), tx(today, 1)],
    accounts,
    today,
  );
  expect(update.mock.calls.slice(1)).toEqual([[''], [''], ['']]);
});
