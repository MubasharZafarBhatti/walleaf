import type { AppDb } from '../../database/database';
import { readSharedEvent } from '../activity/ActivityService';
import { buildSharedExpensePostingPlan, collectorInput, reopenSharedExpenseInput, rerouteSharedExpense, sharedReadOnlyReason } from '../sharedExpense/SharedExpenseService';
import { userRoutes } from '../split/SplitDefinition';
import { readGroupSnapshot, type GroupSnapshot } from './GroupService';

export type GroupCollectorPreview = {
  /** Bills whose collector would change. */
  changed: number;
  /** Bills with their own settlement (Customize my settlement), which the collector replaces. */
  customized: number;
  /** Bills that cannot be changed, and why. Nothing is changed while any remain. */
  blocked: { id: string; title: string; reason: string }[];
  /** Your balance from this group's bills with each person afterwards: positive means they owe you. */
  balances: { personId: string; balanceMinor: number }[];
};

/**
 * What settling every bill of a group (in the snapshot's currency) through one
 * collector would do, or settling directly again when `collector` is null.
 */
export async function previewGroupCollector(db: AppDb, snapshot: GroupSnapshot, collector: string | null): Promise<GroupCollectorPreview> {
  if (snapshot.group.is_archived) return { changed: 0, customized: 0, blocked: [{ id: snapshot.group.id, title: snapshot.group.name, reason: 'This group is archived.' }], balances: [] };
  const blocked: GroupCollectorPreview['blocked'] = [];
  const totals = new Map<string, number>();
  let changed = 0;
  let customized = 0;
  for (const expense of snapshot.expenses) {
    try {
      const records = await readSharedEvent(db, expense.id);
      const reason = await sharedReadOnlyReason(db, records);
      if (reason) { blocked.push({ id: expense.id, title: expense.title, reason }); continue; }
      const current = reopenSharedExpenseInput(records);
      const plan = buildSharedExpensePostingPlan(collectorInput(records, collector));
      if ((current.collector ?? null) !== collector) changed += 1;
      if (current.customUserSettlement) customized += 1;
      for (const route of userRoutes(plan.definition!.routes)) {
        const personId = route.identity.slice(7);
        totals.set(personId, (totals.get(personId) ?? 0) + (route.action === 'GIVE' ? route.amountMinor : -route.amountMinor));
      }
    } catch (reason) {
      blocked.push({ id: expense.id, title: expense.title, reason: reason instanceof Error ? reason.message : 'This bill cannot be changed.' });
    }
  }
  return { changed, customized, blocked, balances: [...totals].filter(([, balanceMinor]) => balanceMinor).map(([personId, balanceMinor]) => ({ personId, balanceMinor })) };
}

/**
 * Settles every bill of a group in one currency through `collector` (or directly
 * when null), all in one transaction: either every bill changes or none does.
 */
export async function setGroupCollector(db: AppDb, input: { groupId: string; currency: string; collector: string | null; expectedRevision: string }): Promise<void> {
  await db.withExclusiveTransactionAsync(async (txn) => {
    const snapshot = await readGroupSnapshot(txn, input.groupId, input.currency);
    if (snapshot.revision !== input.expectedRevision) throw new Error('This group changed. Open it again and choose the collector again.');
    const preview = await previewGroupCollector(txn, snapshot, input.collector);
    if (preview.blocked.length) throw new Error(`${preview.blocked[0].title}: ${preview.blocked[0].reason}`);
    for (const expense of snapshot.expenses) await rerouteSharedExpense(txn, expense.id, input.collector);
  });
}
