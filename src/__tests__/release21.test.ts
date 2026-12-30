import { maskAmounts } from '../components/AdaptiveText';
import { retainedCopies } from '../services/backup/LocalCopies';

jest.mock('../services/backup/BackupService', () => ({ backupService: { export: jest.fn() } }));

test('privacy masks amounts embedded in captions without hiding dates or percentages', () => {
  const sample = 'On 2026-09-12: Rs. 668 / Rs. 1,002 (67%)';
  expect(maskAmounts(sample)).toBe(
    'On 2026-09-12: \u2022\u2022\u2022\u2022 / \u2022\u2022\u2022\u2022 (67%)',
  );
  for (const formatted of [
    '- $12.30',
    'AED 123',
    'SAR 400',
    '\u00a34,530',
    '\u20ac79.10',
    'Rs. 1\u202f234,50',
  ]) {
    expect(maskAmounts(formatted)).toBe('\u2022\u2022\u2022\u2022');
  }
});
test('local copies keep the latest verified copy for each retained day', () => {
  const names = [
    'walleaf-2026-11-01-1234.json',
    'walleaf-2026-11-01-1235.json',
    'walleaf-2026-10-31-1231.json',
    'pending.tmp',
    'walleaf-2026-10-29-1230.json',
  ];
  expect(retainedCopies(names, 2)).toEqual([names[1], names[2]]);
  expect(retainedCopies(names, 0)).toEqual([]);
});
