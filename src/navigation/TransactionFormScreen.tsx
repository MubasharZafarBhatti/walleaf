import { AdaptiveText as Text } from '../components/AdaptiveText';
import { BalancePreview } from '../features/History';
import { validMoneyInput } from '../utils/formValidation';
import { categoryRows } from '../utils/icons';
import { View } from 'react-native';
import { useState } from 'react';
import {
  Card,
  PrimaryButton,
  SecondaryButton,
  TextField,
} from '../components/common';
import { useAppDialog } from '../components/dialogs/AppDialogProvider';
import { FormScreen, Picker, SaveIssues } from '../components/forms';
import { useAppData } from '../hooks/useAppData';
import { useCurrencyInfo } from '../hooks/useCurrencyInfo';
import { useAccountLabel, useMoneyLabel } from '../components/CurrencyView';
import { useSubmitGuard } from '../hooks/useSubmitGuard';
import { useDirtyForm } from '../hooks/useDirtyForm';
import {
  useConfirmActivityChange,
  useConfirmOutflow,
} from '../hooks/useConfirmOutflow';
import { updateTransaction } from '../services/finance/TransactionService';
import {
  paidByPersonExpenseInput,
  previewSharedExpensePosting,
  saveSharedExpensePosting,
} from '../services/sharedExpense/SharedExpenseService';
import { dateKeyToInputDate, inputDateToDateKey } from '../utils/date';
import {
  currencySymbol,
  exchangeRateText,
  formatMoney,
  moneyToMinorUnits,
} from '../utils/money';
import { currencyRows } from '../utils/currency';
import { defaultAccountId } from '../services/accounts/AccountService';
import { balanceStatus } from '../services/people/PeopleBalanceService';
import { suggestCategory } from '../services/categories/CategoryService';
import type { TransactionType, Transaction } from '../types/models';
import { useThemedAlert, styles } from './screenShared';

export function TransactionFormScreen({ navigation, route }: any) {
  const {
    db,
    repo,
    accounts,
    categories,
    transactions,
    refresh,
    settings,
    people,
  } = useAppData();
  const alert = useThemedAlert();
  const { confirm } = useAppDialog();
  const { currencies, mainCurrency } = useCurrencyInfo();
  const accountLabel = useAccountLabel();
  const moneyLabel = useMoneyLabel();
  const original = route.params?.transaction as Transaction | undefined;
  const type = (original?.type ??
    route.params?.type ??
    'EXPENSE') as TransactionType;
  const template = original
    ? undefined
    : (route.params?.copy ??
      (type === 'EXPENSE' ? route.params?.favourite : undefined));
  const [amount, setAmount] = useState(
    original ? String(original.amount_minor / 100) : (template?.amount ?? ''),
  );
  const [received, setReceived] = useState(
    original?.destination_amount_minor
      ? String(original.destination_amount_minor / 100)
      : (template?.received ?? ''),
  );
  const [title, setTitle] = useState<string>(
    original?.title ?? template?.title ?? '',
  );
  const [date, setDate] = useState(() =>
    dateKeyToInputDate(original?.occurred_on),
  );
  const [note, setNote] = useState<string>(
    original?.note ?? template?.note ?? '',
  );
  const initialAccount =
    original?.account_id ??
    (route.params?.copy
      ? accounts.find((a) => !a.is_archived && a.id === route.params.accountId)
          ?.id
      : route.params?.accountId) ??
    defaultAccountId(accounts, settings);
  const initialDest =
    original?.destination_account_id ??
    accounts.find((a) => a.id === template?.dest)?.id ??
    accounts.find((item) => item.id !== initialAccount)?.id;
  const [account, setAccount] = useState(initialAccount);
  const [dest, setDest] = useState(initialDest);
  const categoryType = type === 'INCOME' ? 'INCOME' : 'EXPENSE';
  const cats = categories.filter(
    (c) => c.type === categoryType && !c.is_archived,
  );
  const categoryChoices =
    original?.category_id &&
    !cats.some((category) => category.id === original.category_id)
      ? [
          ...cats,
          ...categories.filter(
            (category) => category.id === original.category_id,
          ),
        ]
      : cats;
  const [cat, setCat] = useState(
    original?.category_id ?? cats.find((c) => c.id === template?.category)?.id,
  );
  // A new expense can be paid by another person: it becomes your spending and
  // changes what you and that person owe each other. No account money moves.
  const payerChoices =
    !original && type === 'EXPENSE'
      ? (people ?? []).filter((person) => !person.is_archived)
      : [];
  const [paidBy, setPaidBy] = useState<string>(template?.payer ?? 'SELF');
  const payer =
    paidBy === 'SELF'
      ? undefined
      : payerChoices.find((person) => person.id === paidBy);
  const [billCurrency, setBillCurrency] = useState(
    () =>
      accounts.find((item) => item.id === initialAccount)?.currency ??
      mainCurrency,
  );
  const recordAccount = (() => {
    const preferred = defaultAccountId(
      accounts.filter((item) => !item.is_archived),
      settings,
    );
    return (
      accounts.find(
        (item) => item.id === preferred && item.currency === billCurrency,
      ) ??
      accounts.find(
        (item) => item.currency === billCurrency && !item.is_archived,
      )
    )?.id;
  })();
  const payerBalance =
    payer?.balances?.find((row) => row.currency === billCurrency)
      ?.amountMinor ?? 0;
  const payerNextBalance = payerBalance - (moneyToMinorUnits(amount) || 0);
  const suggestion =
    type === 'TRANSFER'
      ? null
      : suggestCategory(categories, transactions, categoryType, title, note);
  const form = useSubmitGuard(refresh);
  const confirmOutflow = useConfirmOutflow();
  const confirmChange = useConfirmActivityChange();
  // A move between accounts in different currencies records what left and exactly what arrived.
  const fromCurrency = accounts.find((item) => item.id === account)?.currency;
  const toCurrency = accounts.find((item) => item.id === dest)?.currency;
  const exchange =
    type === 'TRANSFER' &&
    !!fromCurrency &&
    !!toCurrency &&
    fromCurrency !== toCurrency;
  const sentMinor = moneyToMinorUnits(amount);
  const receivedMinor = moneyToMinorUnits(received);
  const amountCurrency = payer ? billCurrency : fromCurrency;
  const rate =
    exchange && sentMinor && receivedMinor && sentMinor > 0 && receivedMinor > 0
      ? exchangeRateText(fromCurrency, toCurrency, sentMinor, receivedMinor)
      : '';
  const fields = JSON.stringify([
    amount,
    title,
    date,
    note,
    account,
    dest,
    cat,
    received,
    paidBy,
    payer && billCurrency,
  ]);
  const [baseline] = useState(fields);
  const dirty = useDirtyForm(fields !== baseline, form.isSaving);
  const saveIssues: string[] = [];
  if (!validMoneyInput(amount))
    saveIssues.push('Enter an amount greater than zero.');
  if (exchange && !validMoneyInput(received))
    saveIssues.push('Enter the amount received.');
  if (!inputDateToDateKey(date)) saveIssues.push('Choose a valid date.');
  if (paidBy !== 'SELF' && !payer)
    saveIssues.push('Choose an available payer.');
  if (!payer && !account) saveIssues.push('Choose an account.');
  if (payer && !recordAccount)
    saveIssues.push('Add an account in this currency first.');
  if (type === 'TRANSFER') {
    if (!dest || dest === account)
      saveIssues.push('Choose a different destination account.');
  } else if (!cat) saveIssues.push('Choose a category.');
  const unchanged =
    original &&
    sentMinor === original.amount_minor &&
    title.trim() === original.title &&
    note.trim() === (original.note ?? '') &&
    inputDateToDateKey(date) === original.occurred_on &&
    account === original.account_id &&
    (type === 'TRANSFER'
      ? dest === original.destination_account_id &&
        (!exchange || receivedMinor === original.destination_amount_minor)
      : cat === original.category_id);
  if (unchanged) saveIssues.push('Make a change before saving.');
  const save = () =>
    form.submit(async () => {
      try {
        if (!db || (!payer && !account)) return;
        const minor = moneyToMinorUnits(amount);
        const dateKey = inputDateToDateKey(date);
        if (!minor || minor <= 0)
          return alert(
            'Invalid amount',
            'Please enter an amount greater than zero.',
          );
        if (!dateKey)
          return alert(
            'Invalid date',
            'Use DD-MM-YYYY, for example 09-09-2026.',
          );
        if (type === 'TRANSFER' && (!dest || dest === account))
          return alert('Invalid transfer', 'Choose different accounts.');
        const receivedValue = exchange ? moneyToMinorUnits(received) : null;
        if (exchange && (!receivedValue || receivedValue <= 0))
          return alert(
            'Amount received needed',
            'Enter exactly how much arrived, after any exchange fee.',
          );
        if (type !== 'TRANSFER' && !cat)
          return alert('Category required', 'Choose a category.');
        if (paidBy !== 'SELF') {
          if (!payer)
            return alert(
              'Choose who paid',
              'This person is no longer available.',
            );
          if (!recordAccount)
            return alert(
              'No account in this currency',
              'Add an account in this currency first.',
            );
          const shared = paidByPersonExpenseInput({
            personId: payer.id,
            personName: payer.name,
            amountMinor: minor,
            categoryId: cat!,
            accountId: recordAccount,
            title: title.trim() || 'Expense',
            occurredOn: dateKey,
          });
          const plan = await previewSharedExpensePosting(db, shared);
          const crossingConfirmations: Record<string, number> = {};
          for (const crossing of plan.crossings ?? []) {
            if (
              !(await confirm({
                title: 'Balance will cross zero',
                message: `${payer.name}: ${crossing.nextBalanceMinor > 0 ? `${payer.name} will owe you` : `You will owe ${payer.name}`} ${formatMoney(Math.abs(crossing.nextBalanceMinor), billCurrency)} after this expense. Continue?`,
                confirmText: 'Continue',
                cancelText: 'Go Back',
              }))
            )
              return;
            crossingConfirmations[crossing.personId] =
              crossing.balanceBeforeMinor;
          }
          await saveSharedExpensePosting(db, {
            ...shared,
            crossingConfirmations,
          });
          await form.saved(
            'Expense saved',
            () => dirty.leave(() => navigation.goBack()),
            true,
          );
          return;
        }
        if (!account) return;
        const input = {
          type,
          amount_minor: minor,
          account_id: account,
          destination_account_id: type === 'TRANSFER' ? dest : null,
          destination_amount_minor: receivedValue,
          category_id: type === 'TRANSFER' ? null : cat,
          title:
            title.trim() ||
            (exchange
              ? 'Currency exchange'
              : type[0] + type.slice(1).toLowerCase()),
          note,
          occurred_on: dateKey,
          source: 'MANUAL' as const,
        };
        if (original) {
          if (
            !(await confirmChange(
              [original],
              [],
              [{ ...original, ...input }],
              [],
            ))
          )
            return;
          const id = await updateTransaction(
            db,
            original.id,
            original.updated_at,
            input,
          );
          await form.saved(
            'Activity updated',
            () =>
              dirty.leave(() =>
                navigation.popTo('ActivityDetail', {
                  kind: 'transaction',
                  sourceId: id,
                }),
              ),
            true,
          );
          return;
        }
        if (type !== 'INCOME' && !(await confirmOutflow(account, minor)))
          return;
        await repo.saveTransaction(db, input);
        await form.saved(
          type === 'INCOME'
            ? 'Income saved'
            : type === 'TRANSFER'
              ? 'Money moved'
              : 'Expense saved',
          () => dirty.leave(() => navigation.goBack()),
          true,
        );
      } catch (error) {
        alert(
          'Could not save',
          error instanceof Error
            ? error.message
            : 'Your input has been kept. Please try again.',
        );
      }
    });
  return (
    <FormScreen
      title={
        original
          ? 'Edit Activity'
          : type === 'TRANSFER'
            ? 'Transfer'
            : type === 'INCOME'
              ? 'Add Income'
              : 'Add Expense'
      }
    >
      <TextField
        label={moneyLabel(exchange ? 'Amount sent' : 'Amount', amountCurrency)}
        placeholder="0"
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
      />
      {payerChoices.length ? (
        <Picker
          label="Paid by"
          info="If someone else paid for you, it still counts as your spending, no money leaves your accounts, and the amount is added to what you owe them."
          value={paidBy}
          setValue={setPaidBy}
          rows={[
            ['SELF', 'You'],
            ...payerChoices.map((person) => [person.id, person.name]),
          ]}
        />
      ) : null}
      {payer ? (
        <>
          {currencies.length > 1 ? (
            <Picker
              label="Bill currency"
              info="Choose the currency of the bill. The balance with this person uses it; nothing is converted."
              value={billCurrency}
              setValue={setBillCurrency}
              rows={currencyRows.filter(([code]) => currencies.includes(code))}
            />
          ) : null}
          <Card style={styles.paidByCard}>
            <Text style={styles.muted}>No money leaves your accounts.</Text>
            <Text style={styles.muted}>
              Now: {balanceStatus(payerBalance, payer.name)}
              {payerBalance
                ? ` ${formatMoney(Math.abs(payerBalance), billCurrency)}`
                : ''}
            </Text>
            <Text style={styles.paidByAfter}>
              After this: {balanceStatus(payerNextBalance, payer.name)}
              {payerNextBalance
                ? ` ${formatMoney(Math.abs(payerNextBalance), billCurrency)}`
                : ''}
            </Text>
          </Card>
        </>
      ) : (
        <Picker
          label="Account"
          value={account}
          setValue={setAccount}
          rows={accounts.map((a) => [a.id, accountLabel(a)])}
        />
      )}
      {!original && !payer ? (
        <BalancePreview
          accountId={account}
          change={(type === 'INCOME' ? 1 : -1) * moneyToMinorUnits(amount)}
        />
      ) : null}
      {type === 'TRANSFER' ? (
        <>
          <Picker
            label="To Account"
            value={dest}
            setValue={setDest}
            rows={accounts.map((a) => [a.id, accountLabel(a)])}
          />
          {exchange && toCurrency ? (
            <>
              <TextField
                label={`Amount received (${currencySymbol(toCurrency)})`}
                info="Exactly what arrived after any exchange fee. Nothing is converted for you; this is not spending or income."
                placeholder="After any exchange fee"
                value={received}
                onChangeText={setReceived}
                keyboardType="decimal-pad"
              />
              {rate ? <Text style={styles.muted}>{rate}</Text> : null}
            </>
          ) : null}
        </>
      ) : (
        <>
          <Picker
            label="Category"
            value={cat}
            setValue={setCat}
            rows={categoryRows(categoryChoices, (c) =>
              c.is_archived ? `${c.name} (archived)` : c.name,
            )}
          />
          {suggestion && suggestion.id !== cat ? (
            <View style={styles.suggestion}>
              <Text style={styles.muted}>
                Suggested category: {suggestion.name}
              </Text>
              <SecondaryButton
                title="Use suggestion"
                onPress={() => setCat(suggestion.id)}
              />
            </View>
          ) : null}
        </>
      )}
      <TextField
        label="Description"
        placeholder="Dinner, fuel, salary..."
        value={title}
        onChangeText={setTitle}
      />
      <TextField
        label="Date"
        placeholder="DD-MM-YYYY"
        value={date}
        onChangeText={setDate}
      />
      {payer ? null : (
        <TextField
          label="Note optional"
          placeholder="Optional"
          value={note}
          onChangeText={setNote}
        />
      )}
      <SaveIssues issues={saveIssues} />
      <PrimaryButton
        title="Save"
        onPress={save}
        saving={form.saving}
        disabled={saveIssues.length > 0}
      />
    </FormScreen>
  );
}
