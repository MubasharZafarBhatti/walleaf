import type { PersonEntry } from '../../types/models';

export const adjustmentLabels = ['Gave extra', 'Received less', 'Received extra', 'Gave less'] as const;
export type AdjustmentKind = typeof adjustmentLabels[number];
export type Adjustment = { entry: PersonEntry; kind: AdjustmentKind; change: number };

// Each source payment occurs once, even if several bills share it. A positive
// change means the user kept more cash than an exact settlement would leave.
export function settlementAdjustments(entries: readonly PersonEntry[]): Adjustment[] {
  const rows: Adjustment[] = [];
  for (const entry of entries) {
    const cash = entry.settlement_cash_minor;
    if (entry.deleted_at || entry.split_group_id || entry.type === 'ADJUSTMENT' ||
        cash == null || cash === entry.amount_minor) continue;
    const receiving = entry.type === 'RECEIVED_BACK' || entry.type === 'BORROWED_FROM';
    const extra = cash > entry.amount_minor;
    const kind = receiving ? (extra ? 'Received extra' : 'Received less') : (extra ? 'Gave extra' : 'Gave less');
    const change = receiving ? cash - entry.amount_minor : entry.amount_minor - cash;
    rows.push({ entry, kind, change });
  }
  return rows;
}

export function adjustmentTotals(rows: readonly Adjustment[]) {
  const totals: Record<AdjustmentKind, number> = {
    'Gave extra': 0, 'Received less': 0, 'Received extra': 0, 'Gave less': 0,
  };
  let net = 0;
  for (const { kind, change } of rows) {
    totals[kind] += change;
    net += change;
    if (!Number.isSafeInteger(totals[kind]) || !Number.isSafeInteger(net)) return null;
  }
  return { totals, net };
}
