import type { AppDb } from '../database';
import { makeId, nowIso } from '../database';
import { saveSharedExpensePosting } from '../../services/sharedExpense/SharedExpenseService';

export async function createGroup(
  db: AppDb,
  input: {
    name: string;
    description?: string;
    personIds: string[];
    includeSelf?: boolean;
  },
): Promise<string> {
  const id = makeId('group');
  const ts = nowIso();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'INSERT INTO groups (id, name, description, created_at, updated_at, sync_status) VALUES (?, ?, ?, ?, ?, ?);',
      id,
      input.name.trim(),
      input.description?.trim() || null,
      ts,
      ts,
      'LOCAL',
    );
    if (input.includeSelf ?? true)
      await db.runAsync(
        'INSERT INTO group_members (id, group_id, person_id, is_self, created_at) VALUES (?, ?, ?, ?, ?);',
        makeId('group_member'),
        id,
        null,
        1,
        ts,
      );
    for (const personId of input.personIds)
      await db.runAsync(
        'INSERT INTO group_members (id, group_id, person_id, is_self, created_at) VALUES (?, ?, ?, ?, ?);',
        makeId('group_member'),
        id,
        personId,
        0,
        ts,
      );
  });
  return id;
}

export async function saveSplit(
  db: AppDb,
  input: {
    title: string;
    total_amount_minor: number;
    category_id: string;
    account_id: string;
    occurred_on: string;
    group_id?: string | null;
    payer_person_id?: string | null;
    payer_name?: string;
    payer_is_self?: boolean;
    editor?: import('../../services/split/SplitDefinition').SplitEditorInput;
    shares: {
      name: string;
      personId?: string;
      isSelf: boolean;
      shareMinor: number;
    }[];
  },
): Promise<void> {
  await saveSharedExpensePosting(db, {
    title: input.title,
    totalAmountMinor: input.total_amount_minor,
    categoryId: input.category_id,
    accountId: input.account_id,
    occurredOn: input.occurred_on,
    groupId: input.group_id ?? null,
    payerPersonId: input.payer_person_id ?? null,
    payerName: input.payer_name,
    payerIsSelf: input.payer_is_self !== false,
    editor: input.editor,
    shares: input.shares.map((share) => ({
      name: share.name,
      personId: share.personId ?? null,
      isSelf: share.isSelf,
      shareMinor: share.shareMinor,
    })),
  });
}
