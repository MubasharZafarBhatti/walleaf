import type { SplitGroup, SplitParticipant } from '../../types/models';
import { reopenSharedExpenseInput } from '../sharedExpense/SharedExpenseService';
import { calculateSharedBill, personIdentity, routeSettlements, selfIdentity, type SettlementRoute } from '../split/SharedBillCalculation';
import { minorUnitsToMoney } from '../../utils/money';
import type { GroupSnapshot } from './GroupService';

/** One person's (or your) totals in a group, in the snapshot's currency. */
export type GroupMemberTotals = {
  /** 'SELF' or 'PERSON:<id>'. */
  identity: string;
  personId: string | null;
  name: string;
  isSelf: boolean;
  isMember: boolean;
  /** Money they put in for the group's bills. */
  paidMinor: number;
  /** Their own part of the bills: what the group spent on them. */
  shareMinor: number;
  /** Recorded payments they made to settle up (only payments between you and someone are recorded). */
  paymentsMadeMinor: number;
  /** Recorded payments they received to settle up. */
  paymentsReceivedMinor: number;
  /** Positive: the group owes them. Negative: they owe the group. Always the sum of `debts` to and from them. */
  balanceMinor: number;
  billCount: number;
};

/** `from` owes `to` this amount now. Each pair appears at most once. */
export type GroupDebt = { from: string; to: string; amountMinor: number };

export type GroupBillBreakdown = {
  id: string; title: string; occurredOn: string; totalMinor: number;
  positions: { identity: string; paidMinor: number; shareMinor: number }[];
  /** Who pays whom for this bill alone, before any payment. */
  routes: SettlementRoute[];
  /** The person everyone settles through on this bill, if any. */
  collector: string | null;
};

export type GroupPayment = { id: string; from: string; to: string; amountMinor: number; occurredOn: string; title: string; note: string | null };
export type GroupOffset = { id: string; identity: string; amountMinor: number; occurredOn: string; sourceTitle: string; targetTitle: string };

export type GroupBreakdown = {
  currency: string;
  totalMinor: number;
  members: GroupMemberTotals[];
  debts: GroupDebt[];
  /**
   * The same debts settled in as few payments as we can find. Debts with you are
   * kept exactly, so they still match Settle; debts between other people are combined.
   * Never longer than `debts`, and everyone ends at the same balance either way.
   */
  fewestPayments: GroupDebt[];
  /**
   * The collector every bill settles through, or null when none does. `mixed` is
   * true when only some bills have one, or they have different ones.
   */
  collector: { identity: string | null; mixed: boolean };
  bills: GroupBillBreakdown[];
  payments: GroupPayment[];
  offsets: GroupOffset[];
  /** Bills whose saved details could not be checked; they are left out rather than guessed. */
  unreadBills: { id: string; title: string }[];
  /** False when the recorded obligations do not match the bills (older invalid links). */
  consistent: boolean;
};

function add(a: number, b: number) {
  const sum = a + b;
  if (!Number.isSafeInteger(sum)) throw new Error('Amount is outside the supported range.');
  return sum;
}

/** Payers, shares and routes of one bill, through the same canonical math as its detail page. */
function readBill(expense: SplitGroup, participants: SplitParticipant[]): GroupBillBreakdown | null {
  try {
    const input = reopenSharedExpenseInput({ split: expense, participants, transactions: [], entries: [] });
    const keyed = input.shares.map((share) => ({ key: share.isSelf ? selfIdentity : personIdentity(share.personId!), name: share.name, personId: share.personId ?? undefined, isSelf: share.isSelf }));
    const values = Object.fromEntries(keyed.map((participant, index) => [participant.key, input.editor?.values[index] ?? minorUnitsToMoney(input.shares[index].shareMinor)]));
    const payers = input.payers ?? [{ identity: input.payerIsSelf ? selfIdentity : personIdentity(input.payerPersonId!), paidMinor: input.totalAmountMinor }];
    const result = calculateSharedBill({ totalMinor: input.totalAmountMinor, method: input.editor?.method ?? 'Exact', participants: keyed, values, commonCostMinor: input.editor?.commonCostMinor, payers, customUserSettlement: input.customUserSettlement, collector: input.collector });
    if (result.shares.some((share, index) => share.shareMinor !== input.shares[index].shareMinor)) return null;
    return { id: expense.id, title: expense.title, occurredOn: expense.occurred_on, totalMinor: expense.total_amount_minor,
      positions: result.positions.map(({ identity, paidMinor, shareMinor }) => ({ identity, paidMinor, shareMinor })), routes: result.routes, collector: input.collector ?? null };
  } catch {
    return null;
  }
}

/**
 * Combines the debts between other people into fewer payments. Debts with you are
 * left as they are, because Settle records your money person by person.
 *
 * Each set of people linked by debts is settled on its own, so the result is never
 * longer than the pairs it replaces: k people with a balance need at most k - 1
 * payments, and linking k people takes at least k - 1 pairs.
 */
export function combineDebts(debts: GroupDebt[]): GroupDebt[] {
  const others = debts.filter((debt) => debt.from !== selfIdentity && debt.to !== selfIdentity);
  const parent = new Map<string, string>();
  const find = (identity: string) => { let top = identity; while (parent.has(top)) top = parent.get(top)!; return top; };
  for (const debt of others) { const a = find(debt.from); const b = find(debt.to); if (a !== b) parent.set(a, b); }
  const sets = new Map<string, Map<string, number>>();
  for (const debt of others) {
    const root = find(debt.from);
    const net = sets.get(root) ?? new Map<string, number>();
    sets.set(root, net);
    net.set(debt.from, add(net.get(debt.from) ?? 0, -debt.amountMinor));
    net.set(debt.to, add(net.get(debt.to) ?? 0, debt.amountMinor));
  }
  const combined = [...sets.values()].flatMap((net) => {
    const routes: GroupDebt[] = [];
    // Someone who owes exactly what another is owed settles both in one payment, so pair those first.
    const people = [...net.keys()].sort();
    for (const debtor of people) {
      const owed = net.get(debtor)!;
      if (owed >= 0) continue;
      const creditor = people.find((identity) => net.get(identity) === -owed);
      if (!creditor) continue;
      routes.push({ from: debtor, to: creditor, amountMinor: -owed });
      net.set(debtor, 0); net.set(creditor, 0);
    }
    const positions = [...net].filter(([, netMinor]) => netMinor).map(([identity, netMinor]) => ({ identity, netMinor, paidMinor: Math.max(netMinor, 0), shareMinor: Math.max(-netMinor, 0) }));
    return [...routes, ...routeSettlements(positions)];
  });
  return [...debts.filter((debt) => debt.from === selfIdentity || debt.to === selfIdentity), ...combined];
}

/**
 * Everyone's totals in a group and who owes whom, in the snapshot's currency.
 *
 * Between you and a person the amounts are the open group obligations, so they
 * include payments, reconciliation and offsets exactly as Settle uses them.
 * Between two other people they come from the bills' settlement routes; Walleaf
 * records only your own payments, so nothing settled between them is known.
 */
export function buildGroupBreakdown(snapshot: GroupSnapshot, people: { id: string; name: string }[] = []): GroupBreakdown {
  const names = new Map<string, string>([[selfIdentity, 'You']]);
  for (const member of snapshot.members) if (member.person_id) names.set(personIdentity(member.person_id), member.name);
  for (const participant of snapshot.participants) if (!participant.is_self && participant.person_id) names.set(personIdentity(participant.person_id), participant.name);
  for (const expense of snapshot.expenses) if (!expense.payer_is_self && expense.payer_person_id) names.set(personIdentity(expense.payer_person_id), expense.payer_name);
  for (const position of snapshot.positions) names.set(personIdentity(position.personId), position.name);
  for (const person of people) names.set(personIdentity(person.id), person.name);

  const bills: GroupBillBreakdown[] = [];
  const unreadBills: GroupBreakdown['unreadBills'] = [];
  for (const expense of snapshot.expenses) {
    const bill = readBill(expense, snapshot.participants.filter((participant) => participant.split_group_id === expense.id));
    if (bill) bills.push(bill); else unreadBills.push({ id: expense.id, title: expense.title });
  }

  // Amount the lower identity owes the higher one; negative means the other way.
  const pairs = new Map<string, number>();
  const owe = (from: string, to: string, amountMinor: number) => {
    if (from === to || !amountMinor) return;
    const [low, high] = from < to ? [from, to] : [to, from];
    const key = `${low}\n${high}`;
    pairs.set(key, add(pairs.get(key) ?? 0, from === low ? amountMinor : -amountMinor));
  };
  for (const bill of bills) for (const route of bill.routes) if (route.from !== selfIdentity && route.to !== selfIdentity) owe(route.from, route.to, route.amountMinor);
  const withYou = new Map<string, number>();
  for (const target of snapshot.targets) withYou.set(target.person_id, add(withYou.get(target.person_id) ?? 0, target.direction * target.remaining_minor));
  for (const [personId, netMinor] of withYou) {
    if (netMinor > 0) owe(personIdentity(personId), selfIdentity, netMinor);
    else owe(selfIdentity, personIdentity(personId), -netMinor);
  }
  const debts = [...pairs].flatMap(([key, amount]) => {
    const [low, high] = key.split('\n');
    return amount > 0 ? [{ from: low, to: high, amountMinor: amount }] : amount < 0 ? [{ from: high, to: low, amountMinor: -amount }] : [];
  });

  const payments: GroupPayment[] = snapshot.history.map((entry) => {
    const sent = ['GIVEN', 'PAID_BACK'].includes(entry.type);
    const person = personIdentity(entry.person_id);
    return { id: entry.id, from: sent ? selfIdentity : person, to: sent ? person : selfIdentity, amountMinor: entry.allocated_minor, occurredOn: entry.occurred_on, title: entry.title, note: entry.note ?? null };
  });
  const offsets: GroupOffset[] = snapshot.offsets.map((offset) => ({ id: offset.id, identity: personIdentity(offset.person_id), amountMinor: offset.amount_minor, occurredOn: offset.occurred_on, sourceTitle: offset.source_title, targetTitle: offset.target_title }));

  const memberIds = new Set(snapshot.members.map((member) => member.is_self ? selfIdentity : personIdentity(member.person_id ?? '')));
  const identities = new Set<string>(memberIds);
  for (const bill of bills) for (const position of bill.positions) identities.add(position.identity);
  for (const debt of debts) { identities.add(debt.from); identities.add(debt.to); }
  for (const payment of payments) { identities.add(payment.from); identities.add(payment.to); }
  identities.delete(personIdentity(''));

  let consistent = !snapshot.invalidHistory;
  const members = [...identities].map((identity): GroupMemberTotals => {
    const own = bills.flatMap((bill) => bill.positions.filter((position) => position.identity === identity && (position.paidMinor || position.shareMinor)));
    const paidMinor = own.reduce((sum, position) => add(sum, position.paidMinor), 0);
    const shareMinor = own.reduce((sum, position) => add(sum, position.shareMinor), 0);
    const paymentsMadeMinor = payments.filter((payment) => payment.from === identity).reduce((sum, payment) => add(sum, payment.amountMinor), 0);
    const paymentsReceivedMinor = payments.filter((payment) => payment.to === identity).reduce((sum, payment) => add(sum, payment.amountMinor), 0);
    const balanceMinor = debts.reduce((sum, debt) => debt.to === identity ? add(sum, debt.amountMinor) : debt.from === identity ? add(sum, -debt.amountMinor) : sum, 0);
    if (balanceMinor !== paidMinor - shareMinor + paymentsMadeMinor - paymentsReceivedMinor) consistent = false;
    return { identity, personId: identity === selfIdentity ? null : identity.slice(7), name: names.get(identity) ?? 'Unavailable person', isSelf: identity === selfIdentity, isMember: memberIds.has(identity),
      paidMinor, shareMinor, paymentsMadeMinor, paymentsReceivedMinor, balanceMinor, billCount: own.length };
  }).sort((a, b) => Number(b.isSelf) - Number(a.isSelf) || Number(b.isMember) - Number(a.isMember) || a.name.localeCompare(b.name) || a.identity.localeCompare(b.identity));

  const order = new Map(members.map((member, index) => [member.identity, index]));
  const byAmount = (a: GroupDebt, b: GroupDebt) => b.amountMinor - a.amountMinor || order.get(a.from)! - order.get(b.from)! || order.get(a.to)! - order.get(b.to)!;
  debts.sort(byAmount);
  const collectors = new Set([...bills.map((bill) => bill.collector), ...(unreadBills.length ? [null] : [])]);
  const collector = { identity: collectors.size === 1 ? [...collectors][0] ?? null : null, mixed: collectors.size > 1 };
  // With one collector every pair already runs through them: show those lines as they are.
  // Otherwise combine; that is a shortcut only, so odd old records keep the full list.
  let fewestPayments = debts;
  if (!collector.identity) try { fewestPayments = combineDebts(debts).sort(byAmount); } catch { /* keep every pair */ }
  return { currency: snapshot.currency, totalMinor: snapshot.expenses.reduce((sum, expense) => add(sum, expense.total_amount_minor), 0), members, debts, fewestPayments, collector, bills, payments, offsets, unreadBills, consistent: consistent && !unreadBills.length };
}

/** "You owe Ali", "Ali owes you", "Ali owes Sara". */
export function debtSentence(debt: Pick<GroupDebt, 'from' | 'to'>, nameOf: (identity: string) => string) {
  if (debt.from === selfIdentity) return `You owe ${nameOf(debt.to)}`;
  return `${nameOf(debt.from)} owes ${debt.to === selfIdentity ? 'you' : nameOf(debt.to)}`;
}

/** "You pay Ali", "Ali pays you", "Ali pays Sara". */
export function routeSentence(route: Pick<SettlementRoute, 'from' | 'to'>, nameOf: (identity: string) => string) {
  if (route.from === selfIdentity) return `You pay ${nameOf(route.to)}`;
  return `${nameOf(route.from)} pays ${route.to === selfIdentity ? 'you' : nameOf(route.to)}`;
}
