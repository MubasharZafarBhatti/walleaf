import type { AppDb } from '../database';
import { makeId, nowIso } from '../database';
import type { Category } from '../../types/models';

export async function createCategory(
  db: AppDb,
  input: { name: string; type: string; icon?: string; color_key?: string },
): Promise<void> {
  const name = input.name.trim();
  if (!name) throw new Error('Enter a category name.');
  if (input.type !== 'EXPENSE' && input.type !== 'INCOME')
    throw new Error('Choose a valid category type.');
  await db.withExclusiveTransactionAsync(async (txn) => {
    const duplicate = await txn.getFirstAsync(
      'SELECT id FROM categories WHERE deleted_at IS NULL AND lower(trim(name)) = lower(?) AND type = ? LIMIT 1;',
      name,
      input.type,
    );
    if (duplicate) throw new Error('CATEGORY_NAME_EXISTS');
    const ts = nowIso();
    await txn.runAsync(
      'INSERT INTO categories (id, name, type, icon, color_key, is_default, created_at, updated_at, sync_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);',
      makeId('category'),
      name,
      input.type,
      input.icon ?? 'pricetag-outline',
      input.color_key ?? 'primary',
      0,
      ts,
      ts,
      'LOCAL',
    );
  });
}

export async function renameCategory(
  db: AppDb,
  id: string,
  expectedUpdatedAt: string,
  name: string,
): Promise<void> {
  const cleanName = name.trim();
  if (!cleanName) throw new Error('Enter a category name.');
  await db.withExclusiveTransactionAsync(async (txn) => {
    const category = await txn.getFirstAsync<Category>(
      'SELECT * FROM categories WHERE id = ? AND deleted_at IS NULL;',
      id,
    );
    if (!category) throw new Error('Category is unavailable.');
    if (category.updated_at !== expectedUpdatedAt)
      throw new Error('Category changed. Reopen it before editing.');
    if (
      category.id === 'cat_expense_other' ||
      category.id === 'cat_income_other_income'
    )
      throw new Error('The fallback category name must stay available.');
    const duplicate = await txn.getFirstAsync(
      'SELECT id FROM categories WHERE id <> ? AND deleted_at IS NULL AND type = ? AND lower(trim(name)) = lower(?) LIMIT 1;',
      id,
      category.type,
      cleanName,
    );
    if (duplicate) throw new Error('CATEGORY_NAME_EXISTS');
    await txn.runAsync(
      'UPDATE categories SET name = ?, updated_at = ?, sync_status = ? WHERE id = ?;',
      cleanName,
      new Date(
        Math.max(Date.now(), Date.parse(expectedUpdatedAt) + 1),
      ).toISOString(),
      'LOCAL',
      id,
    );
  });
}

export async function archiveCategory(
  db: AppDb,
  id: string,
  expectedUpdatedAt: string,
): Promise<void> {
  await db.withExclusiveTransactionAsync(async (txn) => {
    const category = await txn.getFirstAsync<Category>(
      'SELECT * FROM categories WHERE id = ? AND deleted_at IS NULL;',
      id,
    );
    if (!category) throw new Error('Category is unavailable.');
    if (category.updated_at !== expectedUpdatedAt)
      throw new Error('Category changed. Reopen it before deleting.');
    if (category.is_archived) return;
    if (
      category.id === 'cat_expense_other' ||
      category.id === 'cat_income_other_income'
    )
      throw new Error('Keep the Other fallback category active.');
    const dependency = await txn.getFirstAsync<{ name: string; kind: string }>(
      "SELECT name, 'planned payment' kind FROM planned_payments WHERE category_id = ? AND status = 'ACTIVE' AND deleted_at IS NULL UNION ALL SELECT name, 'subscription' kind FROM subscriptions WHERE category_id = ? AND status = 'ACTIVE' AND deleted_at IS NULL LIMIT 1;",
      id,
      id,
    );
    if (dependency)
      throw new Error(
        `This category is used by the active ${dependency.kind} \"${dependency.name}\". Edit that future definition to choose another category before deleting this one.`,
      );
    await txn.runAsync(
      'UPDATE categories SET is_archived = 1, updated_at = ?, sync_status = ? WHERE id = ?;',
      new Date(
        Math.max(Date.now(), Date.parse(expectedUpdatedAt) + 1),
      ).toISOString(),
      'LOCAL',
      id,
    );
  });
}

/** User-facing deletion is metadata-only, including categories without history. */
export async function deleteCategory(
  db: AppDb,
  id: string,
  expectedUpdatedAt: string,
): Promise<void> {
  await archiveCategory(db, id, expectedUpdatedAt);
}

export async function restoreCategory(
  db: AppDb,
  id: string,
  expectedUpdatedAt: string,
): Promise<void> {
  await db.withExclusiveTransactionAsync(async (txn) => {
    const category = await txn.getFirstAsync<Category>(
      'SELECT * FROM categories WHERE id = ? AND deleted_at IS NULL;',
      id,
    );
    if (!category) throw new Error('Category is unavailable.');
    if (category.updated_at !== expectedUpdatedAt)
      throw new Error('Category changed. Reopen it before restoring.');
    const duplicate = await txn.getFirstAsync(
      'SELECT id FROM categories WHERE id <> ? AND deleted_at IS NULL AND is_archived = 0 AND type = ? AND lower(trim(name)) = lower(?) LIMIT 1;',
      id,
      category.type,
      category.name,
    );
    if (duplicate) throw new Error('CATEGORY_NAME_EXISTS');
    await txn.runAsync(
      'UPDATE categories SET is_archived = 0, updated_at = ?, sync_status = ? WHERE id = ?;',
      nowIso(),
      'LOCAL',
      id,
    );
  });
}
