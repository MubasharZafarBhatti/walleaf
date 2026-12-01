/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite';
import * as SQLite from 'expo-sqlite';
import { openAppDatabase, type AppDb } from '../database/database';
import * as repo from '../database/repositories/repositories';
import { calculateSharedBill, collectorRoutes, personIdentity, type BillPosition, type SettlementRoute } from '../services/split/SharedBillCalculation';
import { createSharedDefinition, decodeSharedDefinition } from '../services/split/SplitDefinition';
import { readSharedEvent } from '../services/activity/ActivityService';
import { reopenSharedExpenseInput, rerouteSharedExpense, saveSharedExpensePosting, sharedIntegrityReason, type SharedExpensePostingInput } from '../services/sharedExpense/SharedExpenseService';
import { calculatePersonBalance } from '../services/people/PeopleBalanceService';
import { recordPeopleAction } from '../services/people/PersonService';
import { calculateAccountBalance } from '../services/finance/FinanceService';
import { todayLocal } from '../utils/date';

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));

const pos = (identity: string, paidMinor: number, shareMinor: number): BillPosition => ({ identity, paidMinor, shareMinor, netMinor: paidMinor - shareMinor });
const netIn = (routes: SettlementRoute[], identity: string) => routes.reduce((sum, r) => sum + (r.to === identity ? r.amountMinor : r.from === identity ? -r.amountMinor : 0), 0);
const you = { key: 'SELF', name: 'You', isSelf: true };
const p = (id: string) => ({ key: `PERSON:${id}`, name: id, personId: id, isSelf: false });

describe('collector routes', () => {
  test('everyone who owes pays the collector, and the collector pays back everyone who paid extra', () => {
    expect(collectorRoutes([pos('PERSON:a', 1000, 0), pos('PERSON:b', 0, 600), pos('SELF', 0, 400)], 'PERSON:c')).toEqual([
      { from: 'PERSON:b', to: 'PERSON:c', amountMinor: 600 },
      { from: 'SELF', to: 'PERSON:c', amountMinor: 400 },
      { from: 'PERSON:c', to: 'PERSON:a', amountMinor: 1000 },
    ]);
  });

  test('a collector who is in the bill keeps their own part out of the payments', () => {
    // Fuel Rs. 90: Sara paid 50, Hamza 40, four people share it equally (22.50 each), Ali collects.
    const result = calculateSharedBill({ totalMinor: 9000, method: 'Equal', participants: [you, p('ali'), p('hamza'), p('sara')], values: { SELF: '', 'PERSON:ali': '', 'PERSON:hamza': '', 'PERSON:sara': '' },
      payers: [{ identity: 'PERSON:sara', paidMinor: 5000 }, { identity: 'PERSON:hamza', paidMinor: 4000 }], collector: 'PERSON:ali' });
    expect(result.routes).toEqual([
      { from: 'SELF', to: 'PERSON:ali', amountMinor: 2250 },
      { from: 'PERSON:ali', to: 'PERSON:hamza', amountMinor: 1750 },
      { from: 'PERSON:ali', to: 'PERSON:sara', amountMinor: 2750 },
    ]);
    expect(result.userNetMinor).toBe(-2250);
  });

  test('for any bill and any collector, everyone ends exactly at their position and every line involves the collector', () => {
    let seed = 11;
    const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const people = ['a', 'b', 'c', 'd', 'e'];
    for (let round = 0; round < 300; round++) {
      const participants = [...(random() < 0.8 ? [you] : []), ...people.filter(() => random() < 0.6).map(p)];
      if (!participants.length) continue;
      const totalMinor = 100 + Math.floor(random() * 100000);
      const payerIds = ['SELF', ...people.map((id) => `PERSON:${id}`)].filter(() => random() < 0.5);
      if (!payerIds.length) payerIds.push('PERSON:a');
      const paid = payerIds.map((identity, index) => ({ identity, paidMinor: index === payerIds.length - 1 ? 0 : Math.floor(totalMinor / payerIds.length) }));
      paid[paid.length - 1].paidMinor = totalMinor - paid.slice(0, -1).reduce((sum, row) => sum + row.paidMinor, 0);
      const collector = ['SELF', ...people.map((id) => `PERSON:${id}`)][Math.floor(random() * 6)];
      let result;
      try {
        result = calculateSharedBill({ totalMinor, method: 'Equal', participants, values: Object.fromEntries(participants.map((row) => [row.key, ''])), payers: paid, collector });
      } catch (error) {
        // The only refusal: you as collector of a bill you have no share in while someone else is owed.
        expect(collector).toBe('SELF');
        expect(String(error)).toContain('You have no share in this bill');
        continue;
      }
      for (const position of result.positions) expect(netIn(result.routes, position.identity)).toBe(position.netMinor);
      if (!result.positions.some((position) => position.identity === collector)) expect(netIn(result.routes, collector)).toBe(0);
      expect(result.routes.every((route) => route.amountMinor > 0 && (route.from === collector || route.to === collector) && route.from !== route.to)).toBe(true);
    }
  });

  test('a collector replaces your own settlement, and you cannot collect for a bill you have no share in while someone else paid', () => {
    const bill = { totalMinor: 9000, method: 'Equal' as const, participants: [p('ali'), p('sara')], values: { 'PERSON:ali': '', 'PERSON:sara': '' } };
    expect(() => calculateSharedBill({ ...bill, participants: [you, p('ali')], values: { SELF: '', 'PERSON:ali': '' }, payers: [{ identity: 'PERSON:ali', paidMinor: 9000 }], collector: 'SELF', customUserSettlement: [] })).toThrow('either a collector or your own settlement');
    expect(() => calculateSharedBill({ ...bill, payers: [{ identity: 'PERSON:sara', paidMinor: 9000 }], collector: 'SELF' })).toThrow('You have no share in this bill');
    // Paying the whole bill without a share of your own is fine: nobody else is owed.
    expect(calculateSharedBill({ ...bill, payers: [{ identity: 'SELF', paidMinor: 9000 }], collector: 'SELF' }).routes).toEqual([
      { from: 'PERSON:ali', to: 'SELF', amountMinor: 4500 }, { from: 'PERSON:sara', to: 'SELF', amountMinor: 4500 },
    ]);
    expect(() => calculateSharedBill({ ...bill, payers: [{ identity: 'SELF', paidMinor: 9000 }], collector: 'Ali' })).toThrow('Invalid stable shared identity');
  });
});

describe('saved bill format', () => {
  const shares = [{ name: 'You', isSelf: true, shareMinor: 3000 }, { name: 'ali', personId: 'ali', isSelf: false, shareMinor: 3000 }, { name: 'sara', personId: 'sara', isSelf: false, shareMinor: 3000 }];
  const rows = shares.map((share, index) => ({ id: `row${index}`, split_group_id: 's', person_id: share.personId ?? null, name: share.name, is_self: share.isSelf ? 1 : 0, share_minor: share.shareMinor, created_at: '' }));
  const payers = [{ identity: 'PERSON:ali', paidMinor: 6000 }, { identity: 'PERSON:sara', paidMinor: 3000 }];
  const editor = { method: 'Equal' as const, values: ['', '', ''] };

  test('bills without a collector keep exactly the old saved fields', () => {
    const { definition } = createSharedDefinition(9000, shares, editor, payers);
    expect('collector' in definition).toBe(false);
    expect(decodeSharedDefinition(JSON.stringify(definition), 9000, rows)).toEqual(definition);
  });

  test('a collector is saved, read back, and checked against the saved settlement lines', () => {
    const { definition } = createSharedDefinition(9000, shares, editor, payers, undefined, {}, 'PERSON:sara');
    expect(definition.collector).toBe('PERSON:sara');
    expect(definition.routes).toEqual([{ from: 'SELF', to: 'PERSON:sara', amountMinor: 3000 }, { from: 'PERSON:sara', to: 'PERSON:ali', amountMinor: 3000 }]);
    const text = JSON.stringify(definition);
    expect(decodeSharedDefinition(text, 9000, rows)).toEqual(definition);
    expect(() => decodeSharedDefinition(JSON.stringify({ ...definition, collector: 'PERSON:ali' }), 9000, rows)).toThrow('does not match canonical math');
    expect(() => decodeSharedDefinition(JSON.stringify({ ...definition, collector: 7 }), 9000, rows)).toThrow('Invalid shared collector');
    expect(() => decodeSharedDefinition(JSON.stringify({ ...definition, customUserSettlement: [] }), 9000, rows)).toThrow('either a collector');
  });
});

describe('saving collector bills', () => {
  let sqlite: DatabaseSync;
  let db: AppDb;
  let ali: string, sara: string, hamza: string, bilal: string;
  const cash = 'account_cash_default';

  beforeEach(async () => {
    sqlite = new DatabaseSync(':memory:');
    const adapter = {
      execAsync: async (sql: string) => { sqlite.exec(sql); },
      runAsync: async (sql: string, ...params: (string | number | null)[]) => sqlite.prepare(sql).run(...params),
      getAllAsync: async (sql: string, ...params: (string | number | null)[]) => sqlite.prepare(sql).all(...params),
      getFirstAsync: async (sql: string, ...params: (string | number | null)[]) => sqlite.prepare(sql).get(...params) ?? null,
      withTransactionAsync: async (work: () => Promise<void>) => { sqlite.exec('BEGIN'); try { await work(); sqlite.exec('COMMIT'); } catch (error) { sqlite.exec('ROLLBACK'); throw error; } },
      withExclusiveTransactionAsync: async (work: (txn: AppDb) => Promise<void>) => adapter.withTransactionAsync(() => work(db)),
    };
    db = adapter as unknown as AppDb;
    jest.mocked(SQLite.openDatabaseAsync).mockResolvedValue(db);
    await openAppDatabase();
    [ali, sara, hamza, bilal] = [await repo.savePerson(db, 'Ali'), await repo.savePerson(db, 'Sara'), await repo.savePerson(db, 'Hamza'), await repo.savePerson(db, 'Bilal')];
  });
  afterEach(() => { expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]); sqlite.close(); });

  async function post(input: Omit<SharedExpensePostingInput, 'categoryId' | 'accountId'> & { accountId?: string }) {
    const full = { categoryId: 'cat_expense_food', accountId: cash, ...input } as SharedExpensePostingInput;
    for (let tries = 0; ; tries++) {
      try { return await saveSharedExpensePosting(db, full); } catch (reason) {
        const match = /crossing for (\S+) at (-?\d+) minor units/.exec(reason instanceof Error ? reason.message : '');
        if (!match || tries > 4) throw reason;
        full.crossingConfirmations = { ...full.crossingConfirmations, [match[1]]: Number(match[2]) };
      }
    }
  }
  const balance = async (personId: string) => calculatePersonBalance((await repo.listPersonEntries(db)).filter((entry) => entry.person_id === personId));
  const fuel = (collector?: string) => post({ title: 'Fuel', totalAmountMinor: 9000, occurredOn: todayLocal(), payerIsSelf: false, payerPersonId: sara,
    shares: [{ name: 'You', isSelf: true, shareMinor: 2250 }, { name: 'Ali', personId: ali, isSelf: false, shareMinor: 2250 }, { name: 'Sara', personId: sara, isSelf: false, shareMinor: 2250 }, { name: 'Hamza', personId: hamza, isSelf: false, shareMinor: 2250 }],
    editor: { method: 'Equal', values: ['', '', '', ''] }, payers: [{ identity: personIdentity(sara), paidMinor: 5000 }, { identity: personIdentity(hamza), paidMinor: 4000 }], ...(collector ? { collector } : {}) });

  test('with Ali collecting you owe only Ali, and the bill reopens with its collector', async () => {
    const plan = await fuel(personIdentity(ali));
    expect(plan.personEntries.map((entry) => [entry.person_id, entry.type, entry.amount_minor])).toEqual([[ali, 'BORROWED_FROM', 2250]]);
    expect([await balance(ali), await balance(sara), await balance(hamza)]).toEqual([-2250, 0, 0]);
    const records = await readSharedEvent(db, plan.splitGroup.id);
    expect(await sharedIntegrityReason(db, records)).toBeNull();
    expect(reopenSharedExpenseInput(records).collector).toBe(personIdentity(ali));
    // Your spending is your share; no cash left your account because you paid nothing.
    expect((await repo.listTransactions(db)).map((tx) => tx.amount_minor)).toEqual([2250]);
    expect(calculateAccountBalance((await repo.listAccounts(db))[0], await repo.listTransactions(db), await repo.listPersonEntries(db))).toBe(0);
  });

  test('a collector outside the bill is checked against what they already owe you', async () => {
    // Bilal already owes you Rs. 10. He collects for a bill he is not part of.
    await recordPeopleAction(db, { personId: bilal, action: 'GIVE', amountMinor: 1000, accountId: cash, title: 'Loan', occurredOn: todayLocal(), expectedBalanceMinor: 0 });
    const plan = await post({ title: 'Lunch', totalAmountMinor: 3000, occurredOn: todayLocal(), payerIsSelf: false, payerPersonId: ali,
      shares: [{ name: 'You', isSelf: true, shareMinor: 1500 }, { name: 'Ali', personId: ali, isSelf: false, shareMinor: 1500 }], editor: { method: 'Equal', values: ['', ''] },
      payers: [{ identity: personIdentity(ali), paidMinor: 3000 }], collector: personIdentity(bilal) });
    expect(plan.definition!.routes).toEqual([{ from: 'SELF', to: personIdentity(bilal), amountMinor: 1500 }, { from: personIdentity(bilal), to: personIdentity(ali), amountMinor: 1500 }]);
    expect(plan.definition!.classifications).toEqual([{ identity: personIdentity(bilal), balanceBeforeMinor: 1000, type: 'RECEIVED_BACK' }]);
    expect(await balance(bilal)).toBe(-500);
    expect(await balance(ali)).toBe(0);
    expect(await sharedIntegrityReason(db, await readSharedEvent(db, plan.splitGroup.id))).toBeNull();
  });

  test('re-routing a saved bill through you gives you every line, and back again restores the direct lines', async () => {
    const plan = await fuel();
    const direct = (await repo.listPersonEntries(db)).map((entry) => [entry.person_id, entry.amount_minor]);
    await db.withExclusiveTransactionAsync((txn) => rerouteSharedExpense(txn, plan.splitGroup.id, 'SELF'));
    expect([await balance(ali), await balance(sara), await balance(hamza)]).toEqual([2250, -2750, -1750]);
    const records = await readSharedEvent(db, plan.splitGroup.id);
    expect(await sharedIntegrityReason(db, records)).toBeNull();
    expect(records.transactions.map((tx) => tx.amount_minor)).toEqual([2250]);
    await db.withExclusiveTransactionAsync((txn) => rerouteSharedExpense(txn, plan.splitGroup.id, null));
    expect((await repo.listPersonEntries(db)).map((entry) => [entry.person_id, entry.amount_minor])).toEqual(direct);
    expect(reopenSharedExpenseInput(await readSharedEvent(db, plan.splitGroup.id)).collector).toBeUndefined();
  });

  test('you cannot be the collector of a bill you have no share in when someone else paid, and nothing is saved', async () => {
    await expect(post({ title: 'Their dinner', totalAmountMinor: 4000, occurredOn: todayLocal(), payerIsSelf: false, payerPersonId: sara,
      shares: [{ name: 'Ali', personId: ali, isSelf: false, shareMinor: 2000 }, { name: 'Sara', personId: sara, isSelf: false, shareMinor: 2000 }], editor: { method: 'Equal', values: ['', ''] },
      payers: [{ identity: personIdentity(sara), paidMinor: 4000 }], collector: 'SELF' })).rejects.toThrow('You have no share in this bill');
    expect(await repo.listSplitGroups(db)).toEqual([]);
    expect(await repo.listPersonEntries(db)).toEqual([]);
  });

  test('an archived person cannot become a new collector', async () => {
    await db.runAsync('UPDATE people SET is_archived = 1 WHERE id = ?;', bilal);
    await expect(fuel(personIdentity(bilal))).rejects.toThrow('Choose an available active collector');
  });
});
