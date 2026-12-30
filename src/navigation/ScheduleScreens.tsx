import { AdaptiveText as Text } from '../components/AdaptiveText';
import { colors } from '../theme';
import { Ionicons } from '@expo/vector-icons';
import { validMoneyInput } from '../utils/formValidation';
import { categoryIcon, categoryRows } from '../utils/icons';
import { FlatList, View } from 'react-native';
import { useState } from 'react';
import {
  EmptyState,
  ListRow,
  MoneyText,
  PrimaryButton,
  Screen,
  TextField,
} from '../components/common';
import { useAppDialog } from '../components/dialogs/AppDialogProvider';
import {
  BackHeader,
  FormScreen,
  Picker,
  SaveIssues,
} from '../components/forms';
import { useAppData } from '../hooks/useAppData';
import { useCurrencyInfo } from '../hooks/useCurrencyInfo';
import { useAccountLabel, useMoneyLabel } from '../components/CurrencyView';
import { useSubmitGuard } from '../hooks/useSubmitGuard';
import { useReminderSelectionWarning } from '../hooks/useReminderSelectionWarning';
import { useDirtyForm } from '../hooks/useDirtyForm';
import { useConfirmOutflow } from '../hooks/useConfirmOutflow';
import { PressableScale } from '../components/PressableScale';
import {
  displayDate,
  dateKeyToInputDate,
  inputDateToDateKey,
  todayLocal,
} from '../utils/date';
import { moneyToMinorUnits } from '../utils/money';
import {
  formatRecurrenceLabel,
  parseRecurrenceInterval,
  plannedRecurrenceRows,
  recurrenceIntervalForSave,
  subscriptionFrequencyRows,
  validateRecurrenceInterval,
} from '../utils/recurrence';
import { defaultAccountId } from '../services/accounts/AccountService';
import {
  calculateNextRenewal,
  getSubscriptionDueStatus,
} from '../services/subscriptions/SubscriptionService';
import { getPlannedDueStatus } from '../services/planned/PlannedPaymentService';
import type { FrequencyType, PlannedRecurrenceType } from '../types/models';
import {
  useThemedAlert,
  useMoneyFormat,
  useStackFabStyle,
  styles,
} from './screenShared';

export function SubscriptionsScreen({ navigation }: any) {
  const {
    subscriptions,
    categories,
    currentDateKey = todayLocal(),
  } = useAppData();
  const { accountCurrency } = useCurrencyInfo();
  const fmt = useMoneyFormat();
  const fabStyle = useStackFabStyle();
  return (
    <Screen>
      <BackHeader title="Subscriptions" />
      <FlatList
        data={subscriptions}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 88 }}
        ListEmptyComponent={
          <EmptyState
            title="No subscriptions yet."
            subtitle="Tap + to track a recurring service."
          />
        }
        renderItem={({ item }) => (
          <ListRow
            card
            icon={categoryIcon(
              categories.find((c) => c.id === item.category_id),
            )}
            iconTone="negative"
            title={item.name}
            subtitle={`${fmt(item.amount_minor, accountCurrency.get(item.account_id))} · ${formatRecurrenceLabel(item.frequency_type, item.frequency_interval)} · Next: ${displayDate(item.next_renewal_date)} · ${getSubscriptionDueStatus(item, currentDateKey).label}`}
            onPress={() =>
              navigation.navigate('SubscriptionDetail', {
                subscriptionId: item.id,
              })
            }
          />
        )}
      />
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel="Add subscription"
        onPress={() => navigation.navigate('AddSubscription')}
        android_ripple={{ color: colors.secondary }}
        scaleTo={0.92}
        containerStyle={fabStyle}
        style={styles.fabInner}
      >
        <Ionicons name="add" size={28} color={colors.surface} />
      </PressableScale>
    </Screen>
  );
}

export function AddSubscriptionScreen({ navigation }: any) {
  const { db, repo, categories, accounts, refresh, settings } = useAppData();
  const alert = useThemedAlert();
  const dialog = useAppDialog();
  const confirmOutflow = useConfirmOutflow();
  const fmtMoney = useMoneyFormat();
  const accountLabel = useAccountLabel();
  const moneyLabel = useMoneyLabel();
  const { accountCurrency } = useCurrencyInfo();
  const expenseCats = categories.filter(
    (c) => c.type === 'EXPENSE' && !c.is_archived,
  );
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [frequency, setFrequency] = useState<FrequencyType>('MONTHLY');
  const [interval, setInterval] = useState('3');
  const [reminderEnabled, setReminderEnabled] = useState('1');
  const [reminderDays, setReminderDays] = useState('3');
  const [initialStart] = useState(() => dateKeyToInputDate());
  const [start, setStart] = useState(initialStart);
  const [cat, setCat] = useState<string>();
  const [account, setAccount] = useState(defaultAccountId(accounts, settings));
  const form = useSubmitGuard(refresh);
  const dirty = useDirtyForm(
    !!(
      name.trim() ||
      amount.trim() ||
      frequency !== 'MONTHLY' ||
      interval !== '3' ||
      reminderEnabled !== '1' ||
      reminderDays !== '3' ||
      !!cat ||
      account !== defaultAccountId(accounts, settings) ||
      start !== initialStart
    ),
    form.isSaving,
  );
  const reminderWarning = useReminderSelectionWarning({
    name,
    kind: 'subscription',
    enabled: reminderEnabled,
    days: reminderDays,
    create: true,
    save: () => save(),
  });
  const fmt = (amountMinor: number) =>
    fmtMoney(amountMinor, accountCurrency.get(account ?? ''));
  const save = () =>
    form.submit(async () => {
      if (!db || !name.trim() || !cat || !account)
        return alert('Missing details', 'Enter subscription details.');
      const minor = moneyToMinorUnits(amount);
      const startKey = inputDateToDateKey(start);
      if (!minor || minor <= 0)
        return alert('Invalid amount', 'Enter an amount greater than zero.');
      if (!startKey)
        return alert('Invalid date', 'Use DD-MM-YYYY, for example 09-09-2026.');
      const customInterval = parseRecurrenceInterval(interval);
      const intervalError = validateRecurrenceInterval(
        frequency,
        customInterval,
      );
      if (intervalError) return alert('Invalid repeat interval', intervalError);
      const saveInterval = recurrenceIntervalForSave(frequency, customInterval);
      if (!(await reminderWarning.beforeSave())) return;
      const today = todayLocal();
      let recordToday = false;
      if (startKey === today) {
        const choice = await new Promise<'today' | 'next' | null>((resolve) =>
          dialog.showDialog({
            title: 'Record today’s payment?',
            message: `This subscription starts today. Record the first ${fmt(minor)} payment now, or start tracking from the next renewal?`,
            onCancel: () => resolve(null),
            actions: [
              {
                text: 'Record Today',
                variant: 'primary',
                onPress: () => resolve('today'),
              },
              { text: 'Start Next Renewal', onPress: () => resolve('next') },
              { text: 'Cancel', onPress: () => resolve(null) },
            ],
          }),
        );
        if (choice === null) return;
        recordToday = choice === 'today';
        if (recordToday && !(await confirmOutflow(account, minor))) return;
      }
      await repo.saveSubscription(
        db,
        {
          name,
          amount_minor: minor,
          category_id: cat,
          account_id: account,
          frequency_type: frequency,
          frequency_interval: saveInterval,
          start_date: startKey,
          next_renewal_date:
            recordToday || startKey > today
              ? startKey
              : calculateNextRenewal(startKey, frequency, saveInterval),
          end_date: null,
          total_cycles: null,
          reminder_enabled: Number(reminderEnabled),
          reminder_days_before: Number(reminderDays),
          cancellation_reminder_enabled: 0,
          cancellation_reminder_date: null,
          note: null,
        },
        { recordToday },
      );
      await form.saved(
        recordToday ? 'Subscription and payment saved' : 'Subscription saved',
        () => dirty.leave(() => navigation.goBack()),
        true,
      );
    });
  return (
    <FormScreen title="Add Subscription">
      <TextField
        label="Name"
        placeholder="Netflix"
        value={name}
        onChangeText={setName}
      />
      <TextField
        label={moneyLabel('Amount', accountCurrency.get(account ?? ''))}
        placeholder="500"
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
      />
      <Picker
        label="Category"
        value={cat}
        setValue={setCat}
        rows={categoryRows(expenseCats)}
      />
      <Picker
        label="Account"
        value={account}
        setValue={setAccount}
        rows={accounts.map((a) => [a.id, accountLabel(a)])}
      />
      <Picker
        label="Frequency"
        value={frequency}
        setValue={(value) => setFrequency(value as FrequencyType)}
        rows={subscriptionFrequencyRows}
      />
      {frequency === 'EVERY_N_MONTHS' || frequency === 'EVERY_N_DAYS' ? (
        <View style={styles.rowBetweenFull}>
          <TextField
            label="Repeat every"
            placeholder="3"
            value={interval}
            onChangeText={setInterval}
            keyboardType="number-pad"
            style={{ flex: 1 }}
          />
          <Text style={styles.muted}>
            {frequency === 'EVERY_N_DAYS' ? 'days' : 'months'}
          </Text>
        </View>
      ) : null}
      <TextField
        label="Start date"
        placeholder="DD-MM-YYYY"
        value={start}
        onChangeText={setStart}
        allowFuture
        info="Starting today lets you record the first payment or begin at the next renewal. A future start is the first billing date. A past start tracks from one renewal after that date; no past payments are added automatically."
      />
      <Picker
        label="Reminder"
        value={reminderEnabled}
        setValue={(value) => {
          setReminderEnabled(value);
          reminderWarning.select(value, reminderDays);
        }}
        rows={[
          ['0', 'Off'],
          ['1', 'On'],
        ]}
      />
      {reminderEnabled === '1' ? (
        <Picker
          label="Remind me"
          value={reminderDays}
          setValue={(value) => {
            setReminderDays(value);
            reminderWarning.select(reminderEnabled, value);
          }}
          rows={[
            ['0', 'On the due date'],
            ['1', '1 day before'],
            ['2', '2 days before'],
            ['3', '3 days before'],
            ['7', '7 days before'],
          ]}
        />
      ) : null}
      <ScheduleSave
        title="Save Subscription"
        busy={reminderWarning.busy}
        saving={form.saving}
        onPress={save}
        name={name}
        amount={amount}
        category={cat}
        account={account}
        date={start}
        intervalError={validateRecurrenceInterval(
          frequency,
          parseRecurrenceInterval(interval),
        )}
      />
      {settings?.notifications_enabled !== 'true' ? (
        <Text style={styles.muted}>
          Turn on Notifications in Settings to schedule saved reminders locally
          on this device.
        </Text>
      ) : null}
    </FormScreen>
  );
}

export function PlannedScreen({ navigation }: any) {
  const {
    plannedPayments,
    categories,
    currentDateKey = todayLocal(),
  } = useAppData();
  const { accountCurrency } = useCurrencyInfo();
  const fabStyle = useStackFabStyle();
  return (
    <Screen>
      <BackHeader title="Planned Payments" />
      <FlatList
        data={plannedPayments}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 88 }}
        ListEmptyComponent={
          <EmptyState
            title="No planned payments yet."
            subtitle="Tap + to plan a bill or expected income. Nothing moves until you record it."
          />
        }
        renderItem={({ item }) => (
          <ListRow
            card
            icon={categoryIcon(
              categories.find((c) => c.id === item.category_id),
            )}
            iconTone={item.type === 'EXPENSE' ? 'negative' : 'positive'}
            title={item.name}
            subtitle={`${displayDate(item.next_due_date)} · ${item.type === 'EXPENSE' ? 'Expense' : 'Income'} · ${formatRecurrenceLabel(item.recurrence_type, item.recurrence_interval)} · ${getPlannedDueStatus(item, currentDateKey).label}`}
            right={
              <MoneyText
                currency={accountCurrency.get(item.account_id)}
                amount={
                  item.type === 'EXPENSE'
                    ? -item.amount_minor
                    : item.amount_minor
                }
                type={item.type === 'EXPENSE' ? 'negative' : 'positive'}
              />
            }
            onPress={() =>
              navigation.navigate('PlannedPaymentDetail', {
                plannedPaymentId: item.id,
              })
            }
          />
        )}
      />
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel="Add planned payment"
        onPress={() => navigation.navigate('AddPlannedPayment')}
        android_ripple={{ color: colors.secondary }}
        scaleTo={0.92}
        containerStyle={fabStyle}
        style={styles.fabInner}
      >
        <Ionicons name="add" size={28} color={colors.surface} />
      </PressableScale>
    </Screen>
  );
}

export function AddPlannedPaymentScreen({ navigation }: any) {
  const { db, repo, categories, accounts, refresh, settings } = useAppData();
  const alert = useThemedAlert();
  const accountLabel = useAccountLabel();
  const moneyLabel = useMoneyLabel();
  const { accountCurrency } = useCurrencyInfo();
  const [name, setName] = useState('');
  const [type, setType] = useState<'EXPENSE' | 'INCOME'>('EXPENSE');
  const [amount, setAmount] = useState('');
  const [initialDate] = useState(() => dateKeyToInputDate());
  const [date, setDate] = useState(initialDate);
  const [recurrence, setRecurrence] = useState<PlannedRecurrenceType>('NONE');
  const [interval, setInterval] = useState('3');
  const [note, setNote] = useState('');
  const [reminderEnabled, setReminderEnabled] = useState('0');
  const [reminderDays, setReminderDays] = useState('3');
  const cats = categories.filter((c) => c.type === type && !c.is_archived);
  const [cat, setCat] = useState<string>();
  const [account, setAccount] = useState(defaultAccountId(accounts, settings));
  const form = useSubmitGuard(refresh);
  const dirty = useDirtyForm(
    !!(
      name.trim() ||
      amount.trim() ||
      type !== 'EXPENSE' ||
      recurrence !== 'NONE' ||
      interval !== '3' ||
      note.trim() ||
      reminderEnabled !== '0' ||
      reminderDays !== '3' ||
      !!cat ||
      account !== defaultAccountId(accounts, settings) ||
      date !== initialDate
    ),
    form.isSaving,
  );
  const reminderWarning = useReminderSelectionWarning({
    name,
    kind: type === 'INCOME' ? 'planned_income' : 'planned_expense',
    enabled: reminderEnabled,
    days: reminderDays,
    create: true,
    save: () => save(),
  });
  const save = () =>
    form.submit(async () => {
      if (!db || !name.trim() || !cat || !account)
        return alert('Missing details', 'Enter planned payment details.');
      const minor = moneyToMinorUnits(amount);
      const dateKey = inputDateToDateKey(date);
      if (!minor || minor <= 0)
        return alert('Invalid amount', 'Enter an amount greater than zero.');
      if (!dateKey)
        return alert('Invalid date', 'Use DD-MM-YYYY, for example 09-09-2026.');
      const customInterval = parseRecurrenceInterval(interval);
      const intervalError = validateRecurrenceInterval(
        recurrence,
        customInterval,
      );
      if (intervalError) return alert('Invalid repeat interval', intervalError);
      if (!(await reminderWarning.beforeSave())) return;
      await repo.savePlannedPayment(db, {
        name,
        type,
        amount_minor: minor,
        category_id: cat,
        account_id: account,
        next_due_date: dateKey,
        recurrence_type: recurrence,
        recurrence_interval: recurrenceIntervalForSave(
          recurrence,
          customInterval,
        ),
        end_date: null,
        occurrence_limit: null,
        reminder_enabled: Number(reminderEnabled),
        reminder_days_before: Number(reminderDays),
        subscription_metadata: null,
        note,
      });
      await form.saved(
        'Planned payment saved',
        () => dirty.leave(() => navigation.goBack()),
        true,
      );
    });
  return (
    <FormScreen title="Add Planned Payment">
      <TextField
        label="Name"
        placeholder="Internet bill"
        value={name}
        onChangeText={setName}
      />
      <Picker
        label="Type"
        value={type}
        setValue={(value) => {
          const nextType = value as 'EXPENSE' | 'INCOME';
          setType(nextType);
          setCat(undefined);
        }}
        rows={[
          ['EXPENSE', 'Expense'],
          ['INCOME', 'Income'],
        ]}
      />
      <TextField
        label={moneyLabel('Amount', accountCurrency.get(account ?? ''))}
        placeholder="3500"
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
      />
      <Picker
        label="Category"
        value={cat}
        setValue={setCat}
        rows={categoryRows(cats)}
      />
      <Picker
        label="Account"
        value={account}
        setValue={setAccount}
        rows={accounts.map((a) => [a.id, accountLabel(a)])}
      />
      <TextField
        label="Next Date"
        placeholder="DD-MM-YYYY"
        value={date}
        onChangeText={setDate}
        allowFuture
        allowPast={false}
      />
      <Picker
        label="Recurrence"
        value={recurrence}
        setValue={(value) => setRecurrence(value as PlannedRecurrenceType)}
        rows={plannedRecurrenceRows}
      />
      {recurrence === 'EVERY_N_MONTHS' || recurrence === 'EVERY_N_DAYS' ? (
        <View style={styles.rowBetweenFull}>
          <TextField
            label="Repeat every"
            placeholder="3"
            value={interval}
            onChangeText={setInterval}
            keyboardType="number-pad"
            style={{ flex: 1 }}
          />
          <Text style={styles.muted}>
            {recurrence === 'EVERY_N_DAYS' ? 'days' : 'months'}
          </Text>
        </View>
      ) : null}
      <Picker
        label="Reminder"
        value={reminderEnabled}
        setValue={(value) => {
          setReminderEnabled(value);
          reminderWarning.select(value, reminderDays);
        }}
        rows={[
          ['0', 'Off'],
          ['1', 'On'],
        ]}
      />
      {reminderEnabled === '1' ? (
        <Picker
          label="Remind me"
          value={reminderDays}
          setValue={(value) => {
            setReminderDays(value);
            reminderWarning.select(reminderEnabled, value);
          }}
          rows={[
            ['0', 'On the due date'],
            ['1', '1 day before'],
            ['2', '2 days before'],
            ['3', '3 days before'],
            ['7', '7 days before'],
          ]}
        />
      ) : null}
      <TextField
        label="Note"
        placeholder="Optional"
        value={note}
        onChangeText={setNote}
      />
      {settings?.notifications_enabled !== 'true' ? (
        <Text style={styles.muted}>
          Turn on Notifications in Settings to schedule this reminder locally on
          this device.
        </Text>
      ) : null}
      <ScheduleSave
        title="Save Planned Payment"
        busy={reminderWarning.busy}
        saving={form.saving}
        onPress={save}
        name={name}
        amount={amount}
        category={cat}
        account={account}
        date={date}
        intervalError={validateRecurrenceInterval(
          recurrence,
          parseRecurrenceInterval(interval),
        )}
      />
    </FormScreen>
  );
}

function ScheduleSave({
  name,
  amount,
  category,
  account,
  date,
  intervalError,
  title,
  busy,
  saving,
  onPress,
}: {
  name: string;
  amount: string;
  category?: string;
  account?: string;
  date: string;
  intervalError?: string | null;
  title: string;
  busy: boolean;
  saving: boolean;
  onPress: () => void;
}) {
  const issues: string[] = [];
  if (!name.trim()) issues.push('Enter a name.');
  if (!validMoneyInput(amount)) issues.push('Enter a positive amount.');
  if (!category) issues.push('Choose a category.');
  if (!account) issues.push('Choose an account.');
  if (!inputDateToDateKey(date)) issues.push('Choose a valid date.');
  if (intervalError) issues.push(intervalError);
  if (busy) issues.push('Checking reminder settings…');
  return (
    <>
      <SaveIssues issues={issues} />
      <PrimaryButton
        title={title}
        onPress={onPress}
        saving={saving}
        disabled={!!issues.length}
      />
    </>
  );
}
