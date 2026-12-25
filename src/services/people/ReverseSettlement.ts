import type { AppDb } from '../../database/database';
import { migration6 } from '../../database/migration6';
import type { PersonEntry } from '../../types/models';
import type { GroupSettlementInput } from '../groups/GroupService';
import { calculateAccountBalance } from '../finance/FinanceService';
import { listAccounts, listPersonEntries, listTransactions } from '../../database/repositories/repositories';
import { calculatePersonBalance } from './PeopleBalanceService';

type Link = { id: string; source_entry_id: string; target_entry_id: string; amount_minor: number };
type Request = { id: string; group_id: string; request_json: string };
const guards = migration6.split(/(?=CREATE TRIGGER )/)
  .filter(sql => /^CREATE TRIGGER (allocation_no_delete|settlement_no_delete) /.test(sql))
  .map(sql => ({ name: sql.split(' ')[2], sql: sql.trim().replace(/;$/, '') }));

export function isSettlement(entry: PersonEntry) {
  return !entry.deleted_at && !entry.split_group_id && !entry.financial_event_id && entry.type !== 'ADJUSTMENT' &&
    (entry.settlement_cash_minor != null || entry.id.startsWith('settled_') || entry.type === 'PAID_BACK' || entry.type === 'RECEIVED_BACK');
}

// Release only the exact links recorded by a group settlement. Guard definitions
// are checked and restored inside the same SQLite write transaction as the undo.
async function releaseLinks(tx: AppDb, entry: PersonEntry, request: Request) {
  const plan: GroupSettlementInput = JSON.parse(request.request_json);
  const invalid = new Error('Settlement links changed. No records were reversed.');
  if (plan.requestId !== request.id || plan.groupId !== request.group_id || plan.personId !== entry.person_id ||
      plan.accountId !== entry.account_id || plan.targets.reduce((n,t) => n+t.amountMinor,0) !== entry.amount_minor ||
      (plan.settlementCashMinor ?? null) !== (entry.settlement_cash_minor ?? null)) throw invalid;
  if (!await tx.getFirstAsync('SELECT id FROM groups WHERE id=? AND is_archived=0 AND deleted_at IS NULL', request.group_id))
    throw Error('Restore this group before undoing a settlement.');
  const links = await tx.getAllAsync<Link>('SELECT * FROM entry_allocations WHERE source_entry_id = ?',entry.id);
  if (links.length !== plan.targets.length || links.some(link => !plan.targets.some(t =>
    t.amountMinor === link.amount_minor && t.targetEntryId === link.target_entry_id))) throw invalid;
  for (const [i, offset] of (plan.offsets ?? []).entries()) {
    const link = await tx.getFirstAsync<Link>('SELECT * FROM entry_allocations WHERE id=?', request.id + '_offset_' + i);
    if (!link || link.source_entry_id !== offset.sourceEntryId || link.target_entry_id !== offset.targetEntryId ||
        link.amount_minor !== offset.amountMinor) throw invalid;
    if (await tx.getFirstAsync('SELECT id FROM group_settlement_requests WHERE source_entry_id=? AND id<>?', link.source_entry_id,request.id))
      throw Error('A later offset depends on this settlement.');
    links.push(link);
  }
  if (guards.length !== 2) throw invalid;
  for (const guard of guards) {
    const original = await tx.getFirstAsync<{ sql: string }>("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?",guard.name);
    if (original?.sql !== guard.sql) throw invalid;
    await tx.execAsync('DROP TRIGGER ' + guard.name);
  }
  for (const link of links) await tx.runAsync('DELETE FROM entry_allocations WHERE id=?', link.id);
  await tx.runAsync('DELETE FROM group_settlement_requests WHERE id=? AND source_entry_id=?', request.id,entry.id);
  for (const guard of guards) await tx.execAsync(guard.sql);
  return links;
}

export async function reverseSettlement(db: AppDb, expected: PersonEntry) {
  await db.withExclusiveTransactionAsync(async tx => {
    const entry = await tx.getFirstAsync<PersonEntry>('SELECT * FROM person_entries WHERE id=?',expected.id);
    if (!entry || !isSettlement(entry) || entry.updated_at !== expected.updated_at || entry.type !== expected.type ||
        entry.account_id !== expected.account_id || entry.person_id !== expected.person_id ||
        entry.amount_minor !== expected.amount_minor || entry.settlement_cash_minor !== expected.settlement_cash_minor)
      throw Error('Settlement changed. Reopen the record.');
    const account = (await listAccounts(tx)).find(a => a.id === entry.account_id);
    if (!account || !await tx.getFirstAsync('SELECT id FROM people WHERE id=? AND is_archived=0 AND deleted_at IS NULL',entry.person_id))
      throw Error('Restore the account and person first.');
    const request = await tx.getFirstAsync<Request>('SELECT * FROM group_settlement_requests WHERE source_entry_id=?',entry.id);
    const links = request ? await releaseLinks(tx,entry,request) : [];
    if (await tx.getFirstAsync('SELECT id FROM entry_allocations WHERE source_entry_id=? UNION ALL SELECT source_entry_id FROM allocation_exclusions WHERE source_entry_id=? LIMIT 1',entry.id,entry.id))
      throw Error('This payment is linked to a separate bill review.');
    const at = new Date().toISOString();
    const audit = JSON.stringify({ reversedAt: at, originalNote: entry.note, request, links });
    if (audit.length > 1000000) throw Error('Settlement history is too large to reverse safely.');
    await tx.runAsync("UPDATE person_entries SET deleted_at=?, updated_at=?, note=?, sync_status='LOCAL' WHERE id=?", at,at,audit,entry.id);
    const balance = calculateAccountBalance(account, await listTransactions(tx), await listPersonEntries(tx));
    const person = calculatePersonBalance(await tx.getAllAsync<PersonEntry>(
      'SELECT e.* FROM person_entries e JOIN accounts a ON a.id=e.account_id WHERE e.person_id=? AND a.currency=? AND e.deleted_at IS NULL',
      entry.person_id,account.currency));
    if (!Number.isSafeInteger(balance) || !Number.isSafeInteger(person)) throw Error('Balance outside supported range.');
  });
}
