import type { ManagedReminder } from '../services/notifications/NotificationService';
import type { AlertOptions } from './alertOptions';
import { useSyncExternalStore } from 'react';

export type LogRow = {
  key: string;
  at: number;
  title: string;
  body: string;
  panel: string;
  sourceId: string;
  occurrence: string;
  status?: string;
};
type Journal = { log: LogRow[]; marks: Record<string, number>; read: number; cleared: number };
const empty: Journal = { log: [], marks: {}, read: 0, cleared: 0 };
let cache = empty;
const callbacks = new Set<() => void>();
function subscribe(fn: () => void) {
  callbacks.add(fn);
  return () => {
    callbacks.delete(fn);
  };
}
export const useJournal = () => useSyncExternalStore(subscribe, () => cache);
function storage() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-sqlite/kv-store').default;
}
const id = 'walleaf.alerts.v1';
export function journal(): Journal {
  try {
    return { ...empty, ...JSON.parse(storage().getItemSync(id) || '{}') };
  } catch {
    return cache;
  }
}
export function writeJournal(change: Partial<Journal>) {
  const previous=journal();
  const value = { ...previous, ...change };
  if (JSON.stringify(cache) === JSON.stringify(value) && JSON.stringify(previous) === JSON.stringify(value))
    return;
  storage().setItemSync(id, JSON.stringify(value));
  cache = value;
  callbacks.forEach((fn) => fn());
}
export function markResponse(key: string, status: string) {
  const current = journal();
  if (!current.log.some((r) => r.key === key)) return;
  writeJournal({ log: current.log.map((r) => (r.key === key ? { ...r, status } : r)) });
}
export function prepareAlerts(items: ManagedReminder[], config: AlertOptions) {
  const groups = new Map<string, ManagedReminder[]>();
  for (const r of items) {
    const id = config.combine ? String(r.triggerAt.getTime()) : r.key;
    const list = groups.get(id) ?? [];
    list.push(r);
    groups.set(id, list);
  }
  return Array.from(groups.values()).map((group) => {
    const first = group[0];
    const joined = group.length > 1;
    const base: ManagedReminder = joined
      ? {
          ...first,
          key: 'wl19_batch_' + first.triggerAt.getTime(),
          kind: 'NOTICE',
          panel: 'centre',
          title: group.length + ' reminders',
          body: 'Open Walleaf to review your reminders.',
          sourceId: 'centre',
        }
      : first;
    const alert = {
      ...base,
      members: group,
      category: base.panel || config.actions !== 'quick' ? ('review' as const) : base.category,
    };
    return config.privacy
      ? {
          ...alert,
          title: 'Walleaf',
          body: joined ? group.length + ' reminders to review.' : 'You have a reminder to review.',
        }
      : alert;
  });
}

export function recordSchedule(
  items: ManagedReminder[],
  pending: Set<string>,
  now: number,
  history: boolean,
  marks: Record<string, number>,
  snoozes: LogRow[] = [],
) {
  const current = journal();
  const past = history ? current.log.filter((r) => r.at <= now && r.at > current.cleared).slice(-100) : [];
  const future: LogRow[] = [...snoozes];
  const accepted = new Set<string>();
  for (const item of items)
    if (pending.has(item.key))
      for (const r of item.members ?? [item]) {
        accepted.add(r.key);
        future.push({
          key: r.key,
          at: r.triggerAt.getTime(),
          title: r.title,
          body: r.body,
          sourceId: r.sourceId,
          panel: r.panel ?? (r.kind === 'PLANNED_DUE' ? 'planned' : 'subscription'),
          occurrence: r.occurrenceDate,
        });
      }
  const kept = Object.fromEntries(Object.entries(marks).filter(([k, t]) => t <= now || accepted.has('wl19_' + k)));
  writeJournal({ log: [...past, ...future.sort((a, b) => a.at - b.at).slice(0, 200)], marks: kept });
}
