import type { Account } from '../types/models';
import { encodeAccounts, namedAccount, selectedSection, homeAccounts, selectedShortcuts, iconsOnly, individual } from '../features/homeOptions';

const accounts = ['bank','wallet','cash','archive','foreign'].map((id,i) => ({
  id, currency: i === 4 ? 'USD' : 'PKR', is_archived: Number(i === 3),
})) as Account[];
test('balance filters do not mix currencies or fall back to exposing all balances', () => {
  const ids = (choice:string) => homeAccounts(accounts,choice,'PKR').map(a=>a.id);
  expect(ids('all')).toEqual(['bank','wallet','cash']);
  expect(ids('["wallet"]')).toEqual(['wallet']);
  expect(ids('each:["bank","cash","foreign"]')).toEqual(['bank','cash']);
  expect(individual('each:["bank","cash"]')).toBe(true);
  for(const choice of ['hidden','broken','["archive"]','["removed"]']) expect(ids(choice)).toEqual([]);
});
test('default, older and explicit shortcuts fit the available row', () => {
  const routes = (v:string) => selectedShortcuts(v).map(s => s.route);
  expect(routes('Split')).toEqual([]);
  expect(routes('v2:Accounts,Insights')).toEqual(['Accounts','Insights']);
  expect(routes('v2:')).toEqual([]);
  expect(routes('v2:Accounts,Insights,Upcoming,Budget,Add,Split')).toEqual(['Accounts','Insights','Upcoming','Budget']);
  expect(iconsOnly(4,360,1)).toBe(false);
  expect(iconsOnly(6,360,1)).toBe(true);
  expect(iconsOnly(3,360,1)).toBe(false);
  expect(iconsOnly(3,360,1.8)).toBe(true);
});

test('individual names are opt-in and multiple balances retain their own mode', () => {
  const unnamed = encodeAccounts(['cash'],false,false);
  const named = encodeAccounts(['cash'],false,true);
  expect(namedAccount(unnamed)).toBe(false);
  expect(namedAccount(named)).toBe(true);
  expect(homeAccounts(accounts,named)).toEqual(homeAccounts(accounts,unnamed));
  expect(individual(encodeAccounts(['bank','wallet'],true,true))).toBe(true);
  expect(selectedSection('unknown')).toBe('recent');
});
