import { applyPalette, colors, themedStyles } from '../theme';
import { palettes } from '../theme/palettes';
import { preferences } from '../features/device';
import { statementRows, statementCSV, recurringTotals } from '../features/statement';
import type { PersonEntry, Transaction } from '../types/models';

test('six palettes update already registered styles and fall back to Sage', () => {
  expect(preferences().theme).toBe('Sage');
  const sheet = themedStyles(() => ({ surface: colors.surface }));
  expect(Object.keys(palettes)).toEqual(['Sage','Ocean','Sand','Pine','Midnight','Amethyst']);
  for (const [name, palette] of Object.entries(palettes)) {
    applyPalette(name);
    expect(sheet.surface).toBe(palette[1]);
    expect(colors.primary).toBe(palette[2]);
  }
  applyPalette('missing');
  expect(colors.primary).toBe(palettes.Sage[2]);
});

test('monthly statements isolate currencies, handle actual cash and escape spreadsheet formulas', () => {
  const names = new Map([['a','Wallet'],['b','Bank']]);
  const currencies = new Map([['a','PKR'],['b','USD']]);
  const base = { occurred_on:'2026-02-04', title:'=1+2', amount_minor:100, account_id:'a', type:'EXPENSE', source:'SUBSCRIPTION' };
  const txs = [base,{...base,source:'PLANNED',amount_minor:200},{...base,deleted_at:'gone'},{...base,occurred_on:'2026-01-31'},
    {...base,source:'MANUAL',type:'TRANSFER',destination_account_id:'b',destination_amount_minor:4}] as Transaction[];
  const entries = [{ ...base, type:'RECEIVED_BACK', amount_minor:64250, settlement_cash_minor:64000 }] as unknown as PersonEntry[];
  const rows = (currency:string) => statementRows(txs,entries,names,currencies,'2026-02',currency,'PKR');
  expect(rows('PKR').map(r=>r.amount)).toEqual([-100,-200,-100,64000]);
  expect(rows('USD').map(r=>r.amount)).toEqual([4]);
  expect(statementCSV(rows('PKR'),'PKR')).toContain("'=1+2");
  expect(recurringTotals(txs,'2026-02')).toEqual({subscriptions:100,planned:200});
});
