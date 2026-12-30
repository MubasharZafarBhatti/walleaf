import type { AppDb } from '../database';
import { makeId, nowIso } from '../database';
import type { Settings } from '../../types/models';
import { moneyToMinorUnits } from '../../utils/money';
import {
  validateSetupInput,
  type SetupValidationInput,
} from '../../services/onboarding/OnboardingService';
import { monthKey, todayLocal } from '../../utils/date';
import { getSettings } from './queries';
import { saveBudget } from './budgets';

export async function setSetting(
  db: AppDb,
  key: keyof Settings,
  value: string,
): Promise<void> {
  await db.runAsync(
    'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?);',
    key,
    value,
  );
}
export async function completeSetup(
  db: AppDb,
  input: SetupValidationInput,
): Promise<void> {
  const validation = validateSetupInput(input);
  if (!validation.ok) throw new Error(validation.message);
  await db.withExclusiveTransactionAsync(async (txn) => {
    // A retry after a successful commit (but failed refresh) must not reset balances.
    const settings = await getSettings(txn);
    if (settings.setup_complete === 'true') return;
    const ts = nowIso();
    await txn.runAsync(
      'INSERT INTO accounts (id, name, type, currency, opening_balance_minor, created_at, updated_at, sync_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, type = excluded.type, currency = excluded.currency, opening_balance_minor = excluded.opening_balance_minor, is_archived = 0, deleted_at = NULL, updated_at = excluded.updated_at, sync_status = excluded.sync_status;',
      'account_cash_default',
      'Cash',
      'CASH',
      input.currency,
      validation.startingCashMinor,
      ts,
      ts,
      'LOCAL',
    );
    let defaultId = 'account_cash_default';
    if (input.extraAccount) {
      const extra = input.extraAccount;
      const id = makeId('account');
      await txn.runAsync(
        'INSERT INTO accounts (id,name,type,currency,opening_balance_minor,created_at,updated_at,sync_status) VALUES (?,?,?,?,?,?,?,?)',
        id,
        extra.name.trim(),
        extra.type,
        input.currency,
        moneyToMinorUnits(extra.opening.trim() || '0'),
        ts,
        ts,
        'LOCAL',
      );
      if (input.cashEnabled === false)
        await txn.runAsync(
          "UPDATE accounts SET is_archived=1 WHERE id='account_cash_default'",
        );
      if (input.choice === 'EXTRA' || input.cashEnabled === false)
        defaultId = id;
    }
    if (input.choice)
      await setSetting(
        txn,
        'default_account_id',
        input.choice === 'ASK' ? 'ASK' : defaultId,
      );
    await setSetting(txn, 'user_name', validation.name);
    await setSetting(txn, 'currency', input.currency);
    if (validation.monthlyPlanMinor !== null)
      await saveBudget(txn, {
        month_key: monthKey(todayLocal()),
        amount_minor: validation.monthlyPlanMinor,
      });
    await setSetting(txn, 'setup_complete', 'true');
  });
}
