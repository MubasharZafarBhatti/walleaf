import type { Account, PersonEntry, Transaction } from '../types/models';
import { personEntryAccountEffect, transactionAccountEffect } from '../services/finance/FinanceService';
import { totals } from './overview';

// Keep personal spending distinct from the cash paid on a shared bill.
export function daySummary(accounts: Account[], transactions: Transaction[], entries: PersonEntry[], today: string) {
  const ids = new Set(accounts.map(a => a.id));
  const daily = totals(transactions.filter(t => ids.has(t.account_id)), today, today);
  let opening = accounts.reduce((sum, a) => sum + a.opening_balance_minor, 0);
  let transfers = 0, adjustments = 0, people = 0, split = 0;
  for (const tx of transactions) {
    if (tx.deleted_at || tx.occurred_on > today) continue;
    let change = ids.has(tx.account_id) ? transactionAccountEffect(tx, tx.account_id, entries) : 0;
    const dest = tx.destination_account_id;
    if (dest && dest !== tx.account_id && ids.has(dest)) change += transactionAccountEffect(tx, dest, entries);
    if (tx.occurred_on < today) opening += change;
    else if (tx.type === 'TRANSFER') transfers += change;
    else if (tx.type === 'ADJUSTMENT') adjustments += change;
    else if (tx.type === 'EXPENSE' && ids.has(tx.account_id)) split += change + tx.amount_minor;
  }
  for (const entry of entries) {
    if (!entry.account_id || !ids.has(entry.account_id) || entry.occurred_on > today) continue;
    const change = personEntryAccountEffect(entry, entry.account_id);
    if (entry.occurred_on < today) opening += change;
    else if (entry.split_group_id) split += change;
    else people += change;
  }
  return { ...daily, opening, transfers, adjustments, people, split };
}
