import { AdaptiveText as Text } from '../components/AdaptiveText';
import { Reveal } from '../components/Motion';
import { changedName } from '../utils/formValidation';
import { categoryIcon } from '../utils/icons';
import { View } from 'react-native';
import { useState } from 'react';
import {
  Card,
  ListRow,
  PrimaryButton,
  SecondaryButton,
  SectionHeader,
  TextField,
} from '../components/common';
import { useAppDialog } from '../components/dialogs/AppDialogProvider';
import { FormScreen, Picker } from '../components/forms';
import { useAppData } from '../hooks/useAppData';
import { useSubmitGuard } from '../hooks/useSubmitGuard';
import { useDirtyForm } from '../hooks/useDirtyForm';
import { useThemedAlert, styles } from './screenShared';

export function CategoriesScreen() {
  const { db, repo, categories, refresh } = useAppData();
  const alert = useThemedAlert();
  const { confirm, showDialog } = useAppDialog();
  const [name, setName] = useState('');
  const [type, setType] = useState('EXPENSE');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const form = useSubmitGuard(refresh);
  const selected = categories.find((category) => category.id === selectedId);
  const dirty = useDirtyForm(
    !!name.trim() || !!(selected && editName.trim() !== selected.name),
    form.isSaving,
  );
  const save = () =>
    form.submit(async () => {
      if (!db || !name.trim())
        return alert('Name required', 'Do not use an empty category name.');
      try {
        await repo.createCategory(db, { name, type });
        await form.saved('Category saved', () => {
          setName('');
          setType('EXPENSE');
        });
      } catch (error) {
        alert(
          'Could not save category',
          error instanceof Error && error.message === 'CATEGORY_NAME_EXISTS'
            ? 'A category with this name is already reserved.'
            : error instanceof Error
              ? error.message
              : 'Please try again.',
        );
      }
    });
  const closeEditor = () => {
    setSelectedId(null);
  };
  const open = (category: (typeof categories)[number]) => {
    if (form.isSaving()) return;
    dirty.discard(() => {
      setSelectedId(selectedId === category.id ? null : category.id);
      setEditName(category.name);
    });
  };
  const rename = () =>
    form.submit(async () => {
      if (!db || !selected) return;
      try {
        await repo.renameCategory(
          db,
          selected.id,
          selected.updated_at,
          editName,
        );
        await form.saved('Category renamed', closeEditor);
      } catch (error) {
        showDialog({
          title: 'Could not rename category',
          message:
            error instanceof Error && error.message === 'CATEGORY_NAME_EXISTS'
              ? 'A category with this name is already reserved.'
              : error instanceof Error
                ? error.message
                : 'Please try again.',
        });
      }
    });
  const remove = () =>
    form.submit(async () => {
      if (
        !db ||
        !selected ||
        !(await confirm({
          title: 'Delete category?',
          message:
            'This category will be removed from new choices. Historical activity, reports and Spending Plan history will keep it.',
          destructive: true,
          cancelText: 'Cancel',
          confirmText: 'Delete Category',
        }))
      )
        return;
      try {
        await repo.deleteCategory(db, selected.id, selected.updated_at);
        await form.saved('Category deleted', closeEditor);
      } catch (error) {
        showDialog({
          title: 'Could not delete category',
          message: error instanceof Error ? error.message : 'Please try again.',
        });
      }
    });
  const renderCategory = (category: (typeof categories)[number]) => {
    const protectedCategory =
      category.id === 'cat_expense_other' ||
      category.id === 'cat_income_other_income';
    return (
      <View key={category.id} accessibilityLabel={`Category ${category.name}`}>
        <ListRow
          card
          icon={categoryIcon(category)}
          iconTone={category.type === 'INCOME' ? 'positive' : 'neutral'}
          title={category.name}
          subtitle={category.is_default ? 'Default' : 'Custom'}
          expanded={selectedId === category.id}
          onPress={() => open(category)}
        />
        <Reveal open={selectedId === category.id} origin="left">
          <Card>
            {protectedCategory ? (
              <Text style={styles.muted}>
                This required fallback category stays available for your
                records.
              </Text>
            ) : (
              <>
                <TextField
                  label="Name"
                  value={editName}
                  onChangeText={setEditName}
                />
                <PrimaryButton
                  title="Rename"
                  onPress={rename}
                  saving={form.saving}
                  disabled={!changedName(editName, category.name)}
                />
                <SecondaryButton
                  title="Delete Category"
                  disabled={form.saving}
                  onPress={remove}
                />
              </>
            )}
          </Card>
        </Reveal>
      </View>
    );
  };
  return (
    <FormScreen title="Categories">
      <SectionHeader title="Expense Categories" />
      {categories
        .filter((c) => c.type === 'EXPENSE' && !c.is_archived)
        .map(renderCategory)}
      <SectionHeader title="Income Categories" />
      {categories
        .filter((c) => c.type === 'INCOME' && !c.is_archived)
        .map(renderCategory)}
      <SectionHeader title="Add Category" />
      <TextField
        label="Name"
        placeholder="Pet Care"
        value={name}
        onChangeText={setName}
      />
      <Picker
        label="Type"
        value={type}
        setValue={setType}
        rows={[
          ['EXPENSE', 'Expense'],
          ['INCOME', 'Income'],
        ]}
      />
      <PrimaryButton
        title="Save"
        onPress={save}
        saving={form.saving}
        disabled={!name.trim()}
      />
    </FormScreen>
  );
}
