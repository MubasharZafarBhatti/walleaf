import { barPercent, percentLabel } from '../utils/progress';
import { reserveForGoals } from '../services/finance/Forecast';
import { MotionView, Reveal } from '../components/Motion';
import {
  SaveIssues,
  BackHeader,
  FormScreen,
  Picker,
} from '../components/forms';
import { AdaptiveText as Text } from '../components/AdaptiveText';
import { colors } from '../theme';
import { Ionicons } from '@expo/vector-icons';
import { KeyboardSafeScrollView } from '../components/KeyboardSafeScrollView';
import { validMoneyInput } from '../utils/formValidation';
import { FlatList, KeyboardAvoidingView, Platform, View } from 'react-native';
import { useEffect, useState } from 'react';
import {
  Card,
  EmptyState,
  ListRow,
  MoneyText,
  PrimaryButton,
  ProgressBar,
  Screen,
  SecondaryButton,
  SectionHeader,
  TextField,
} from '../components/common';
import { useAppDialog } from '../components/dialogs/AppDialogProvider';
import { useAppData } from '../hooks/useAppData';
import { useCurrencyInfo } from '../hooks/useCurrencyInfo';
import {
  CurrencyProvider,
  useAccountLabel,
  useMoneyLabel,
} from '../components/CurrencyView';
import { useSubmitGuard } from '../hooks/useSubmitGuard';
import { useDirtyForm } from '../hooks/useDirtyForm';
import { PressableScale } from '../components/PressableScale';
import { LabelWithInfo } from '../components/InfoTip';
import {
  displayDate,
  dateKeyToInputDate,
  displayFullDate,
  inputDateToDateKey,
} from '../utils/date';
import { moneyToMinorUnits } from '../utils/money';
import { currencyRows } from '../utils/currency';
import {
  calculateGoalProgress,
  calculateGoalRemaining,
  estimatedCompletion,
  calculateSuggestedMonthlySaving,
  getGoalOverBalance,
  getGoalStatus,
  goalStatusLabel,
} from '../services/goals/GoalService';
import { useThemedAlert, useMoneyFormat, styles } from './screenShared';

export function GoalsScreen({ navigation }: any) {
  const { db, repo, goals, allGoals, accounts, refresh } = useAppData();
  const { currencies, mainCurrency } = useCurrencyInfo();
  const alert = useThemedAlert();
  const dialog = useAppDialog();
  const fmt = useMoneyFormat();
  const accountLabel = useAccountLabel();
  const moneyLabel = useMoneyLabel();
  // A goal is in one currency: its linked account's, or the one chosen for it.
  const [chosenCurrency, setGoalCurrency] = useState(mainCurrency);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [saved, setSaved] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [account, setAccount] = useState<string | undefined>(undefined);
  const [note, setNote] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const archivedGoals = allGoals.filter((goal) => goal.is_archived);
  const viewingArchived = showArchived && archivedGoals.length > 0;
  useEffect(() => {
    if (!archivedGoals.length) setShowArchived(false);
  }, [archivedGoals.length]);
  const form = useSubmitGuard(refresh);
  const dirty = useDirtyForm(
    adding &&
      !!(
        name.trim() ||
        target.trim() ||
        saved.trim() ||
        note.trim() ||
        account ||
        targetDate
      ),
    form.isSaving,
  );
  function resetGoal() {
    setName('');
    setTarget('');
    setSaved('');
    setTargetDate('');
    setNote('');
    setAccount(undefined);
    setAdding(false);
  }
  const goalCurrency =
    (account ? accounts.find((a) => a.id === account)?.currency : undefined) ??
    chosenCurrency;
  const save = () =>
    form.submit(async () => {
      if (!db || !name.trim())
        return alert('Name required', 'Enter a goal name.');
      const targetMinor = moneyToMinorUnits(target);
      const savedMinor = saved ? moneyToMinorUnits(saved) : 0;
      const dateKey = targetDate ? inputDateToDateKey(targetDate) : null;
      if (!targetMinor || targetMinor <= 0)
        return alert(
          'Invalid target',
          'Enter a target amount greater than zero.',
        );
      if (Number.isNaN(savedMinor) || savedMinor < 0)
        return alert('Invalid saved amount', 'Enter a valid saved amount.');
      if (targetDate && !dateKey)
        return alert('Invalid date', 'Use DD-MM-YYYY, for example 09-09-2026.');
      if (account) {
        const [freshAccounts, freshTransactions, freshEntries] =
          await Promise.all([
            repo.listAccounts(db),
            repo.listTransactions(db),
            repo.listPersonEntries(db),
          ]);
        const combined =
          (savedMinor ?? 0) + reserveForGoals(allGoals, new Set([account]));
        const overBalance = getGoalOverBalance(
          combined,
          account,
          freshAccounts,
          freshTransactions,
          freshEntries,
        );
        if (
          overBalance &&
          !(await dialog.confirm({
            title: 'Savings exceed account balance',
            message: `Linked savings total ${fmt(combined, goalCurrency)}, but the linked account currently has ${fmt(overBalance.balanceMinor, goalCurrency)}. The goal is tracking only and will not move money.`,
            cancelText: 'Go Back',
            confirmText: 'Save Anyway',
          }))
        )
          return;
      }
      await repo.saveGoal(db, {
        name,
        target_amount_minor: targetMinor,
        initial_saved_minor: savedMinor,
        target_date: dateKey,
        linked_account_id: account ?? null,
        note,
        currency: goalCurrency,
      });
      await form.saved('Goal saved', () => {
        resetGoal();
        setGoalCurrency(mainCurrency);
      });
    });
  return (
    <Screen>
      <BackHeader title="Goals" />
      {adding ? (
        <KeyboardAvoidingView
          enabled={Platform.OS === 'ios'}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ flex: 3, maxHeight: '80%' }}
        >
          <KeyboardSafeScrollView>
            <MotionView enter effect="rise">
              <Card>
                <TextField
                  label="Name"
                  placeholder="Laptop"
                  value={name}
                  onChangeText={setName}
                />
                <TextField
                  label={moneyLabel('Target Amount', goalCurrency)}
                  placeholder="150000"
                  value={target}
                  onChangeText={setTarget}
                  keyboardType="decimal-pad"
                />
                <TextField
                  label={moneyLabel('Current Saved Amount', goalCurrency)}
                  placeholder="0"
                  value={saved}
                  onChangeText={setSaved}
                  keyboardType="decimal-pad"
                />
                <TextField
                  label="Target Date"
                  placeholder="DD-MM-YYYY"
                  value={targetDate}
                  onChangeText={setTargetDate}
                  optionalDate="No target date"
                  allowFuture
                  allowPast={false}
                />
                <Picker
                  label="Linked Account"
                  value={account}
                  setValue={setAccount}
                  rows={[
                    ['', 'None'],
                    ...accounts.map((a) => [a.id, accountLabel(a)]),
                  ]}
                />
                {!account && currencies.length > 1 ? (
                  <Picker
                    label="Goal currency"
                    info="The currency this goal is saved in. A linked account decides it instead."
                    value={goalCurrency}
                    setValue={setGoalCurrency}
                    rows={currencyRows.filter(([code]) =>
                      currencies.includes(code),
                    )}
                  />
                ) : null}
                <TextField
                  label="Note"
                  placeholder="Optional"
                  value={note}
                  onChangeText={setNote}
                />
                <SaveIssues
                  issues={
                    [
                      !name.trim() && 'Name your goal.',
                      !validMoneyInput(target) && 'Enter a positive target.',
                      !validMoneyInput(saved, {
                        optional: true,
                        allowZero: true,
                      }) && 'Check the amount saved.',
                      targetDate &&
                        !inputDateToDateKey(targetDate) &&
                        'Enter a valid date.',
                    ].filter(Boolean) as string[]
                  }
                />
                <PrimaryButton
                  title="Save Goal"
                  onPress={save}
                  saving={form.saving}
                  disabled={
                    !name.trim() ||
                    !validMoneyInput(target) ||
                    !validMoneyInput(saved, {
                      optional: true,
                      allowZero: true,
                    }) ||
                    !!(targetDate && !inputDateToDateKey(targetDate))
                  }
                />
              </Card>
            </MotionView>
          </KeyboardSafeScrollView>
        </KeyboardAvoidingView>
      ) : null}
      {archivedGoals.length > 0 ? (
        <SecondaryButton
          title={
            viewingArchived ? 'Hide Archived Goals' : 'Show Archived Goals'
          }
          onPress={() => setShowArchived((value) => !value)}
        />
      ) : null}
      {/* While adding, the form gets most of the room; the goals list keeps the rest. */}
      <FlatList
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.fabListPadding}
        data={viewingArchived ? archivedGoals : goals}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={
          <EmptyState
            title="No goals yet."
            subtitle="Create a goal for something you're saving toward."
          />
        }
        renderItem={({ item }) => {
          const savedMinor = item.saved_minor ?? item.initial_saved_minor;
          const progress = calculateGoalProgress(
            item.target_amount_minor,
            savedMinor,
          );
          return (
            <ListRow
              card
              icon="flag-outline"
              iconTone={progress >= 100 ? 'positive' : 'neutral'}
              title={item.name}
              subtitle={`${goalStatusLabel(getGoalStatus(item, savedMinor))} · ${fmt(savedMinor, item.currency)} / ${fmt(item.target_amount_minor, item.currency)}`}
              onPress={() =>
                navigation.navigate('GoalDetail', { goalId: item.id })
              }
              right={
                <View style={styles.goalProgress}>
                  <Text style={styles.goalPercent}>
                    {percentLabel(savedMinor, item.target_amount_minor)}
                  </Text>
                  <ProgressBar
                    value={barPercent(savedMinor, item.target_amount_minor)}
                  />
                </View>
              }
            />
          );
        }}
      />
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel="Add goal"
        onPress={() => (adding ? dirty.discard(resetGoal) : setAdding(true))}
        android_ripple={{ color: colors.secondary }}
        scaleTo={0.92}
        containerStyle={styles.fab}
        style={styles.fabInner}
      >
        <Ionicons
          name={adding ? 'close' : 'add'}
          size={28}
          color={colors.surface}
        />
      </PressableScale>
    </Screen>
  );
}

export function GoalDetailScreen({ route, navigation }: any) {
  const { db, repo, allGoals, goalEntries, accounts, refresh } = useAppData();
  const accountLabel = useAccountLabel();
  const alert = useThemedAlert();
  const dialog = useAppDialog();
  const fmtMoney = useMoneyFormat();
  const goal = allGoals.find((item) => item.id === route.params.goalId);
  // Everything here is in the goal's own currency.
  const fmt = (amountMinor: number) => fmtMoney(amountMinor, goal?.currency);
  const [amount, setAmount] = useState('');
  const [dateBaseline, setDateBaseline] = useState(() => dateKeyToInputDate());
  const [date, setDate] = useState(dateBaseline);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [account, setAccount] = useState<string | undefined>();
  const [note, setNote] = useState('');
  const form = useSubmitGuard(refresh);
  useDirtyForm(
    editing
      ? !!goal &&
          (name.trim() !== goal.name ||
            moneyToMinorUnits(target) !== goal.target_amount_minor ||
            targetDate !==
              (goal.target_date ? dateKeyToInputDate(goal.target_date) : '') ||
            account !== (goal.linked_account_id ?? undefined) ||
            note.trim() !== (goal.note ?? ''))
      : !!amount.trim() || date !== dateBaseline,
    form.isSaving,
  );
  if (!goal)
    return (
      <Screen>
        <BackHeader title="Goal" />
        <EmptyState title="Goal not found." />
      </Screen>
    );
  const savedMinor = goal.saved_minor ?? goal.initial_saved_minor;
  const remaining = calculateGoalRemaining(
    goal.target_amount_minor,
    savedMinor,
  );
  const progress = barPercent(savedMinor, goal.target_amount_minor);
  const status = getGoalStatus(goal, savedMinor);
  const history = goalEntries.filter((entry) => entry.goal_id === goal.id);
  const projected = estimatedCompletion(remaining, history);
  function openEdit() {
    setName(goal!.name);
    setTarget((goal!.target_amount_minor / 100).toFixed(2));
    setTargetDate(
      goal!.target_date ? dateKeyToInputDate(goal!.target_date) : '',
    );
    setAccount(goal!.linked_account_id ?? undefined);
    setNote(goal!.note ?? '');
    setEditing(true);
  }
  const addEntry = (type: 'ADD' | 'WITHDRAW') =>
    form.submit(async () => {
      if (!db || !goal) return;
      const minor = moneyToMinorUnits(amount);
      const dateKey = inputDateToDateKey(date);
      if (!minor || minor <= 0)
        return alert('Invalid amount', 'Enter an amount greater than zero.');
      if (!dateKey)
        return alert('Invalid date', 'Use DD-MM-YYYY, for example 09-09-2026.');
      if (type === 'ADD' && goal.linked_account_id) {
        const combined =
          reserveForGoals(
            allGoals,
            new Set([goal.linked_account_id]),
            goal.id,
          ) +
          savedMinor +
          minor;
        const warning = getGoalOverBalance(
          combined,
          goal.linked_account_id,
          accounts,
          await repo.listTransactions(db),
          await repo.listPersonEntries(db),
        );
        if (
          warning &&
          !(await dialog.confirm({
            title: 'Savings exceed account balance',
            message:
              'Linked savings would total ' +
              fmt(combined) +
              ' against ' +
              fmt(warning.balanceMinor) +
              ' in this account. No money will move.',
            confirmText: 'Save anyway',
            cancelText: 'Go back',
          }))
        )
          return;
      }
      try {
        await repo.saveGoalEntry(db, {
          goal_id: goal.id,
          type,
          amount_minor: minor,
          occurred_on: dateKey,
        });
        await form.saved(
          type === 'WITHDRAW'
            ? 'Money released from goal tracking'
            : 'Goal savings updated',
          () => {
            const today = dateKeyToInputDate();
            setAmount('');
            setDate(today);
            setDateBaseline(today);
          },
        );
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Please try again.';
        if (type === 'WITHDRAW' && message.includes('currently tracked'))
          return alert(
            'Not enough saved in this goal',
            `This goal currently tracks ${fmt(savedMinor)}. Choose that amount or less.`,
          );
        throw error;
      }
    });
  const saveEdit = () =>
    form.submit(async () => {
      if (!db) return;
      const targetMinor = moneyToMinorUnits(target);
      const dateKey = targetDate ? inputDateToDateKey(targetDate) : null;
      if (!name.trim()) return alert('Name required', 'Enter a goal name.');
      if (!targetMinor || targetMinor <= 0)
        return alert(
          'Invalid target',
          'Enter a target amount greater than zero.',
        );
      if (targetMinor < savedMinor)
        return alert(
          'Target is too low',
          `This goal already tracks ${fmt(savedMinor)}. Increase the target or withdraw money first.`,
        );
      if (targetDate && !dateKey)
        return alert('Invalid date', 'Use DD-MM-YYYY, for example 09-09-2026.');
      if (account) {
        const [freshAccounts, freshTransactions, freshEntries] =
          await Promise.all([
            repo.listAccounts(db),
            repo.listTransactions(db),
            repo.listPersonEntries(db),
          ]);
        const combined =
          savedMinor + reserveForGoals(allGoals, new Set([account]), goal.id);
        const overBalance = getGoalOverBalance(
          combined,
          account,
          freshAccounts,
          freshTransactions,
          freshEntries,
        );
        if (
          overBalance &&
          !(await dialog.confirm({
            title: 'Savings exceed account balance',
            message: `Linked savings total ${fmt(combined)}, but the linked account currently has ${fmt(overBalance.balanceMinor)}. The goal is tracking only and will not move money.`,
            cancelText: 'Go Back',
            confirmText: 'Save Anyway',
          }))
        )
          return;
      }
      await repo.updateGoal(db, goal.id, goal.updated_at, {
        name,
        target_amount_minor: targetMinor,
        target_date: dateKey,
        linked_account_id: account ?? null,
        note,
      });
      await form.saved('Goal updated', () => setEditing(false));
    });
  const archive = () =>
    form.submit(async () => {
      if (!db) return;
      if (
        !(await dialog.confirm({
          title: 'Archive goal?',
          message:
            'Its saved amount and history will stay readable, but new allocations and withdrawals will stop.',
          confirmText: 'Archive',
          cancelText: 'Cancel',
          destructive: true,
        }))
      )
        return;
      await repo.archiveGoal(db, goal.id, goal.updated_at);
      await form.saved('Goal archived', () => navigation.goBack(), true);
    });
  const deleteGoal = () =>
    form.submit(async () => {
      if (!db) return;
      if (
        !(await dialog.confirm({
          title: 'Delete empty goal?',
          message: 'Only a goal with no saved money or history can be deleted.',
          confirmText: 'Delete',
          cancelText: 'Cancel',
          destructive: true,
        }))
      )
        return;
      await repo.deleteEmptyGoal(db, goal.id, goal.updated_at);
      await form.saved('Goal deleted', () => navigation.goBack(), true);
    });
  const restore = () =>
    form.submit(async () => {
      if (!db) return;
      await repo.restoreGoal(db, goal.id, goal.updated_at);
      await form.saved('Goal restored', () => setEditing(false));
    });
  return (
    <FormScreen title={goal.name}>
      <CurrencyProvider currency={goal.currency}>
        <Card>
          <LabelWithInfo
            label="Saved"
            info="Goal savings are tracked here. Adding or withdrawing money does not move money from your account, create income or expense, or affect your Spending Plan."
            textStyle={styles.muted}
          />
          <MoneyText amount={savedMinor} style={{ fontSize: 28 }} />
          <Text style={styles.muted}>of {fmt(goal.target_amount_minor)}</Text>
          <ProgressBar value={progress} />
          <Text style={{ color: colors.text }}>
            Remaining: {fmt(remaining)}
          </Text>
          <Text style={{ color: colors.text }}>
            Status: {goalStatusLabel(status)}
          </Text>
          <Text style={styles.muted}>
            Target:{' '}
            {goal.target_date
              ? displayFullDate(goal.target_date)
              : 'No target date'}
          </Text>
          <Text style={styles.muted}>
            Suggested monthly saving:{' '}
            {fmt(calculateSuggestedMonthlySaving(remaining, goal.target_date))}
          </Text>
          {projected && !goal.is_archived ? (
            <Text style={styles.muted}>
              At your last 90 days’ pace ·{' '}
              {projected.toLocaleDateString(undefined, {
                month: 'short',
                year: 'numeric',
              })}
            </Text>
          ) : null}
          {goal.linked_account_id ? (
            <Text style={styles.muted}>
              Reference account:{' '}
              {(goal.linked_account_name ??
              accounts.find((item) => item.id === goal.linked_account_id)?.name)
                ? accountLabel({
                    name: (goal.linked_account_name ??
                      accounts.find(
                        (item) => item.id === goal.linked_account_id,
                      )?.name)!,
                    currency: goal.currency,
                  })
                : 'Unavailable account'}{' '}
              (reference only)
            </Text>
          ) : null}
        </Card>
        {goal.is_archived ? (
          <Card>
            <Text style={styles.muted}>
              This goal is archived. Its history remains here for reference.
            </Text>
            <PrimaryButton
              title="Restore Goal"
              onPress={restore}
              saving={form.saving}
            />
          </Card>
        ) : (
          <>
            <Reveal open={editing}>
              <Card>
                <TextField
                  label="Name"
                  placeholder="Laptop"
                  value={name}
                  onChangeText={setName}
                />
                <TextField
                  label="Target Amount"
                  placeholder="150000"
                  value={target}
                  onChangeText={setTarget}
                  keyboardType="decimal-pad"
                />
                <TextField
                  label="Target Date"
                  placeholder="DD-MM-YYYY"
                  value={targetDate}
                  onChangeText={setTargetDate}
                  optionalDate="No target date"
                  allowFuture
                  allowPast={false}
                />
                <Picker
                  label="Reference Account"
                  value={account}
                  setValue={setAccount}
                  rows={[
                    ['', 'None'],
                    ...accounts
                      .filter(
                        (item) =>
                          item.currency === goal.currency ||
                          item.id === goal.linked_account_id,
                      )
                      .map((item) => [item.id, accountLabel(item)]),
                  ]}
                />
                <TextField
                  label="Note"
                  placeholder="Optional"
                  value={note}
                  onChangeText={setNote}
                />
                <SaveIssues
                  issues={
                    [
                      !name.trim() && 'Name your goal.',
                      !validMoneyInput(target)
                        ? 'Enter a positive target.'
                        : moneyToMinorUnits(target) < savedMinor &&
                          'The target must cover your savings.',
                      targetDate &&
                        !inputDateToDateKey(targetDate) &&
                        'Enter a valid date.',
                    ].filter(Boolean) as string[]
                  }
                />
                <PrimaryButton
                  title="Save Changes"
                  onPress={saveEdit}
                  saving={form.saving}
                  disabled={
                    !name.trim() ||
                    !validMoneyInput(target) ||
                    moneyToMinorUnits(target) < savedMinor ||
                    !!(targetDate && !inputDateToDateKey(targetDate)) ||
                    (name.trim() === goal.name &&
                      moneyToMinorUnits(target) === goal.target_amount_minor &&
                      (targetDate ? inputDateToDateKey(targetDate) : null) ===
                        (goal.target_date ?? null) &&
                      (account || null) === (goal.linked_account_id ?? null) &&
                      note.trim() === (goal.note ?? ''))
                  }
                />
                <SecondaryButton
                  title="Cancel"
                  disabled={form.saving}
                  onPress={() => setEditing(false)}
                />
              </Card>
            </Reveal>
            {!editing && (
              <>
                <TextField
                  label="Amount"
                  placeholder="0"
                  value={amount}
                  onChangeText={setAmount}
                  keyboardType="decimal-pad"
                />
                <TextField
                  label="Date"
                  placeholder="DD-MM-YYYY"
                  value={date}
                  onChangeText={setDate}
                />
                <SaveIssues
                  issues={
                    [
                      !validMoneyInput(amount) && 'Enter a positive amount.',
                      !inputDateToDateKey(date) && 'Select a valid date.',
                      moneyToMinorUnits(amount) > savedMinor &&
                        'You can withdraw up to ' + fmt(savedMinor) + '.',
                    ].filter(Boolean) as string[]
                  }
                />
                <View style={styles.quick}>
                  <SecondaryButton
                    title="Add Money"
                    disabled={
                      form.saving ||
                      !validMoneyInput(amount) ||
                      !inputDateToDateKey(date)
                    }
                    onPress={() => addEntry('ADD')}
                  />
                  <SecondaryButton
                    title="Withdraw Money"
                    disabled={
                      form.saving ||
                      !validMoneyInput(amount) ||
                      moneyToMinorUnits(amount) > savedMinor ||
                      !inputDateToDateKey(date)
                    }
                    onPress={() => addEntry('WITHDRAW')}
                  />
                </View>
                <SecondaryButton
                  expanded={editing} title="Edit Goal"
                  disabled={form.saving}
                  onPress={openEdit}
                />
                <SecondaryButton
                  title="Archive Goal"
                  disabled={form.saving}
                  onPress={archive}
                />
                {history.length === 0 && goal.initial_saved_minor === 0 ? (
                  <SecondaryButton
                    title="Delete Empty Goal"
                    disabled={form.saving}
                    onPress={deleteGoal}
                  />
                ) : null}
              </>
            )}
          </>
        )}
        <SectionHeader title="History" />
        {history.map((entry) => (
          <ListRow
            key={entry.id}
            card
            icon={
              entry.type === 'WITHDRAW'
                ? 'remove-circle-outline'
                : entry.type === 'ADJUSTMENT'
                  ? 'options-outline'
                  : 'add-circle-outline'
            }
            iconTone={
              entry.type === 'WITHDRAW'
                ? 'negative'
                : entry.type === 'ADJUSTMENT'
                  ? 'neutral'
                  : 'positive'
            }
            title={entry.type === 'WITHDRAW' ? 'Withdrawn' : 'Added'}
            subtitle={`${displayDate(entry.occurred_on)}${entry.note ? ` · ${entry.note}` : ''}`}
            right={
              <MoneyText
                amount={
                  entry.type === 'WITHDRAW'
                    ? -entry.amount_minor
                    : entry.amount_minor
                }
                type={entry.type === 'WITHDRAW' ? 'negative' : 'positive'}
              />
            }
          />
        ))}
      </CurrencyProvider>
    </FormScreen>
  );
}
