import type { PersonEntry, Transaction } from '../types/models';
import { transactionAccountEffect, personEntryAccountEffect } from '../services/finance/FinanceService';

type Line = { date: string; title: string; account: string; source: string; amount: number };
export function statementRows(transactions: Transaction[], entries: PersonEntry[], names: ReadonlyMap<string,string>,
  currencyOf: ReadonlyMap<string,string>, month: string, currency: string, fallback: string) {
  const lines: Line[] = [];
  function append(date: string, title: string, id: string, source: string, amount: number) {
    if (!amount || (currencyOf.get(id) ?? fallback) !== currency) return;
    lines.push({ date, title: title.replace(/[\r\n]+/g, ' '), account: names.get(id) ?? id, source, amount });
  }
  for (const t of transactions) {
    if (t.deleted_at || !t.occurred_on.startsWith(month)) continue;
    for (const id of new Set([t.account_id,t.destination_account_id])) {
      if (id) append(t.occurred_on,t.title,id,t.source === 'MANUAL' ? t.type : t.source, transactionAccountEffect(t,id,entries));
    }
  }
  for (const e of entries) {
    if (e.deleted_at || !e.occurred_on.startsWith(month)) continue;
    append(e.occurred_on,e.title,e.account_id,e.split_group_id ? 'SPLIT' : 'PEOPLE',personEntryAccountEffect(e,e.account_id));
  }
  return lines.sort((a,b) => a.date.localeCompare(b.date));
}

export function quote(value: string) {
  const safe = /^[\s]*[=+@\-]/.test(value) ? "'" + value : value;
  return '"' + safe.replace(/"/g, '""') + '"';
}
export function statementCSV(rows: Line[], currency: string) {
  return ['Date,Account,Source,Description,Currency,Cash change', ...rows.map(r =>
    [quote(r.date),quote(r.account),quote(r.source),quote(r.title),quote(currency),(r.amount/100).toFixed(2)].join(','))].join('\r\n');
}
export function recurringTotals(transactions: Transaction[], month: string) {
  let subscriptions = 0, planned = 0;
  for (const t of transactions) {
    if (t.deleted_at || t.type !== 'EXPENSE' || !t.occurred_on.startsWith(month)) continue;
    if (t.source === 'SUBSCRIPTION') subscriptions += t.amount_minor;
    if (t.source === 'PLANNED') planned += t.amount_minor;
  }
  return { subscriptions, planned };
}
