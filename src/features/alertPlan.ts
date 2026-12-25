import type { ManagedReminder } from '../services/notifications/NotificationService';
import type {
  Account,
  Budget,
  Category,
  Person,
  PersonEntry,
  PlannedPayment,
  Subscription,
  Transaction,
} from '../types/models';
import type { AppDb } from '../database/database';
import * as repo from '../database/repositories/repositories';
import { calculateAccountBalance } from '../services/finance/FinanceService';
import { personEntryDelta } from '../services/people/PeopleBalanceService';
import { formatMoney, moneyToMinorUnits } from '../utils/money';
import { addDays, parseDateKey, toDateKey } from '../utils/date';
import { type AlertOptions, localTime, quietAdjusted } from './alertOptions';
import { bills, dayDistance, totals } from './overview';
import { preferences } from './device';

type Snapshot = {
  accounts: Account[];
  transactions: Transaction[];
  entries: PersonEntry[];
  people: Person[];
  budgets: Budget[];
  categories: Category[];
  plans: PlannedPayment[];
  subs: Subscription[];
  main: string;
  currencies: Map<string, string>;
  lastBackup: string;
};

export async function readSnapshot(
  db: AppDb,
  main: string,
  plans: PlannedPayment[],
  subs: Subscription[],
  date: string,
  cfg: AlertOptions,
): Promise<Snapshot> {
  const needFunds = cfg.low || cfg.shortfall;
  const needPeople = cfg.owe || cfg.owed;
  const needPlan = cfg.budget || cfg.categories || cfg.pace;
  const needBackup = cfg.backup !== 'off';
  const [accounts, transactions, entries, people, budgets, categories, codes] = await Promise.all([
    needFunds ? repo.listAccounts(db) : [],
    needFunds || needBackup
      ? repo.listTransactions(db)
      : needPlan || cfg.weekly || cfg.expense !== 'off'
        ? db.getAllAsync<Transaction>(
            'SELECT * FROM transactions WHERE deleted_at IS NULL AND occurred_on >= ? AND occurred_on <= ?',
            needPlan ? [date.slice(0, 7) + '-01', addDays(date, -6)].sort()[0] : addDays(date, -6),
            addDays(date, 28),
          )
        : [],
    needPeople || needFunds || needBackup ? repo.listPersonEntries(db) : [],
    needPeople ? repo.listPeople(db) : [],
    needPlan ? repo.listBudgets(db, date.slice(0, 7)) : [],
    cfg.categories ? repo.listCategories(db) : [],
    needPlan || needPeople || cfg.weekly ? repo.listAccountCurrencies(db) : [],
  ]);
  return {
    accounts,
    transactions,
    entries,
    people,
    budgets,
    categories,
    plans,
    subs,
    main,
    lastBackup: preferences().lastBackup,
    currencies: new Map(codes.map((c) => [c.id, c.currency])),
  };
}

export function planAlerts(data: Snapshot, cfg: AlertOptions, now: Date, previous: Record<string, number>) {
  const today = toDateKey(now),
    month = today.slice(0, 7);
  const next: Record<string, number> = {};
  const rows: ManagedReminder[] = [];
  const at = (date: string, time = cfg.time) => quietAdjusted(localTime(date, time), cfg);
  const soon = quietAdjusted(new Date(now.getTime() + 60000), cfg);
  const code = (id: string) => data.currencies.get(id) ?? data.main;
  function add(key: string, date: Date, title: string, body: string, panel: string, person?: string) {
    if (date <= now || !Number.isFinite(date.getTime()) || cfg.dismissed.includes(key) ||
      (key.startsWith('late:') && cfg.dismissed.includes(key.slice(0,key.lastIndexOf(':'))))) return;
    rows.push({
      key: 'wl19_' + key,
      kind: 'NOTICE',
      panel,
      sourceId: person ?? key,
      occurrenceDate: toDateKey(date),
      triggerAt: date,
      title,
      body,
    });
  }
  // Keep the first trigger time while a condition holds. Refreshes never postpone or repeat it.
  function once(key: string, title: string, body: string, panel: string) {
    next[key] = previous[key] ?? soon.getTime();
    add(key, new Date(next[key]), title, body, panel);
  }
  for (const key of Object.keys(previous))
    if (key.startsWith('budget:' + month + ':') && previous[key] <= now.getTime()) next[key] = previous[key];
  if (cfg.owed || cfg.owe) {
    const balances = new Map<string, Map<string, number>>();
    for (const e of data.entries) {
      if (e.deleted_at) continue;
      const group = balances.get(e.person_id) ?? new Map<string, number>();
      const c = code(e.account_id);
      group.set(c, (group.get(c) ?? 0) + personEntryDelta(e.type, e.amount_minor));
      balances.set(e.person_id, group);
    }
    for (const p of data.people) {
      if (p.deleted_at || p.is_archived || (cfg.peopleIds.length && !cfg.peopleIds.includes(p.id))) continue;
      const rule = cfg.followups[p.id];
      const start = rule?.date || cfg.peopleStart || today;
      const every = Number(rule?.every ?? cfg.peopleFrequency);
      for (const [c, n] of balances.get(p.id) ?? []) {
        if (!n || (n > 0 ? !cfg.owed : !cfg.owe) || Math.abs(n) < moneyToMinorUnits(cfg.peopleMinimum || '0'))
          continue;
        const elapsed = dayDistance(start, today);
        const first = every ? Math.max(0, Math.ceil(elapsed / every)) : 0;
        for (let i = first; i < first + (every ? 8 : 1); i++) {
          const day = addDays(start, i * every);
          if (i > first && day > addDays(today, 60)) break;
          add(
            'person:' + p.id + ':' + c + day,
            at(day),
            'Settlement reminder',
            (n > 0 ? p.name + ' owes you ' : 'You owe ' + p.name + ' ') + formatMoney(Math.abs(n), c),
            'person',
            p.id,
          );
        }
      }
    }
  }
  if (cfg.budget || cfg.categories || cfg.pace) {
    const grouped = new Map<string, ReturnType<typeof totals>>();
    for (const b of data.budgets) {
      if (b.deleted_at || b.month_key !== month || b.amount_minor <= 0) continue;
      const c = b.currency || data.main;
      if (!grouped.has(c))
        grouped.set(
          c,
          totals(
            data.transactions.filter((t) => code(t.account_id) === c),
            month + '-01',
            today,
          ),
        );
      const t = grouped.get(c)!;
      const spent = b.category_id ? (t.categories.get(b.category_id) ?? 0) : t.spent;
      const used = (100 * spent) / b.amount_minor;
      const prefix = 'budget:' + month + ':' + b.id + ':';
      const name = b.category_id
        ? (data.categories.find((item) => item.id === b.category_id)?.name ?? 'Category')
        : 'Monthly budget';
      if (b.category_id ? cfg.categories : cfg.budget)
        for (const value of cfg.thresholds) {
          if (used >= Number(value))
            once(
              prefix + value,
              name + ' · ' + value + '% reached',
              formatMoney(spent, c) + ' of ' + formatMoney(b.amount_minor, c) + ' used.',
              'budget',
            );
        }
      const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      if (cfg.pace && !b.category_id && used > (now.getDate() * 100) / days + 10 && used < 100)
        once(
          prefix + 'pace',
          'Spending ahead of plan',
          Math.round(used) + '% used with ' + Math.round((now.getDate() * 100) / days) + '% of the month gone.',
          'budget',
        );
    }
  }
  const due = cfg.shortfall || cfg.overdue ? bills(data.plans, data.subs, addDays(today, 7)) : [];
  if (cfg.low || cfg.shortfall)
    for (const a of data.accounts) {
      const balance = calculateAccountBalance(a, data.transactions, data.entries);
      const minimum = cfg.floors[a.id];
      if (cfg.low && minimum && balance < moneyToMinorUnits(minimum))
        once(
          'low:' + a.id,
          'Low account balance',
          a.name + ' has ' + formatMoney(balance, a.currency) + ' remaining.',
          'accounts',
        );
      const reserved = due.filter((b) => b.account === a.id).reduce((v, b) => v + b.amount, 0);
      if (cfg.shortfall && reserved && reserved > balance)
        once(
          'funds:' + a.id,
          'Check upcoming payments',
          a.name +
            ' needs ' +
            formatMoney(reserved - balance, a.currency) +
            ' more to cover unpaid bills through ' +
            addDays(today, 7) +
            '.',
          'upcoming',
        );
    }
  if (cfg.overdue) {
    const seen = new Set<string>();
    for (const b of due) {
      if (!b.enabled || !(b.plan ? cfg.planned : cfg.subscriptions) || seen.has(b.id)) continue;
      seen.add(b.id);
      for (const offset of [1, 3, 7, 14, 21, 28]) {
        const day = addDays(b.day, offset);
        if (day > addDays(today, 14)) break;
        add(
          'late:' + b.key + ':' + day,
          at(day),
          'Payment still open',
          b.name + ' was due ' + b.day + '.',
          'upcoming',
        );
      }
    }
  }
  if (cfg.expense !== 'off')
    for (let i = 0; i < 14; i++) {
      const day = addDays(today, i);
      if (!cfg.days.includes(String(parseDateKey(day).getDay()))) continue;
      const logged = data.transactions.filter(
        (t) => t.occurred_on === day && !t.deleted_at && t.type === 'EXPENSE',
      ).length;
      if (cfg.expense === 'empty' && logged) continue;
      add(
        'log:' + day,
        at(day, cfg.evening),
        'Anything left to record?',
        logged + ' expenses recorded for ' + day + '.',
        'expense',
      );
    }
  if (cfg.weekly)
    for (let i = 0; i < 28; i++) {
      const day = addDays(today, i);
      if (String(parseDateKey(day).getDay()) !== cfg.weekday) continue;
      const since = addDays(day, -6);
      const summary = totals(
        data.transactions.filter((t) => code(t.account_id) === data.main),
        since,
        day,
      );
      add(
        'week:' + day,
        at(day, cfg.weeklyTime),
        'Weekly summary',
        'Last 7 days · Income ' +
          formatMoney(summary.income, data.main) +
          ' · Spent ' +
          formatMoney(summary.spent, data.main) +
          '.',
        'report',
      );
    }
  if (cfg.backup !== 'off') {
    const base = data.lastBackup || cfg.backupStart;
    const changed = [...data.transactions, ...data.entries].filter((r) => !base || r.updated_at > base).length;
    const date = base ? toDateKey(new Date(base)) : today;
    if (!cfg.backupChanged || changed) {
      const when = at(addDays(date, Number(cfg.backup)));
      const key = 'backup:' + base + ':' + cfg.backup;
      const first = previous[key] ?? Math.max(when.getTime(), soon.getTime());
      next[key] = first;
      add(key, new Date(first), 'Backup due', 'Save a private copy of your records.', 'backup');
      const interval = Number(cfg.backup);
      for (let i = 1; i <= 3; i++) {
        const date = addDays(toDateKey(new Date(first)), interval * i);
        add(key + ':' + i, at(date), 'Backup follow-up', 'No newer copy has been confirmed.', 'backup');
      }
    }
    if (Number(cfg.backupChanges) > 0 && changed >= Number(cfg.backupChanges))
      once(
        'changes:' + base,
        'Backup recommended',
        changed + ' entries added or updated since your last checkpoint.',
        'backup',
      );
  }
  return { rows, next };
}
