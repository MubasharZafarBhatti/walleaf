import type { AppDb } from '../database/database';
import type { Settings, Transaction } from '../types/models';
import { todayLocal } from '../utils/date';
import { device } from './device';
import { weekSnapshots } from './week';

export async function publishWeek(
  settings: Settings | null,
  rows: Transaction[],
  accounts: ReadonlyMap<string, string>,
  today: string,
) {
  if (!device?.updateWeek) return;
  let snapshot = '';
  if (settings?.setup_complete === 'true') {
    try {
      snapshot = JSON.stringify(
        weekSnapshots(
          rows,
          settings.currency,
          settings.week_start,
          today,
          accounts,
        ),
      );
    } catch {
      // Never leave a previous total visible after a failed calculation.
    }
  }
  await device.updateWeek(snapshot).catch(() => {});
}

// A payment made from a notification can run with no React tree mounted.
export async function publishAfterPayment(db: AppDb) {
  if (!device?.updateWeek) return;
  try {
    const repo = await import('../database/repositories/queries');
    const [settings, rows, accounts] = await Promise.all([
      repo.getSettings(db),
      repo.listTransactions(db),
      repo.listAccountCurrencies(db),
    ]);
    await publishWeek(
      settings,
      rows,
      new Map(accounts.map((a) => [a.id, a.currency])),
      todayLocal(),
    );
  } catch {
    await device.updateWeek('').catch(() => {});
  }
}
