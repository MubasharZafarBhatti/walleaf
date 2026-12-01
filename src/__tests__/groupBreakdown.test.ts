/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite';
import * as SQLite from 'expo-sqlite';
import { act, createElement } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { Text } from 'react-native';
import { openAppDatabase, type AppDb } from '../database/database';
import * as repo from '../database/repositories/repositories';
import { GroupDetailScreen, GroupMemberScreen } from '../navigation/GroupScreens';
import { ListRow, PrimaryButton, SecondaryButton, SectionHeader } from '../components/common';
import { archiveGroup, buildGroupNetSettlement, readGroupSnapshot, saveGroupDetails, settleGroup } from '../services/groups/GroupService';
import { previewGroupCollector, setGroupCollector } from '../services/groups/GroupCollector';
import { Picker } from '../components/forms';
import { buildGroupBreakdown, combineDebts, debtSentence, routeSentence, type GroupBreakdown, type GroupDebt } from '../services/groups/GroupBreakdown';
import { saveSharedExpensePosting, type SharedExpensePostingInput } from '../services/sharedExpense/SharedExpenseService';
import { calculatePersonBalance } from '../services/people/PeopleBalanceService';
import { personIdentity } from '../services/split/SharedBillCalculation';
import { addDays, todayLocal } from '../utils/date';
import type { Account, Group, Person, PersonEntry } from '../types/models';

const mockNavigation = { addListener: jest.fn(), isFocused: () => true, canGoBack: () => true, goBack: jest.fn(), navigate: jest.fn(), dispatch: jest.fn() };
const mockDialog = { confirm: jest.fn(), showDialog: jest.fn(), showSuccess: jest.fn() };
const mockData = { db: null as AppDb | null, repo, accounts: [] as Account[], people: [] as Person[], allPeople: [] as Person[], entries: [] as PersonEntry[], groups: [] as Group[], transactions: [], settings: { currency: 'PKR', week_start: 'MONDAY' }, refresh: jest.fn() };

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNavigation, useIsFocused: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView', useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../hooks/useAppData', () => ({ useAppData: () => mockData }));
jest.mock('../components/dialogs/AppDialogProvider', () => ({ useAppDialog: () => mockDialog }));
jest.mock('../hooks/useConfirmOutflow', () => ({ useConfirmOutflow: () => jest.fn(), useConfirmActivityChange: () => jest.fn() }));

const cashId = 'account_cash_default';
let sqlite: DatabaseSync;
let db: AppDb;
let renderer: ReactTestRenderer | undefined;
let groupId: string;
let ali: string, sara: string, hamza: string;
let counter = 0;

beforeEach(async () => {
  jest.clearAllMocks();
  mockNavigation.addListener.mockReturnValue(() => {});
  mockDialog.confirm.mockResolvedValue(true);
  sqlite = new DatabaseSync(':memory:');
  const adapter = {
    execAsync: async (sql: string) => { sqlite.exec(sql); },
    runAsync: async (sql: string, ...params: (string | number | null)[]) => sqlite.prepare(sql).run(...params),
    getAllAsync: async (sql: string, ...params: (string | number | null)[]) => sqlite.prepare(sql).all(...params),
    getFirstAsync: async (sql: string, ...params: (string | number | null)[]) => sqlite.prepare(sql).get(...params) ?? null,
    withTransactionAsync: async (work: () => Promise<void>) => {
      sqlite.exec('BEGIN');
      try { await work(); sqlite.exec('COMMIT'); } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
    withExclusiveTransactionAsync: async (work: (txn: AppDb) => Promise<void>) => adapter.withTransactionAsync(() => work(db)),
  };
  db = adapter as unknown as AppDb;
  jest.mocked(SQLite.openDatabaseAsync).mockResolvedValue(db);
  await openAppDatabase();
  ali = await repo.savePerson(db, 'Ali');
  sara = await repo.savePerson(db, 'Sara');
  hamza = await repo.savePerson(db, 'Hamza');
  groupId = await saveGroupDetails(db, { name: 'Murree Trip', personIds: [ali, sara, hamza] });
});

afterEach(async () => {
  if (renderer) await act(async () => renderer!.unmount());
  renderer = undefined;
  expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  sqlite.close();
});

const you = { name: 'You', isSelf: true };
const person = (id: string, name: string) => ({ name, personId: id, isSelf: false });

/** Saves a bill, confirming any People balance that changes side, as the Split screen does. */
async function post(input: Omit<SharedExpensePostingInput, 'categoryId' | 'accountId' | 'groupId'> & { accountId?: string }) {
  const full = { categoryId: 'cat_expense_food', accountId: cashId, groupId, ...input } as SharedExpensePostingInput;
  for (let tries = 0; ; tries++) {
    try { return await saveSharedExpensePosting(db, full); } catch (reason) {
      const match = /crossing for (\S+) at (-?\d+) minor units/.exec(reason instanceof Error ? reason.message : '');
      if (!match || tries > 4) throw reason;
      full.crossingConfirmations = { ...full.crossingConfirmations, [match[1]]: Number(match[2]) };
    }
  }
}

/**
 * Hotel (You paid, old single-payer bill), Dinner (Ali paid), Fuel (Sara and
 * Hamza both paid) and Snacks (Hamza paid for Ali and Sara only; You not in it).
 */
async function trip() {
  await post({ title: 'Hotel', totalAmountMinor: 1200000, occurredOn: addDays(todayLocal(), -3), payerIsSelf: true,
    shares: [{ ...you, shareMinor: 300000 }, { ...person(ali, 'Ali'), shareMinor: 300000 }, { ...person(sara, 'Sara'), shareMinor: 300000 }, { ...person(hamza, 'Hamza'), shareMinor: 300000 }] });
  await post({ title: 'Dinner', totalAmountMinor: 600000, occurredOn: addDays(todayLocal(), -2), payerIsSelf: false, payerPersonId: ali,
    shares: [{ ...you, shareMinor: 200000 }, { ...person(ali, 'Ali'), shareMinor: 200000 }, { ...person(sara, 'Sara'), shareMinor: 200000 }] });
  await post({ title: 'Fuel', totalAmountMinor: 900000, occurredOn: addDays(todayLocal(), -1), payerIsSelf: false, payerPersonId: sara,
    shares: [{ ...you, shareMinor: 225000 }, { ...person(ali, 'Ali'), shareMinor: 225000 }, { ...person(sara, 'Sara'), shareMinor: 225000 }, { ...person(hamza, 'Hamza'), shareMinor: 225000 }],
    editor: { method: 'Equal', values: ['', '', '', ''] }, payers: [{ identity: personIdentity(sara), paidMinor: 500000 }, { identity: personIdentity(hamza), paidMinor: 400000 }] });
  await post({ title: 'Snacks', totalAmountMinor: 100000, occurredOn: todayLocal(), payerIsSelf: false, payerPersonId: hamza,
    shares: [{ ...person(ali, 'Ali'), shareMinor: 50000 }, { ...person(sara, 'Sara'), shareMinor: 50000 }],
    editor: { method: 'Equal', values: ['', ''] }, payers: [{ identity: personIdentity(hamza), paidMinor: 100000 }] });
}

async function breakdown(currency?: string) {
  return buildGroupBreakdown(await readGroupSnapshot(db, groupId, currency), await repo.listAllPeople(db));
}
const totals = (value: GroupBreakdown) => Object.fromEntries(value.members.map((m) => [m.name, { paid: m.paidMinor, share: m.shareMinor, made: m.paymentsMadeMinor, received: m.paymentsReceivedMinor, balance: m.balanceMinor }]));
const sentences = (value: GroupBreakdown) => value.debts.map((debt) => [debtSentence(debt, (id) => value.members.find((m) => m.identity === id)!.name), debt.amountMinor]);

async function payAli(amountMinor: number) {
  const snapshot = await readGroupSnapshot(db, groupId);
  const hotel = snapshot.targets.find((target) => target.person_id === ali && target.expense_title === 'Hotel')!;
  const balance = calculatePersonBalance((await repo.listPersonEntries(db)).filter((entry) => entry.person_id === ali));
  await settleGroup(db, { requestId: `request_${++counter}`, groupId, personId: ali, accountId: cashId, occurredOn: todayLocal(), targets: [{ targetEntryId: hotel.id, amountMinor }], expectedRevision: snapshot.revision, expectedBalanceMinor: balance });
}

test('every member gets paid, spent and balance totals, and who owes who adds up across all bill kinds', async () => {
  await trip();
  await payAli(60000);
  const value = await breakdown();
  expect(value.totalMinor).toBe(2800000);
  expect(value.unreadBills).toEqual([]);
  expect(value.consistent).toBe(true);
  expect(value.members.map((m) => m.name)).toEqual(['You', 'Ali', 'Hamza', 'Sara']);
  expect(totals(value)).toEqual({
    You: { paid: 1200000, share: 725000, made: 0, received: 60000, balance: 415000 },
    Ali: { paid: 600000, share: 775000, made: 60000, received: 0, balance: -115000 },
    Sara: { paid: 500000, share: 775000, made: 0, received: 0, balance: -275000 },
    Hamza: { paid: 500000, share: 525000, made: 0, received: 0, balance: -25000 },
  });
  expect(sentences(value)).toEqual([
    ['Sara owes you', 250000],
    ['Hamza owes you', 125000],
    ['Ali owes Hamza', 50000],
    ['Sara owes Hamza', 50000],
    ['Ali owes you', 40000],
    ['Ali owes Sara', 25000],
  ]);
  expect(value.members.reduce((sum, m) => sum + m.balanceMinor, 0)).toBe(0);
  expect(value.payments).toMatchObject([{ from: personIdentity(ali), to: 'SELF', amountMinor: 60000 }]);
  // The amounts with you are exactly the ones Settle works from.
  const snapshot = await readGroupSnapshot(db, groupId);
  for (const position of snapshot.positions) {
    const debt = value.debts.find((d) => [d.from, d.to].includes(personIdentity(position.personId)) && [d.from, d.to].includes('SELF'));
    expect(debt ? (debt.to === 'SELF' ? debt.amountMinor : -debt.amountMinor) : 0).toBe(position.balanceMinor);
  }
  const fuel = value.bills.find((bill) => bill.title === 'Fuel')!;
  expect(fuel.positions.find((p) => p.identity === personIdentity(hamza))).toEqual({ identity: personIdentity(hamza), paidMinor: 400000, shareMinor: 225000 });
  // Who pays who: your three lines stay as they are; Ali and Sara pay Hamza directly instead of through each other.
  expect(value.fewestPayments.map((debt) => [routeSentence(debt, (id) => value.members.find((m) => m.identity === id)!.name), debt.amountMinor])).toEqual([
    ['Sara pays you', 250000],
    ['Hamza pays you', 125000],
    ['Ali pays Hamza', 75000],
    ['Ali pays you', 40000],
    ['Sara pays Hamza', 25000],
  ]);
  for (const member of value.members) expect(netOf(value.fewestPayments, member.identity)).toBe(member.balanceMinor);
});

const netOf = (debts: GroupDebt[], identity: string) => debts.reduce((sum, d) => sum + (d.to === identity ? d.amountMinor : d.from === identity ? -d.amountMinor : 0), 0);
const P = (name: string) => personIdentity(name);
const d = (from: string, to: string, amountMinor: number): GroupDebt => ({ from, to, amountMinor });

test('who pays who joins a chain of debts into one payment', () => {
  expect(combineDebts([d(P('ali'), P('sara'), 1000), d(P('sara'), P('hamza'), 1000)])).toEqual([d(P('ali'), P('hamza'), 1000)]);
});

test('who pays who settles exact matches together first', () => {
  // Ali -70, Bilal -30, Cheema +50, Dar +30, Ejaz +20. Plain largest-first would need 4 payments.
  const debts = [d(P('ali'), P('cheema'), 50), d(P('ali'), P('dar'), 20), d(P('bilal'), P('dar'), 10), d(P('bilal'), P('ejaz'), 20)];
  const plan = combineDebts(debts);
  expect(plan).toHaveLength(3);
  expect(plan).toContainEqual(d(P('bilal'), P('dar'), 30));
});

test('who pays who never mixes separate sets of people, so it is never longer than the pairs', () => {
  // Joined together, largest-first would make 5 payments out of these 4 pairs.
  const debts = [d(P('a'), P('b'), 6), d(P('a'), P('c'), 4), d(P('d'), P('e'), 5), d(P('d'), P('f'), 4)];
  const plan = combineDebts(debts);
  expect(plan.length).toBeLessThanOrEqual(debts.length);
  for (const id of ['a', 'b', 'c', 'd', 'e', 'f']) expect(netOf(plan, P(id))).toBe(netOf(debts, P(id)));
  expect(plan.some((p) => ['a', 'b', 'c'].includes(p.from.slice(7)) !== ['a', 'b', 'c'].includes(p.to.slice(7)))).toBe(false);
});

test('who pays who keeps your lines exactly and every balance the same, for any debts', () => {
  let seed = 7;
  const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const ids = ['SELF', ...['a', 'b', 'c', 'd', 'e', 'f'].map(P)];
  for (let round = 0; round < 300; round++) {
    const pairs = new Map<string, GroupDebt>();
    for (let i = 0; i < 1 + Math.floor(random() * 15); i++) {
      const from = ids[Math.floor(random() * ids.length)]; const to = ids[Math.floor(random() * ids.length)];
      if (from !== to && !pairs.has([from, to].sort().join())) pairs.set([from, to].sort().join(), d(from, to, (1 + Math.floor(random() * 5)) * 2500));
    }
    const debts = [...pairs.values()];
    const plan = combineDebts(debts);
    expect(plan.length).toBeLessThanOrEqual(debts.length);
    expect(plan.every((p) => p.amountMinor > 0 && p.from !== p.to)).toBe(true);
    for (const id of ids) expect(netOf(plan, id)).toBe(netOf(debts, id));
    const withYou = (list: GroupDebt[]) => list.filter((p) => p.from === 'SELF' || p.to === 'SELF');
    expect(withYou(plan)).toEqual(withYou(debts));
  }
});

test('a net settlement with an offset clears the pair with you without changing anyone else', async () => {
  await trip();
  const snapshot = await readGroupSnapshot(db, groupId);
  const plan = buildGroupNetSettlement(snapshot.targets, ali, 100000);
  const balance = calculatePersonBalance((await repo.listPersonEntries(db)).filter((entry) => entry.person_id === ali));
  await settleGroup(db, { requestId: 'net', groupId, personId: ali, accountId: cashId, occurredOn: todayLocal(), targets: plan.targets, offsets: plan.offsets, nettingConfirmed: true, expectedRevision: snapshot.revision, expectedBalanceMinor: balance });
  const value = await breakdown();
  expect(value.consistent).toBe(true);
  expect(value.debts.some((d) => d.from === personIdentity(ali) && d.to === 'SELF')).toBe(false);
  expect(totals(value).Ali).toEqual({ paid: 600000, share: 775000, made: 100000, received: 0, balance: -75000 });
  expect(value.offsets).toMatchObject([{ identity: personIdentity(ali), amountMinor: 200000 }]);
  expect(sentences(value)).toContainEqual(['Ali owes Sara', 25000]);
});

test('bills in another currency are never added in', async () => {
  await trip();
  await repo.createAccount(db, { name: 'Cash', type: 'CASH', opening_balance_minor: 50000, currency: 'USD' });
  const usdId = (await repo.listAccounts(db)).find((account) => account.currency === 'USD')!.id;
  await post({ title: 'Museum', totalAmountMinor: 4000, accountId: usdId, occurredOn: todayLocal(), payerIsSelf: true, shares: [{ ...you, shareMinor: 2000 }, { ...person(ali, 'Ali'), shareMinor: 2000 }] });
  expect((await breakdown('PKR')).totalMinor).toBe(2800000);
  const usd = await breakdown('USD');
  expect(usd.currency).toBe('USD');
  expect(usd.totalMinor).toBe(4000);
  expect(sentences(usd)).toEqual([['Ali owes you', 2000]]);
  expect(usd.fewestPayments).toEqual(usd.debts);
  expect(totals(usd).Sara).toEqual({ paid: 0, share: 0, made: 0, received: 0, balance: 0 });
});

test('a bill whose saved details cannot be checked is left out and flagged, not guessed', async () => {
  await trip();
  const snapshot = await readGroupSnapshot(db, groupId);
  const broken = { ...snapshot, expenses: snapshot.expenses.map((e) => e.title === 'Snacks' ? { ...e, split_definition: '{"version":2}' } : e) };
  const value = buildGroupBreakdown(broken);
  expect(value.unreadBills.map((bill) => bill.title)).toEqual(['Snacks']);
  expect(value.consistent).toBe(false);
  expect(value.debts.some((d) => d.to === personIdentity(hamza) && d.from !== 'SELF')).toBe(false);
});

const allText = () => renderer!.root.findAllByType(Text).map((node) => [node.props.children].flat().join('')).join(' | ');
const row = (title: string) => renderer!.root.findAllByType(ListRow).find((node) => node.props.title === title)!;
async function render(Component: any, params: Record<string, unknown>) {
  mockData.db = db;
  mockData.accounts = await repo.listAccounts(db);
  mockData.allPeople = await repo.listAllPeople(db);
  mockData.people = await repo.listPeople(db);
  mockData.entries = await repo.listPersonEntries(db);
  mockData.groups = await repo.listGroups(db);
  await act(async () => { renderer = create(createElement(Component, { navigation: mockNavigation, route: { params } })); });
}

test('group page lists everyone with totals and who pays who, and opens a person page on tap', async () => {
  await trip();
  await render(GroupDetailScreen, { groupId });
  const text = allText();
  expect(text).toContain("Everyone's totals");
  expect(row('Sara').props.subtitle).toBe('Spent Rs. 7,750\nPaid Rs. 5,000');
  // Only the combined payments are listed: no pair-by-pair list, no count, no info button.
  expect(text).toContain('Who pays who');
  expect(text).not.toContain('Who owes who');
  expect(text).not.toContain('instead of');
  expect(renderer!.root.findAllByType(SectionHeader).find((node) => node.props.title === 'Who pays who')!.props.info).toBeUndefined();
  expect(renderer!.root.findAllByType(ListRow).filter((node) => / pays? /.test(node.props.title)).map((node) => [node.props.title, node.props.right.props.amount])).toEqual([
    ['Sara pays you', 250000],
    ['Hamza pays you', 125000],
    ['Ali pays you', 100000],
    ['Ali pays Hamza', 75000],
    ['Sara pays Hamza', 25000],
  ]);
  expect(row('Ali owes Sara')).toBeUndefined();
  expect(row('Ali pays Hamza').props.titleLines).toBe(2);
  await act(async () => row('Sara pays Hamza').props.onPress());
  expect(mockNavigation.navigate).toHaveBeenCalledWith('GroupMember', { groupId, identity: personIdentity(sara), currency: 'PKR' });
  await act(async () => row('Hamza').props.onPress());
  expect(mockNavigation.navigate).toHaveBeenCalledWith('GroupMember', { groupId, identity: personIdentity(hamza), currency: 'PKR' });
  await act(async () => renderer!.root.findAll((node) => node.props.accessibilityLabel === 'Open Ali in this group' && !!node.props.onPress)[0].props.onPress());
  expect(mockNavigation.navigate).toHaveBeenCalledWith('GroupMember', { groupId, identity: personIdentity(ali), currency: 'PKR' });
});

test('person page shows their totals, how they add up, who they pay, and every bill behind it', async () => {
  await trip();
  await payAli(60000);
  await render(GroupMemberScreen, { groupId, identity: personIdentity(ali), currency: 'PKR' });
  const text = allText();
  expect(text).toContain('Ali owes');
  expect(text).toContain('Paid for bills | Rs. 6,000');
  expect(text).toContain('Their share of bills | - Rs. 7,750');
  expect(text).toContain('Payments made to settle | + Rs. 600');
  expect(text).toContain('Owes | Rs. 1,150');
  // The same payments as the group page: Ali pays Hamza directly instead of paying Sara and Hamza separately.
  expect(text).toContain('Ali pays');
  expect(row('Hamza').props.subtitle).toBe('Ali pays Hamza');
  expect(row('Hamza').props.right.props.amount).toBe(75000);
  expect(row('You').props.right.props.amount).toBe(40000);
  expect(row('Sara')).toBeUndefined();
  expect(text).toContain('Nobody pays Ali in this group.');
  expect(text).toContain('Ali pays Sara — Rs. 2,250');
  expect(text).toContain('You pay Ali — Rs. 2,000');
  expect(text).toContain('Ali paid you');
  expect(text).toContain('Walleaf records only payments that involve you');
  await act(async () => row('Hamza').props.onPress());
  expect(mockNavigation.navigate).toHaveBeenCalledWith('GroupMember', { groupId, identity: personIdentity(hamza), currency: 'PKR' });
  await act(async () => renderer!.root.findAllByType(PrimaryButton).find((node) => node.props.title === 'Settle with Ali')!.props.onPress());
  expect(mockNavigation.navigate).toHaveBeenCalledWith('GroupSettle', { groupId, personId: ali, currency: 'PKR' });
  await act(async () => renderer!.root.findAllByType(SecondaryButton).find((node) => node.props.title === "Open Ali's People page")!.props.onPress());
  expect(mockNavigation.navigate).toHaveBeenCalledWith('PersonDetail', { personId: ali });
});

test('your own page shows what you get back and from whom', async () => {
  await trip();
  await render(GroupMemberScreen, { groupId, identity: 'SELF', currency: 'PKR' });
  const text = allText();
  expect(text).toContain('You get back');
  expect(text).toContain('You paid for bills | Rs. 12,000');
  expect(text).toContain('Your share of bills | - Rs. 7,250');
  expect(text).toContain('Gets back | Rs. 4,750');
  expect(text).toContain('You pay nobody in this group.');
  expect(text).toContain('Paid to you');
  expect(row('Sara').props.subtitle).toBe('Sara pays you');
  expect(row('Sara').props.right.props.amount).toBe(250000);
  expect(row('Ali').props.right.props.amount).toBe(100000);
  expect(row('Hamza').props.right.props.amount).toBe(125000);
  expect(renderer!.root.findAllByType(PrimaryButton).length).toBe(0);
});

test('a group with nothing yet shows everyone settled', async () => {
  await render(GroupDetailScreen, { groupId });
  expect(allText()).toContain('Who pays who');
  expect(allText()).toContain('Everyone is settled up in this group.');
  expect(row('You').props.subtitle).toBe('Spent Rs. 0\nPaid Rs. 0');
});

describe('group collector', () => {
  const route = (value: GroupBreakdown) => value.fewestPayments.map((debt) => [routeSentence(debt, (id) => value.members.find((m) => m.identity === id)!.name), debt.amountMinor]);
  const direct = [['Sara owes you', 250000], ['Hamza owes you', 125000], ['Ali owes you', 100000], ['Ali owes Hamza', 50000], ['Sara owes Hamza', 50000], ['Ali owes Sara', 25000]];
  async function collect(collector: string | null) {
    const snapshot = await readGroupSnapshot(db, groupId);
    await setGroupCollector(db, { groupId, currency: snapshot.currency, collector, expectedRevision: snapshot.revision });
  }

  test('with Hamza collecting, everyone settles with Hamza and nobody ends anywhere different', async () => {
    await trip();
    const before = await breakdown();
    expect(sentences(before)).toEqual(direct);
    const preview = await previewGroupCollector(db, await readGroupSnapshot(db, groupId), personIdentity(hamza));
    expect(preview).toEqual({ changed: 4, customized: 0, blocked: [], balances: [{ personId: hamza, balanceMinor: 475000 }] });
    await collect(personIdentity(hamza));
    const after = await breakdown();
    expect(after.collector).toEqual({ identity: personIdentity(hamza), mixed: false });
    expect(route(after)).toEqual([['Hamza pays you', 475000], ['Sara pays Hamza', 275000], ['Ali pays Hamza', 175000]]);
    expect(totals(after)).toEqual(totals(before));
    expect(after.consistent).toBe(true);
    // Your People balances follow: only Hamza, for your whole position in the group.
    const snapshot = await readGroupSnapshot(db, groupId);
    expect(Object.fromEntries(snapshot.positions.map((row) => [row.name, row.balanceMinor]))).toEqual({ Ali: 0, Hamza: 475000, Sara: 0 });
    // Removing the collector gives back the direct lines exactly.
    await collect(null);
    const again = await breakdown();
    expect(again.collector).toEqual({ identity: null, mixed: false });
    expect(sentences(again)).toEqual(direct);
    expect(totals(again)).toEqual(totals(before));
  });

  test('a new bill in a collector group follows the collector, and one bill without it shows the group as mixed', async () => {
    await trip();
    await collect(personIdentity(sara));
    await post({ title: 'Tea', totalAmountMinor: 40000, occurredOn: todayLocal(), payerIsSelf: false, payerPersonId: ali,
      shares: [{ ...you, shareMinor: 20000 }, { ...person(ali, 'Ali'), shareMinor: 20000 }], editor: { method: 'Equal', values: ['', ''] },
      payers: [{ identity: personIdentity(ali), paidMinor: 40000 }], collector: personIdentity(sara) });
    expect((await breakdown()).collector).toEqual({ identity: personIdentity(sara), mixed: false });
    await post({ title: 'Water', totalAmountMinor: 2000, occurredOn: todayLocal(), payerIsSelf: true,
      shares: [{ ...you, shareMinor: 1000 }, { ...person(ali, 'Ali'), shareMinor: 1000 }] });
    const mixed = await breakdown();
    expect(mixed.collector).toEqual({ identity: null, mixed: true });
    expect(mixed.members.reduce((sum, m) => sum + m.balanceMinor, 0)).toBe(0);
  });

  test('you cannot collect for a group with a bill you are not in that someone else paid, and nothing changes', async () => {
    await trip();
    const preview = await previewGroupCollector(db, await readGroupSnapshot(db, groupId), 'SELF');
    expect(preview.blocked.map((bill) => bill.title)).toEqual(['Snacks']);
    expect(preview.blocked[0].reason).toContain('You have no share in this bill');
    await expect(collect('SELF')).rejects.toThrow('Snacks: You have no share in this bill');
    expect(sentences(await breakdown())).toEqual(direct);
  });

  test('bills with payments already recorded are never changed, and a stale page is refused', async () => {
    await trip();
    const stale = await readGroupSnapshot(db, groupId);
    await payAli(60000);
    const preview = await previewGroupCollector(db, await readGroupSnapshot(db, groupId), personIdentity(hamza));
    expect(preview.blocked.map((bill) => bill.title)).toEqual(['Hotel']);
    expect(preview.blocked[0].reason).toContain('reconciled payments');
    await expect(setGroupCollector(db, { groupId, currency: stale.currency, collector: personIdentity(hamza), expectedRevision: stale.revision })).rejects.toThrow('This group changed');
    await expect(collect(personIdentity(hamza))).rejects.toThrow('Hotel:');
    expect((await breakdown()).collector).toEqual({ identity: null, mixed: false });
  });

  const collectorPicker = () => renderer!.root.findAllByType(Picker).find((node) => node.props.label === 'Collector');

  test('group page: choosing a collector shows your new balances, asks first, then updates the bills', async () => {
    await trip();
    await render(GroupDetailScreen, { groupId });
    expect(collectorPicker()!.props.rows.map((row: string[]) => row[1])).toEqual(['No collector', 'You', 'Ali', 'Hamza', 'Sara']);
    expect(collectorPicker()!.props.value).toBe('');
    mockDialog.confirm.mockResolvedValueOnce(false);
    await act(async () => collectorPicker()!.props.setValue(personIdentity(hamza)));
    const asked = mockDialog.confirm.mock.calls[0][0];
    expect(asked.title).toBe('Collect through Hamza?');
    expect(asked.message).toContain('Everyone who owes pays Hamza, and Hamza pays back everyone who paid extra.');
    expect(asked.message).toContain('4 bills will be updated. No money is moved.');
    expect(asked.message).toContain('Hamza owes you Rs. 4,750');
    expect((await breakdown()).collector.identity).toBeNull();
    await act(async () => collectorPicker()!.props.setValue(personIdentity(hamza)));
    expect((await breakdown()).collector.identity).toBe(personIdentity(hamza));
    await act(async () => renderer!.unmount());
    await render(GroupDetailScreen, { groupId });
    expect(collectorPicker()!.props.value).toBe(personIdentity(hamza));
    expect(row('Hamza pays you').props.right.props.amount).toBe(475000);
    expect(row('Sara pays Hamza').props.right.props.amount).toBe(275000);
    await act(async () => renderer!.root.findAllByType(PrimaryButton).find((node) => node.props.title === 'Add Group Expense')!.props.onPress());
    expect(mockNavigation.navigate).toHaveBeenCalledWith('Split', { groupId, collector: personIdentity(hamza) });
  });

  test('group page: a collector that cannot be used explains why and changes nothing', async () => {
    await trip();
    await render(GroupDetailScreen, { groupId });
    await act(async () => collectorPicker()!.props.setValue('SELF'));
    expect(mockDialog.confirm).not.toHaveBeenCalled();
    expect(mockDialog.showDialog).toHaveBeenCalledWith(expect.objectContaining({ title: 'Collector not changed', message: expect.stringContaining('Snacks: You have no share in this bill') }));
    expect(sentences(await breakdown())).toEqual(direct);
  });

  test('group page: no collector choice for an archived group or a group without bills', async () => {
    await render(GroupDetailScreen, { groupId });
    expect(collectorPicker()).toBeUndefined();
    await act(async () => renderer!.unmount());
    await trip();
    const snapshot = await readGroupSnapshot(db, groupId);
    await archiveGroup(db, groupId, snapshot.group.updated_at);
    await render(GroupDetailScreen, { groupId });
    expect(collectorPicker()).toBeUndefined();
  });
});
