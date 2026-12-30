import type { Account } from '../types/models';

export const homeSections = [
  ['recent', 'Recent Activity'],
  ['goals', 'Savings goals'],
  ['limits', 'Category budgets'],
  ['week', 'Weekly spending'],
  ['month', 'Monthly summary'],
  ['safe', 'Safe to spend'],
  ['favourites', 'Favourite expenses'],
  ['calendar', 'Financial calendar'],
  ['attention', 'Needs attention'],
  ['insights', 'Smart summary'],
  ['today', 'Today’s Summary'],
  ['payday', 'Payday countdown'],
  ['position', 'Financial snapshot'],
  ['savings', 'Savings opportunities'],
  ['none', 'Nothing'],
];

export function selectedSection(value: string) {
  return homeSections.find(([id]) => id === value)?.[0] ?? 'recent';
}

export function selectedSections(value: string) {
  const ids = Array.from(new Set(value.split(',').filter(id => id !== 'none' && homeSections.some(row => row[0] === id))));
  return ids.length ? ids.slice(0,3) : [value === 'none' ? 'none' : 'recent'];
}

export const shortcuts = [
  { route: 'Move', label:'Move', icon:'swap-horizontal-outline' },
  { route: 'Accounts', label: 'Accounts', icon: 'wallet-outline' },
  { route: 'Insights', label: 'Insights', icon: 'stats-chart-outline' },
  { route: 'Upcoming', label: 'Upcoming', icon: 'calendar-outline' },
  { route: 'Budget', label: 'Budget', icon: 'pie-chart-outline' },
] as const;

export function selectedShortcuts(value: string) {
  const ids = value.startsWith('v2:') ? value.slice(3).split(',') : [];
  return shortcuts.filter(s => ids.includes(s.route));
}

export function iconsOnly(count: number, width: number, fontScale: number) {
  return (width - 32 - (count - 1) * 4) / count < 12 + (count > 2 ? 63 : 38) * fontScale;
}

export const individual = (value: string) => value.startsWith('each:');
export const namedAccount = (value: string) => value.startsWith('named:');
export function encodeAccounts(ids: string[], separate: boolean, named: boolean) {
  const prefix = ids.length === 1 ? (named ? 'named:' : '') : (separate ? 'each:' : '');
  return prefix + JSON.stringify(ids);
}
export type BalanceChoice = 'all' | 'hidden' | string[];
export function balanceChoice(value: string): BalanceChoice {
  if (value === 'all') return 'all';
  if (value === 'hidden') return 'hidden';
  try {
    const ids = JSON.parse(individual(value) ? value.slice(5) : namedAccount(value) ? value.slice(6) : value);
    if (Array.isArray(ids) && ids.length && ids.every(id => typeof id === 'string')) return ids;
  } catch { /* A damaged selection must never reveal every balance. */ }
  return 'hidden';
}

export function homeAccounts(accounts: Account[], value: string, currency?: string) {
  const choice = balanceChoice(value);
  if (choice === 'hidden') return [];
  const ids = choice === 'all' ? null : new Set(choice);
  return accounts.filter(a => !a.is_archived && !a.deleted_at && (!currency || a.currency === currency)
    && (!ids || ids.has(a.id)));
}

export function balanceLabel(accounts: Account[], value: string) {
  if (value === 'all') return 'All accounts';
  if (balanceChoice(value) === 'hidden') return 'Hidden';
  if (!accounts.length) return 'No accounts selected';
  return accounts.length === 1 ? accounts[0].name : accounts.length + ' accounts';
}
