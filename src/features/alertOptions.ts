import { device, preferences } from './device';
import { parseDateKey, toDateKey } from '../utils/date';

export const defaults = {
  planned: true,
  subscriptions: true,
  cancellation: true,
  time: '09:00',
  snooze: '180',
  snoozeTime: '20:00',
  quiet: true,
  from: '23:00',
  until: '08:00',
  combine: true,
  privacy: true,
  overdue: true,
  history: true,
  weekly: true,
  weekday: '0',
  weeklyTime: '18:00',
  actions: 'review',
  owed: false,
  owe: false,
  peopleFrequency: '7',
  peopleStart: '',
  peopleMinimum: '',
  peopleIds: [] as string[],
  budget: false,
  categories: false,
  pace: false,
  thresholds: ['75', '90', '100'],
  low: false,
  shortfall: false,
  floors: {} as Record<string, string>,
  expense: 'off',
  evening: '21:00',
  days: ['0', '1', '2', '3', '4', '5', '6'],
  backup: 'off',
  backupStart: '',
  backupChanges: '0',
  backupChanged: false,
  dismissed: [] as string[],
  followups: {} as Record<string, { date: string; every: string }>,
};
export type AlertOptions = typeof defaults;
export function readOptions(value: string): AlertOptions {
  try {
    return { ...defaults, ...JSON.parse(value) };
  } catch {
    return { ...defaults };
  }
}
export function options() {
  const p = preferences();
  const settings = readOptions(p.alerts);
  if (p.masked === 'yes') settings.privacy = true;
  if (p.lock === 'yes') {
    settings.actions = 'secure';
    settings.privacy = true;
  }
  return settings;
}
export const nativeOptions = () => (device ? options() : null);
export function localTime(day: string, time: string) {
  const at = parseDateKey(day);
  const [h, m] = time.split(':').map(Number);
  at.setHours(h, m, 0, 0);
  return at;
}
export function quietAdjusted(at: Date, config: AlertOptions) {
  if (!config.quiet || config.from === config.until) return at;
  const time = String(at.getHours()).padStart(2, '0') + ':' + String(at.getMinutes()).padStart(2, '0');
  const inside =
    config.from < config.until
      ? time >= config.from && time < config.until
      : time >= config.from || time < config.until;
  if (!inside) return at;
  const end = localTime(toDateKey(at), config.until);
  if (end <= at) end.setDate(end.getDate() + 1);
  return end;
}
export function snoozeDate(now: number, config: AlertOptions) {
  if (/^\d+$/.test(config.snooze)) return quietAdjusted(new Date(now + Number(config.snooze) * 60000), config);
  const next = localTime(
    toDateKey(new Date(now)),
    config.snooze === 'evening' ? config.evening : config.snooze === 'custom' ? config.snoozeTime : config.time,
  );
  if (next.getTime() <= now || config.snooze === 'tomorrow') next.setDate(next.getDate() + 1);
  return quietAdjusted(next, config);
}
