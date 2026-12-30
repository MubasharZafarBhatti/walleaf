import type { AppDb } from '../database';
import { accountCurrencyLock } from '../migration14';
import { makeId, nowIso } from '../database';
import type { Transaction } from '../../types/models';
import { accountTypeRows } from '../../services/accounts/AccountService';
import { currencyRows } from '../../utils/currency';

/**
 * A move between accounts in different currencies records the exact amount that
 * arrived (after any exchange fee); nothing is converted. Same currency: one amount.
 */
export async function receivedAmountFor(
  db: AppDb,
  input: Pick<
    Transaction,
    | 'type'
    | 'account_id'
    | 'destination_account_id'
    | 'destination_amount_minor'
  >,
): Promise<number | null> {
  if (input.type !== 'TRANSFER') return null;
  const from = await db.getFirstAsync<{ currency: string }>(
    'SELECT currency FROM accounts WHERE id = ?;',
    input.account_id,
  );
  const to = await db.getFirstAsync<{ currency: string }>(
    'SELECT currency FROM accounts WHERE id = ?;',
    input.destination_account_id ?? null,
  );
  if (!from || !to || from.currency === to.currency) return null;
  const received = input.destination_amount_minor;
  if (received == null || !Number.isSafeInteger(received) || received <= 0)
    throw new Error('Enter the amount that arrived.');
  return received;
}

/**
 * While everything is in one currency, changing it in Settings relabels all of
 * it, as before multiple currencies existed: amounts are never converted. Returns
 * false (and changes nothing) once anything uses another currency.
 */
export async function relabelOnlyCurrency(
  db: AppDb,
  to: string,
): Promise<boolean> {
  if (!currencyRows.some(([code]) => code === to))
    throw new Error('Choose a valid currency.');
  let relabelled = false;
  await db.withExclusiveTransactionAsync(async (txn) => {
    const from = await mainCurrency(txn);
    if (
      await txn.getFirstAsync(
        'SELECT 1 FROM accounts WHERE currency <> ? UNION ALL SELECT 1 FROM budgets WHERE currency <> ? UNION ALL SELECT 1 FROM goals WHERE currency <> ? LIMIT 1;',
        from,
        from,
        from,
      )
    )
      return;
    // The lock that keeps a used account's currency is lifted only for this one relabel.
    await txn.execAsync('DROP TRIGGER IF EXISTS account_currency_locked;');
    await txn.runAsync('UPDATE accounts SET currency = ?;', to);
    await txn.runAsync('UPDATE budgets SET currency = ?;', to);
    await txn.runAsync('UPDATE goals SET currency = ?;', to);
    await txn.runAsync(
      "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('currency', ?);",
      to,
    );
    await txn.execAsync(accountCurrencyLock);
    relabelled = true;
  });
  return relabelled;
}

/** The currency chosen in Settings: new accounts start with it and it is shown first. */
export async function mainCurrency(db: AppDb): Promise<string> {
  return (
    (
      await db.getFirstAsync<{ value: string }>(
        "SELECT value FROM app_settings WHERE key = 'currency';",
      )
    )?.value ?? 'PKR'
  );
}

export async function createAccount(
  db: AppDb,
  input: {
    name: string;
    type: string;
    opening_balance_minor: number;
    currency?: string;
  },
): Promise<void> {
  const cleanName = input.name.trim();
  if (!cleanName) throw new Error('Enter an account name.');
  if (!accountTypeRows.some(([type]) => type === input.type))
    throw new Error('Choose a valid account type.');
  if (
    !Number.isSafeInteger(input.opening_balance_minor) ||
    input.opening_balance_minor < 0
  )
    throw new Error('Enter a valid opening balance.');
  const currency = input.currency ?? (await mainCurrency(db));
  if (!currencyRows.some(([code]) => code === currency))
    throw new Error('Choose a valid currency.');
  await db.withExclusiveTransactionAsync(async (txn) => {
    // The same name is fine in another currency ("Cash" in Rs. and "Cash" in $).
    const duplicate = await txn.getFirstAsync(
      'SELECT id FROM accounts WHERE deleted_at IS NULL AND is_archived = 0 AND lower(trim(name)) = lower(?) AND currency = ? LIMIT 1;',
      cleanName,
      currency,
    );
    if (duplicate) throw new Error('ACCOUNT_NAME_EXISTS');
    const ts = nowIso();
    await txn.runAsync(
      'INSERT INTO accounts (id, name, type, currency, opening_balance_minor, created_at, updated_at, sync_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?);',
      makeId('account'),
      cleanName,
      input.type,
      currency,
      input.opening_balance_minor,
      ts,
      ts,
      'LOCAL',
    );
  });
}
