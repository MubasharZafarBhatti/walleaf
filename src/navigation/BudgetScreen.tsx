import { SaveIssues, FormScreen, Picker } from '../components/forms';
import { AdaptiveText as Text } from '../components/AdaptiveText';
import { colors } from '../theme';
import { Ionicons } from '@expo/vector-icons';
import { validMoneyInput } from '../utils/formValidation';
import { categoryIcon } from '../utils/icons';
import { Pressable, View } from 'react-native';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import {
  Card,
  EmptyState,
  ListRow,
  PrimaryButton,
  ProgressBar,
  SecondaryButton,
  SectionHeader,
  TextField,
} from '../components/common';
import { useAppDialog } from '../components/dialogs/AppDialogProvider';
import { useAppData } from '../hooks/useAppData';
import { barPercent, percentLabel } from '../utils/progress';
import { useCurrencyData, useCurrencyInfo } from '../hooks/useCurrencyInfo';
import { CurrencyProvider, CurrencySwitch } from '../components/CurrencyView';
import { useSubmitGuard } from '../hooks/useSubmitGuard';
import { useDirtyForm } from '../hooks/useDirtyForm';
import { displayMonthYear, monthKey, todayLocal } from '../utils/date';
import { minorUnitsToMoney, moneyToMinorUnits } from '../utils/money';
import { getBudgetLimitState, normalizeBudgetThreshold } from '../utils/budget';
import {
  getBudgetRemaining,
  getBudgetUsagePercentage,
  getDailyAllowanceState,
  getThreeMonthCategorySuggestion,
  getCategoryExpenseTotal,
  getMonthlyExpenseTotal,
  shiftMonthKey,
} from '../services/budget/BudgetService';
import {
  copyPreviousMonthPlan,
  planMonthNavigation,
  createCategoryBudget,
  previewCopyPreviousMonth,
  removeCategoryBudget,
  updateCategoryBudget,
} from '../services/budget/SpendingPlanService';
import type { Budget } from '../types/models';
import { useThemedAlert, useMoneyFormat, styles } from './screenShared';

export function BudgetScreen({ navigation }: any = {}) {
  const { db, repo, categories, refresh, settings } = useAppData();
  // Each currency has its own plan, measured only against spending in that currency.
  const { currency, transactions, budgets } = useCurrencyData();
  const { setViewCurrency } = useCurrencyInfo();
  const alert = useThemedAlert();
  const { confirm } = useAppDialog();
  const fmtMoney = useMoneyFormat();
  const fmt = (amountMinor: number) => fmtMoney(amountMinor, currency);
  const today = todayLocal();
  const currentMonth = monthKey(today);
  const nextMonth = shiftMonthKey(currentMonth, 1);
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [allPlanRows, setPlanRows] = useState<Budget[]>(budgets);
  const [retry, retryRead] = useState(0);
  const [failed, setFailed] = useState(false);
  const planRows = failed
    ? []
    : allPlanRows.filter(
        (budget) =>
          budget.currency === currency && budget.month_key === selectedMonth,
      );
  const [loadingPlan, setLoadingPlan] = useState(true);
  const [previousMonth, setPreviousMonth] = useState<string | null>(null);
  const [followingMonth, setFollowingMonth] = useState<string | null>(
    nextMonth,
  );
  useEffect(() => {
    let active = true;
    setPreviousMonth(null);
    setFollowingMonth(null);
    if (db)
      void planMonthNavigation(db, selectedMonth, currentMonth, transactions)
        .then((months) => {
          if (active) {
            setPreviousMonth(months.previous);
            setFollowingMonth(months.next);
          }
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [db, selectedMonth, currentMonth, transactions, budgets]);
  const [amount, setAmount] = useState(() =>
    minorUnitsToMoney(
      budgets.find((budget) => !budget.category_id)?.amount_minor ?? 0,
    ).replace(/^0$/, ''),
  );
  const [amountBaseline, setAmountBaseline] = useState(amount);
  // The plan the amount field was filled from: a month in one currency.
  const planKey = `${selectedMonth}|${currency}`;
  const [amountMonth, setAmountMonth] = useState(planKey);
  const [categoryId, setCategoryId] = useState('');
  const [categoryAmount, setCategoryAmount] = useState('');
  const [editingBudget, setEditingBudget] = useState<Budget | null>(null);

  const reloadPlan = async () => {
    await refresh();
    if (db) setPlanRows(await repo.listBudgets(db, selectedMonth));
  };
  const form = useSubmitGuard(reloadPlan);
  const planReadGeneration = useRef(0);
  const applyLoadedPlan = useEffectEvent((rows: Budget[], month: string) => {
    if (month !== selectedMonth) return;
    setFailed(false);
    setPlanRows(rows);
    if (amountMonth !== planKey || amount === amountBaseline) {
      const next = rows.find(
        (budget) => !budget.category_id && budget.currency === currency,
      )?.amount_minor;
      const value = next == null ? '' : minorUnitsToMoney(next);
      setAmount(value);
      setAmountBaseline(value);
      setAmountMonth(planKey);
    }
  });
  const loadSelectedPlan = useEffectEvent(async () => {
    if (!db) return;
    const generation = ++planReadGeneration.current;
    setLoadingPlan(true);
    try {
      const rows = await repo.listBudgets(db, selectedMonth);
      if (generation === planReadGeneration.current)
        applyLoadedPlan(rows, selectedMonth);
    } catch {
      if (generation === planReadGeneration.current) {
        setFailed(true);
        setPlanRows([]);
        alert(
          'Could not load Spending Plan',
          'Return to this screen and try again.',
        );
      }
    } finally {
      if (generation === planReadGeneration.current) setLoadingPlan(false);
    }
  });
  useEffect(() => {
    loadSelectedPlan();
  }, [db, selectedMonth, budgets, currency, retry]);
  const guard = useDirtyForm(
    amount !== amountBaseline ||
      (editingBudget
        ? moneyToMinorUnits(categoryAmount) !== editingBudget.amount_minor ||
          categoryId !== editingBudget.category_id
        : !!categoryId || !!categoryAmount.trim()),
    form.isSaving,
  );

  const ready = !loadingPlan && !failed && amountMonth === planKey;
  const editingValid =
    !editingBudget ||
    (editingBudget.month_key === selectedMonth &&
      editingBudget.currency === currency &&
      editingBudget.category_id === categoryId &&
      planRows.some(
        (b) =>
          b.id === editingBudget.id &&
          b.updated_at === editingBudget.updated_at,
      ));
  function resetCategory() {
    setEditingBudget(null);
    setCategoryAmount('');
    setCategoryId('');
  }
  function switchPlan(month: string, code: string) {
    if (month === selectedMonth && code === currency) return;
    return guard.discard(() => {
      planReadGeneration.current++;
      setLoadingPlan(true);
      setFailed(false);
      setPlanRows([]);
      setAmount('');
      setAmountBaseline('');
      resetCategory();
      setSelectedMonth(month);
      if (code !== currency) setViewCurrency(code);
    });
  }
  const totalBudget = planRows.find((budget) => !budget.category_id);
  const categoryBudgets = planRows.filter((budget) => budget.category_id);
  const spent = getMonthlyExpenseTotal(transactions, selectedMonth);
  const remaining = totalBudget
    ? getBudgetRemaining(totalBudget.amount_minor, spent)
    : null;
  const usage = totalBudget
    ? getBudgetUsagePercentage(totalBudget.amount_minor, spent)
    : 0;
  const limitState = getBudgetLimitState(
    usage,
    normalizeBudgetThreshold(settings?.budget_alert_threshold),
  );
  const daily = getDailyAllowanceState(
    totalBudget?.amount_minor ?? null,
    spent,
    selectedMonth,
    today,
  );
  const allocated = categoryBudgets.reduce(
    (sum, budget) => sum + budget.amount_minor,
    0,
  );
  const unallocated = totalBudget ? totalBudget.amount_minor - allocated : null;
  const selectableCategories = categories.filter(
    (category) =>
      category.type === 'EXPENSE' &&
      !category.is_archived &&
      (!categoryBudgets.some((budget) => budget.category_id === category.id) ||
        editingBudget?.category_id === category.id),
  );
  const suggestion = categoryId
    ? getThreeMonthCategorySuggestion(
        transactions,
        categoryId,
        selectedMonth,
        today,
      )
    : null;

  const saveMonthly = () =>
    form.submit(async () => {
      if (!db || !ready) return;
      const minor = moneyToMinorUnits(amount);
      if (!minor || minor <= 0)
        return alert('Invalid budget', 'Enter an amount greater than zero.');
      await repo.saveBudget(db, {
        month_key: selectedMonth,
        amount_minor: minor,
        currency,
      });
      await form.saved('Spending Plan updated', () => {
        const value = minorUnitsToMoney(minor);
        setAmount(value);
        setAmountBaseline(value);
      });
    });

  const saveCategory = () =>
    form.submit(async () => {
      if (!ready || !editingValid)
        return alert('Plan changed', 'Reopen the category in this plan.');
      if (!db || !categoryId)
        return alert('Category required', 'Choose an expense category.');
      const minor = moneyToMinorUnits(categoryAmount);
      if (!minor || minor <= 0)
        return alert('Invalid budget', 'Enter an amount greater than zero.');
      if (editingBudget)
        await updateCategoryBudget(db, {
          id: editingBudget.id,
          scope: { month: selectedMonth, currency, categoryId },
          expectedUpdatedAt: editingBudget.updated_at,
          amountMinor: minor,
        });
      else
        await createCategoryBudget(db, {
          month: selectedMonth,
          categoryId,
          amountMinor: minor,
          currency,
        });
      await form.saved(
        editingBudget ? 'Category budget updated' : 'Category budget added',
        () => {
          setCategoryId('');
          setCategoryAmount('');
          setEditingBudget(null);
        },
      );
    });

  const startEdit = (budget: Budget) => {
    setEditingBudget(budget);
    setCategoryId(budget.category_id!);
    setCategoryAmount(String(budget.amount_minor / 100));
  };

  const removeSelectedCategory = () =>
    form.submit(async () => {
      if (!db || !editingBudget || !ready || !editingValid) return;
      const category = categories.find(
        (row) => row.id === editingBudget.category_id,
      );
      if (
        !(await confirm({
          title: 'Remove category budget?',
          message: `This removes ${category?.name ?? 'this category'} from ${displayMonthYear(`${selectedMonth}-01`)}. Transactions and the category stay unchanged.`,
          destructive: true,
          cancelText: 'Cancel',
          confirmText: 'Remove',
        }))
      )
        return;
      await removeCategoryBudget(
        db,
        editingBudget.id,
        editingBudget.updated_at,
        { month: selectedMonth, currency, categoryId },
      );
      await form.saved('Category budget removed', () => {
        setCategoryId('');
        setCategoryAmount('');
        setEditingBudget(null);
      });
    });

  const copyPrevious = () =>
    form.submit(async () => {
      if (!db) return;
      const preview = await previewCopyPreviousMonth(
        db,
        selectedMonth,
        currency,
      );
      if (!preview.items.length)
        return alert(
          'Previous month unavailable',
          `${displayMonthYear(`${preview.sourceMonth}-01`)} has no Spending Plan to copy.`,
        );
      const copied = preview.items
        .filter((item) => item.status === 'copy')
        .map((item) => `${item.label}: ${fmt(item.amountMinor)}`)
        .join('\n');
      if (!preview.copyCount)
        return alert(
          'Nothing to copy',
          `${displayMonthYear(`${preview.targetMonth}-01`)} already has everything available from ${displayMonthYear(`${preview.sourceMonth}-01`)}.`,
        );
      const skipped = [
        preview.conflictCount
          ? `${preview.conflictCount} existing item(s) kept`
          : '',
        preview.archivedCount
          ? `${preview.archivedCount} archived category item(s) skipped`
          : '',
      ]
        .filter(Boolean)
        .join('; ');
      if (
        !(await confirm({
          title: 'Copy previous month?',
          message: `${copied}${skipped ? `\n\n${skipped}.` : ''}\n\nOnly plan amounts are copied. Spending and transactions are never copied.`,
          cancelText: 'Cancel',
          confirmText: 'Copy plan',
        }))
      )
        return;
      await copyPreviousMonthPlan(db, selectedMonth, currency);
      await form.saved('Previous month plan copied', () => {});
    });

  const dailyText =
    daily.kind === 'available'
      ? `Daily budget · ${fmt(daily.allowanceMinor)} for each of the remaining ${daily.daysRemaining} day(s).`
      : daily.kind === 'overspent'
        ? `You are ${fmt(daily.overMinor)} over your Spending Plan. No daily allowance is available.`
        : daily.kind === 'exhausted'
          ? 'The Spending Plan is fully used. No daily allowance is available.'
          : daily.kind === 'historical'
            ? 'Daily allowance is not shown for a completed month.'
            : daily.kind === 'future'
              ? 'Daily allowance will appear when this month begins.'
              : 'Set a total Spending Plan to see a daily allowance.';

  return (
    <FormScreen title="Spending Plan">
      <ListRow
        card
        title="Spending Plan settings"
        icon="settings-outline"
        onPress={() => navigation.navigate('PlanSettings')}
      />
      <CurrencySwitch onChange={(code) => switchPlan(selectedMonth, code)} />
      <CurrencyProvider currency={currency}>
        <View style={styles.planMonthNav}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Previous month"
            accessibilityState={{ disabled: !previousMonth }}
            disabled={!previousMonth}
            style={[
              styles.planMonthButton,
              !previousMonth && styles.planMonthButtonDisabled,
            ]}
            onPress={() => {
              if (previousMonth) return switchPlan(previousMonth, currency);
            }}
          >
            <Ionicons
              name="chevron-back"
              size={20}
              color={previousMonth ? colors.primary : colors.muted}
            />
          </Pressable>
          <View style={styles.planMonthTitle}>
            <Text style={styles.sectionSmall}>
              {displayMonthYear(`${selectedMonth}-01`)}
            </Text>
            <Text style={styles.muted}>
              {selectedMonth === currentMonth
                ? 'Current month'
                : selectedMonth > currentMonth
                  ? 'Future plan'
                  : 'Past plan'}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next month"
            accessibilityState={{ disabled: !followingMonth }}
            disabled={!followingMonth}
            style={[
              styles.planMonthButton,
              !followingMonth && styles.planMonthButtonDisabled,
            ]}
            onPress={() => {
              if (followingMonth) return switchPlan(followingMonth, currency);
            }}
          >
            <Ionicons
              name="chevron-forward"
              size={20}
              color={followingMonth ? colors.primary : colors.muted}
            />
          </Pressable>
        </View>
        {selectedMonth !== currentMonth ? (
          <SecondaryButton
            title="Return to current month"
            onPress={() => switchPlan(currentMonth, currency)}
          />
        ) : null}
        <Card>
          <Text style={styles.sectionSmall}>
            {displayMonthYear(`${selectedMonth}-01`)} Spending Plan
          </Text>
          {failed ? (
            <SecondaryButton
              title="Retry loading this plan"
              onPress={() => retryRead((n) => n + 1)}
            />
          ) : loadingPlan ? (
            <Text style={styles.muted}>Loading this plan...</Text>
          ) : totalBudget ? (
            <>
              <Text style={{ color: colors.text }}>
                {fmt(spent)} spent ·{' '}
                {percentLabel(spent, totalBudget.amount_minor)} used
              </Text>
              <ProgressBar
                value={barPercent(spent, totalBudget.amount_minor)}
                over={remaining! < 0}
              />
              <Text style={remaining! < 0 ? styles.warn : styles.muted}>
                {remaining! < 0
                  ? `${fmt(Math.abs(remaining!))} over`
                  : `${fmt(remaining!)} remaining`}
              </Text>
              <Text style={styles.muted}>{dailyText}</Text>
              {remaining! < 0 ? (
                <Text style={styles.warn}>
                  You have spent more than this plan.
                </Text>
              ) : limitState === 'reached' ? (
                <Text style={styles.warn}>
                  You have reached your Spending Plan.
                </Text>
              ) : limitState === 'warning' ? (
                <Text style={styles.warn}>
                  You are nearing your Spending Plan.
                </Text>
              ) : null}
            </>
          ) : (
            <EmptyState
              title="No Spending Plan"
              subtitle={
                fmt(spent) +
                ' spent. Set a total below or copy the previous month. You can still add category allocations.'
              }
            />
          )}
        </Card>
        <SecondaryButton
          title="Compare months"
          onPress={() =>
            navigation.navigate('Report', { month: selectedMonth })
          }
        />
        {ready && (
          <>
            <TextField
              label={
                totalBudget
                  ? 'Edit Total Spending Plan'
                  : 'Set Total Spending Plan'
              }
              value={amount}
              onChangeText={setAmount}
              keyboardType="decimal-pad"
            />
            <SaveIssues
              issues={
                [
                  !loadingPlan &&
                    !validMoneyInput(amount) &&
                    'Enter a monthly limit above zero.',
                ].filter(Boolean) as string[]
              }
            />
            <PrimaryButton
              title="Save Spending Plan"
              onPress={saveMonthly}
              saving={form.saving}
              disabled={
                loadingPlan ||
                !validMoneyInput(amount) ||
                (totalBudget?.ownership === 'USER' &&
                  moneyToMinorUnits(amount) === totalBudget.amount_minor)
              }
            />
            <SecondaryButton
              title="Copy previous month"
              onPress={copyPrevious}
              disabled={form.saving}
            />

            <SectionHeader title="Category Budgets" />
            {!categoryBudgets.length ? (
              <EmptyState
                title="No category allocations"
                subtitle="Category limits are optional. They divide your plan without changing your spending or balance."
              />
            ) : null}
            {categoryBudgets.map((budget) => {
              const category = categories.find(
                (row) => row.id === budget.category_id,
              );
              const categorySpent = getCategoryExpenseTotal(
                transactions,
                selectedMonth,
                budget.category_id!,
              );
              const categoryRemaining = budget.amount_minor - categorySpent;
              return (
                <ListRow
                  key={budget.id}
                  card
                  icon={categoryIcon(category)}
                  iconTone={categoryRemaining < 0 ? 'negative' : 'neutral'}
                  title={category?.name ?? 'Category'}
                  subtitle={`Allocated ${fmt(budget.amount_minor)} | Spent ${fmt(categorySpent)} | ${categoryRemaining >= 0 ? `Remaining ${fmt(categoryRemaining)}` : `Over ${fmt(Math.abs(categoryRemaining))}`}${category?.is_archived ? ' | Archived category' : ''}`}
                  right={
                    <Text
                      style={categoryRemaining < 0 ? styles.warn : styles.muted}
                    >
                      {percentLabel(categorySpent, budget.amount_minor)}
                    </Text>
                  }
                  onPress={() => {
                    if (editingBudget?.id === budget.id) return;
                    if (
                      categoryAmount &&
                      (!editingBudget ||
                        moneyToMinorUnits(categoryAmount) !==
                          editingBudget.amount_minor)
                    )
                      return guard.discard(() => startEdit(budget));
                    startEdit(budget);
                  }}
                />
              );
            })}
            {totalBudget &&
            categoryBudgets.length > 0 &&
            unallocated !== null ? (
              <Card>
                <Text style={unallocated < 0 ? styles.warn : styles.body}>
                  {unallocated < 0
                    ? `Category budgets are ${fmt(Math.abs(unallocated))} over-allocated.`
                    : `${fmt(unallocated)} of your plan has no category limit.`}
                </Text>
              </Card>
            ) : null}
            <Picker
              label={editingBudget ? 'Category (editing)' : 'Category'}
              value={categoryId}
              setValue={(value) => {
                if (!editingBudget) setCategoryId(value);
              }}
              rows={(editingBudget
                ? [
                    categories.find(
                      (row) => row.id === editingBudget.category_id,
                    )!,
                  ].filter(Boolean)
                : selectableCategories
              ).map((category) => [
                category.id,
                `${category.name}${category.is_archived ? ' (archived)' : ''}`,
                categoryIcon(category),
              ])}
            />
            <TextField
              label={
                editingBudget
                  ? 'Edit Category Budget Amount'
                  : 'Category Budget Amount'
              }
              value={categoryAmount}
              onChangeText={setCategoryAmount}
              keyboardType="decimal-pad"
            />
            {categoryId && suggestion ? (
              <Card>
                <Text style={styles.body}>Suggestion from recent spending</Text>
                {suggestion.hasHistory ? (
                  <>
                    <Text style={styles.muted}>
                      Your average personal spending across the previous 3
                      complete months was {fmt(suggestion.averageMinor)}.
                    </Text>
                    <SecondaryButton
                      title={`Use ${fmt(suggestion.averageMinor)}`}
                      onPress={() =>
                        setCategoryAmount(String(suggestion.averageMinor / 100))
                      }
                    />
                  </>
                ) : (
                  <Text style={styles.muted}>
                    No personal spending history is available for this category
                    in the previous 3 complete months.
                  </Text>
                )}
              </Card>
            ) : null}
            <SaveIssues
              issues={
                [
                  editingValid &&
                    editingBudget?.ownership === 'USER' &&
                    moneyToMinorUnits(categoryAmount) ===
                      editingBudget.amount_minor &&
                    'Change the amount to update this limit.',
                  !editingValid &&
                    'This category changed. Cancel editing and reopen it.',
                  !categoryId && 'Choose a category.',
                  !validMoneyInput(categoryAmount) &&
                    'Enter a category limit above zero.',
                ].filter(Boolean) as string[]
              }
            />
            <PrimaryButton
              title={
                editingBudget ? 'Update Category Budget' : 'Add Category Budget'
              }
              onPress={saveCategory}
              saving={form.saving}
              disabled={
                !categoryId ||
                !editingValid ||
                !validMoneyInput(categoryAmount) ||
                (editingBudget?.ownership === 'USER' &&
                  moneyToMinorUnits(categoryAmount) ===
                    editingBudget.amount_minor)
              }
            />
            {editingBudget ? (
              <>
                <SecondaryButton
                  title="Cancel editing"
                  onPress={() => {
                    setEditingBudget(null);
                    setCategoryId('');
                    setCategoryAmount('');
                  }}
                />
                <SecondaryButton
                  title="Remove Category Budget"
                  onPress={removeSelectedCategory}
                  disabled={form.saving || !editingValid}
                />
              </>
            ) : null}
          </>
        )}
      </CurrencyProvider>
    </FormScreen>
  );
}
