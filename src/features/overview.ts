import type { PlannedPayment, Subscription, Transaction } from '../types/models';
import { addDays, addMonthsNoDrift, parseDateKey } from '../utils/date';
import { advanceRecurrence } from '../utils/recurrence';
import { decodeScheduleProvenance } from '../services/planned/ScheduleProvenance';

// Empty historical months have no calendar entries. Keep this month and one preview month reachable.
export function calendarPages(rows:Transaction[],today:string){
  const current=today.slice(0,7)+'-01';
  const months=new Set([current,addMonthsNoDrift(current,1)]);
  for(const t of rows) if(!t.deleted_at && t.occurred_on<=today) months.add(t.occurred_on.slice(0,7)+'-01');
  return [...months].sort();
}

export function totals(rows: Transaction[], from: string, to: string) {
  let income = 0,
    spent = 0,
    count = 0;
  const categories = new Map<string, number>();
  for (const t of rows) {
    if (t.deleted_at || t.occurred_on < from || t.occurred_on > to) continue;
    if (t.type === 'INCOME') income += t.amount_minor;
    else if (t.type === 'EXPENSE') {
      spent += t.amount_minor;
      const key = t.category_id ?? '';
      categories.set(key, (categories.get(key) ?? 0) + t.amount_minor);
    } else continue;
    count++;
  }
  return { income, spent, count, categories };
}

export function bills(plans: PlannedPayment[], subs: Subscription[], through: string) {
  const rows: {
    key: string;
    name: string;
    day: string;
    amount: number;
    account: string;
    id: string;
    plan: boolean;
    enabled: boolean;
  }[] = [];
  for (const s of [...plans, ...subs]) {
    const plan = 'next_due_date' in s;
    if (s.deleted_at || s.status !== 'ACTIVE' || (plan && s.type !== 'EXPENSE')) continue;
    let day = plan ? s.next_due_date : s.next_renewal_date;
    const limit = plan ? s.occurrence_limit : s.total_cycles;
    const done = plan ? s.completed_occurrences : s.completed_cycles;
    let anchor = plan ? undefined : (s.recurrence_anchor_day ?? Number(s.start_date.slice(8)));
    try {
      if (s.schedule_provenance) anchor = decodeScheduleProvenance(s.schedule_provenance).anchorDay;
    } catch {
      continue;
    }
    for (
      let i = 0;
      i < 3660 && day <= through && (!s.end_date || day <= s.end_date) && (limit == null || done + i < limit);
      i++
    ) {
      rows.push({
        key: (plan ? 'p' : 's') + s.id + day,
        day,
        name: s.name,
        amount: s.amount_minor,
        account: s.account_id,
        id: s.id,
        plan,
        enabled: !!s.reminder_enabled,
      });
      const next = advanceRecurrence(
        day,
        plan ? s.recurrence_type : s.frequency_type,
        plan ? s.recurrence_interval : s.frequency_interval,
        anchor,
      );
      if (!next || next <= day) break;
      day = next;
    }
  }
  return rows.sort((a, b) => a.day.localeCompare(b.day));
}

export function dayDistance(start: string, end: string) {
  return Math.round((parseDateKey(end).getTime() - parseDateKey(start).getTime()) / 86400000);
}
export function nextPayday(today: string, anchor: string, cycle: string) {
  if (!anchor) return addMonthsNoDrift(today.slice(0, 7) + '-01', 1);
  if (today < anchor) return anchor;
  if (cycle !== 'month') {
    const n = cycle === 'week' ? 7 : 14;
    return addDays(anchor, (Math.floor(dayDistance(anchor, today) / n) + 1) * n);
  }
  const day = Number(anchor.slice(8));
  const first = today.slice(0, 7) + '-01';
  const current = addMonthsNoDrift(first, 0, day);
  return current > today ? current : addMonthsNoDrift(first, 1, day);
}
export function capacity(
  balance: number,
  committed: number,
  reserve: number,
  budgetLeft: number | null,
  days: number,
) {
  const cash = balance - committed - reserve;
  // Existing allocations and the spending plan are independent ceilings.
  const safe = Math.max(0, Math.min(cash, budgetLeft == null ? cash : budgetLeft - committed));
  return { safe, daily: Math.floor(safe / Math.max(days, 1)) };
}
export function priorPeriod(today: string) {
  const end = addMonthsNoDrift(today, -1);
  return { from: end.slice(0, 7) + '-01', to: end };
}
