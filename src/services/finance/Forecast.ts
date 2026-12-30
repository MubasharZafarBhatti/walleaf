import { capacity, nextPayday, dayDistance } from '../../features/overview';
import { calculatePersonalSpending } from '../budget/BudgetService';
import { addDays } from '../../utils/date';
import { moneyToMinorUnits } from '../../utils/money';
import type { CurrencyData } from '../currency/CurrencyScope';
import { calculateAccountBalance } from './FinanceService';
import type {
  Account,
  Goal,
  PlannedPayment,
  Subscription,
} from '../../types/models';
import { advanceRecurrence } from '../../utils/recurrence';
import { decodeScheduleProvenance } from '../planned/ScheduleProvenance';

export function reserveForGoals(
  goals: Goal[],
  accounts: ReadonlySet<string>,
  except?: string,
) {
  return goals.reduce(
    (sum, g) =>
      !g.deleted_at &&
      !g.is_archived &&
      (!except || g.id !== except) &&
      g.linked_account_id &&
      accounts.has(g.linked_account_id)
        ? sum + Math.max(0, g.saved_minor ?? g.initial_saved_minor)
        : sum,
    0,
  );
}

// Project dates only. Never create payments or add expected income to available cash.
export function forecast(
  plans: PlannedPayment[],
  subs: Subscription[],
  from: string,
  to: string,
  ids?: ReadonlySet<string>,
) {
  let expenses = 0,
    income = 0,
    overdue = 0,
    count = 0;
  for (const s of [...plans, ...subs]) {
    if (
      s.deleted_at ||
      s.status !== 'ACTIVE' ||
      (ids && !ids.has(s.account_id))
    )
      continue;
    const sub = 'next_renewal_date' in s;
    let date: string | null = sub ? s.next_renewal_date : s.next_due_date;
    const repeats = sub ? s.frequency_type : s.recurrence_type;
    const interval = sub ? s.frequency_interval : s.recurrence_interval;
    const limit = sub ? s.total_cycles : s.occurrence_limit;
    let done = (sub ? s.completed_cycles : s.completed_occurrences) ?? 0;
    const anchor = s.schedule_provenance
      ? decodeScheduleProvenance(s.schedule_provenance).anchorDay
      : ((sub ? s.recurrence_anchor_day : null) ?? Number(date.slice(8)));
    const incoming = !sub && s.type === 'INCOME';
    while (
      date &&
      date <= to &&
      (!s.end_date || date <= s.end_date) &&
      (limit == null || done < limit)
    ) {
      if (date < from) {
        if (!incoming) overdue += s.amount_minor;
      } else {
        count++;
        if (incoming) income += s.amount_minor;
        else expenses += s.amount_minor;
      }
      done++;
      const next: string | null = advanceRecurrence(
        date,
        repeats,
        interval,
        anchor,
      );
      if (next && next <= date) break;
      date = next;
    }
  }
  return { expenses, income, overdue, count };
}
export function spendingEstimate(
  data: CurrencyData & { currency: string },
  accounts: Account[],
  cfg: { accounts: string[]; anchor: string; cycle: string; reserve: string },
  today: string,
) {
  const payday = nextPayday(today, cfg.anchor, cfg.cycle);
  const days = dayDistance(today, payday);
  const chosen = accounts.filter(
    (a) =>
      !a.deleted_at &&
      !a.is_archived &&
      a.currency === data.currency &&
      (!cfg.accounts.length || cfg.accounts.includes(a.id)),
  );
  const ids = new Set(chosen.map((a) => a.id));
  const cash = chosen.reduce(
    (sum, a) =>
      sum + calculateAccountBalance(a, data.transactions, data.entries),
    0,
  );
  const due = forecast(
    data.plannedPayments,
    data.subscriptions,
    today,
    addDays(payday, -1),
    ids,
  );
  const reserved = due.expenses + due.overdue;
  const savings = moneyToMinorUnits(cfg.reserve || '0');
  const linked = reserveForGoals(data.goals ?? [], ids);
  const limit = data.budgets.find((b) => !b.category_id)?.amount_minor;
  const left =
    limit == null
      ? null
      : limit - calculatePersonalSpending(data.transactions, today.slice(0, 7));
  const result = capacity(cash, reserved, savings + linked, left, days);
  return { cash, linked, savings, reserved, left, payday, days, result };
}
