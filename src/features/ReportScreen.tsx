import {
  calculateAccountBalance,
  calculateTotalAccountCashChange,
} from '../services/finance/FinanceService';
import { Reveal } from '../components/Motion';
import { useMemo, useState } from 'react';
import { AdaptiveText as Text } from '../components/AdaptiveText';
import { View } from 'react-native';
import { useAppData } from '../hooks/useAppData';
import { useCurrencyData, useCurrencyInfo } from '../hooks/useCurrencyInfo';
import { CurrencyProvider, CurrencySwitch } from '../components/CurrencyView';
import { FormScreen, Picker } from '../components/forms';
import {
  Card,
  ListRow,
  MoneyText,
  SecondaryButton,
  SectionHeader,
} from '../components/common';
import { useAppDialog } from '../components/dialogs/AppDialogProvider';
import {
  addDays,
  addMonthsNoDrift,
  displayMonthYear,
  monthKey,
  todayLocal,
} from '../utils/date';
import { formatMoney } from '../utils/money';
import { calculatePersonalSpendingForRange } from '../services/budget/BudgetService';
import { recurringTotals, statementRows, statementCSV } from './statement';
import { device } from './device';
import { colors, spacing } from '../theme';

export function ReportScreen({
  route,
}: { route?: { params?: { month?: string } } } = {}) {
  const {
    accounts = [],
    accountNames,
    currentDateKey = todayLocal(),
  } = useAppData();
  const { accountCurrency, mainCurrency } = useCurrencyInfo();
  const { transactions, entries, currency, accountIds } = useCurrencyData();
  const [month, choose] = useState(
    route?.params?.month ?? monthKey(currentDateKey),
  );
  const [busy, setBusy] = useState(false);
  const { showDialog } = useAppDialog();
  const fmt = (n: number) => formatMoney(n, currency);
  const months = useMemo(() => {
    const keys = new Set([monthKey(currentDateKey), month]);
    for (const t of transactions) keys.add(monthKey(t.occurred_on));
    for (const e of entries) keys.add(monthKey(e.occurred_on));
    return Array.from(keys)
      .sort()
      .reverse()
      .map((k) => [k, displayMonthYear(k + '-01')]);
  }, [transactions, entries, currentDateKey, month]);
  const previous = monthKey(addMonthsNoDrift(month + '-01', -1));
  const rows = useMemo(
    () =>
      statementRows(
        transactions,
        entries,
        accountNames,
        accountCurrency,
        month,
        currency,
        mainCurrency,
      ),
    [
      transactions,
      entries,
      accountNames,
      accountCurrency,
      month,
      currency,
      mainCurrency,
    ],
  );
  const cash = rows.reduce((n, r) => n + r.amount, 0);
  // Archived accounts close at zero. Roll back later movements, including
  // closing adjustments, to reconstruct their historical cash too.
  const closing = useMemo(() => {
    const current = accounts
      .filter((a) => !a.is_archived && a.currency === currency)
      .reduce(
        (n, a) => n + calculateAccountBalance(a, transactions, entries),
        0,
      );
    return (
      current -
      calculateTotalAccountCashChange(
        transactions,
        entries,
        addMonthsNoDrift(month + '-01', 1),
        '9999-12-31',
        accountIds,
      )
    );
  }, [accounts, currency, transactions, entries, month, accountIds]);
  const opening = closing - cash;
  const [showCash, toggleCash] = useState(false);
  const cashGroups = [
    ['People received', 'PEOPLE', 1],
    ['People paid', 'PEOPLE', -1],
    ['Transfers in', 'TRANSFER', 1],
    ['Transfers out', 'TRANSFER', -1],
    ['Split payments', 'SPLIT', 0],
    ['Balance corrections', 'ADJUSTMENT', 0],
    ['Refunds', 'REFUND', 0],
  ] as const;
  const breakdown = cashGroups
    .map(([label, source, sign]) => ({
      label,
      amount: rows
        .filter(
          (r) => r.source === source && (!sign || Math.sign(r.amount) === sign),
        )
        .reduce((n, r) => n + r.amount, 0),
    }))
    .filter((r) => r.amount !== 0);
  const spending = calculatePersonalSpendingForRange(
    transactions,
    month + '-01',
    addDays(addMonthsNoDrift(month + '-01', 1), -1),
  );
  const lastSpending = calculatePersonalSpendingForRange(
    transactions,
    previous + '-01',
    addDays(month + '-01', -1),
  );
  const income = transactions.reduce(
    (n, t) =>
      !t.deleted_at && t.type === 'INCOME' && t.occurred_on.startsWith(month)
        ? n + t.amount_minor
        : n,
    0,
  );
  const now = recurringTotals(transactions, month),
    then = recurringTotals(transactions, previous);
  async function share(pdf: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      const sharing = await import('expo-sharing');
      if (!(await sharing.isAvailableAsync()))
        throw Error('Sharing unavailable.');
      let uri: string;
      if (pdf) {
        if (!device) throw Error('PDF requires the Android build.');
        uri = await device.statement([
          displayMonthYear(month + '-01') + '   /   ' + currency,
          'Opening ' + fmt(opening) + '   |   Closing ' + fmt(closing),
          ...breakdown.map((r) => r.label + '   ' + fmt(r.amount)),
          'Income ' +
            fmt(income) +
            '   |   Personal spending ' +
            fmt(spending) +
            '   |   Cash change ' +
            fmt(cash),
          'Subscriptions paid ' +
            fmt(now.subscriptions) +
            '   |   Scheduled expenses paid ' +
            fmt(now.planned),
          'Cash movements by account',
          ...rows.map((r) =>
            [
              r.date,
              fmt(r.amount),
              r.account.slice(0, 25),
              r.title.slice(0, 52),
            ].join('    '),
          ),
        ]);
      } else {
        const { File, Paths } = await import('expo-file-system');
        const file = new File(
          Paths.cache,
          'Walleaf-' + month + '-' + currency + '-' + Date.now() + '.csv',
        );
        file.create();
        file.write(statementCSV(rows, currency));
        uri = file.uri;
      }
      await sharing.shareAsync(uri, {
        mimeType: pdf ? 'application/pdf' : 'text/csv',
        dialogTitle: 'Save personal statement',
      });
    } catch (error) {
      showDialog({
        title: 'Export failed',
        message: error instanceof Error ? error.message : 'Try again.',
      });
    } finally {
      setBusy(false);
    }
  }
  return (
    <FormScreen title="Monthly report">
      <CurrencySwitch />
      <CurrencyProvider currency={currency}>
        <Picker
          label="Statement month"
          value={month}
          rows={months}
          setValue={choose}
        />
        <Card>
          <ListRow
            title="Income"
            right={<MoneyText amount={income} type="positive" />}
          />
          <ListRow
            title="Personal spending"
            right={
              <MoneyText
                amount={-spending}
                type={spending < 0 ? 'positive' : 'negative'}
              />
            }
          />
          <ListRow
            title="Spending change"
            subtitle={'Compared with ' + displayMonthYear(previous + '-01')}
            right={
              <MoneyText
                amount={spending - lastSpending}
                type={spending > lastSpending ? 'negative' : 'neutral'}
              />
            }
          />
          <ListRow
            title="Income minus spending"
            right={<MoneyText amount={income - spending} />}
          />
          <ListRow
            expanded={showCash}
            title="Cash change"
            subtitle={
              showCash ? 'Hide breakdown' : 'View balances and cash movements'
            }
            onPress={() => toggleCash((v) => !v)}
            right={<MoneyText amount={cash} />}
          />
          <Reveal open={showCash}>
            <ListRow
              title="Opening balance"
              right={<MoneyText amount={opening} />}
            />
            {breakdown.map((r) => (
              <ListRow
                key={r.label}
                title={r.label}
                right={<MoneyText amount={r.amount} />}
              />
            ))}
            <ListRow
              title="Closing balance"
              right={<MoneyText amount={closing} />}
            />
            <Text style={{ color: colors.muted }}>
              Opening and closing balances include starting funds. Shared bills
              show what you paid. Refunds are already included in personal
              spending.
            </Text>
          </Reveal>
        </Card>
        <MonthChanges month={month} previous={previous} />
        <SectionHeader title="Payments this month" />
        <Card>
          <ListRow
            title="Subscriptions"
            subtitle={
              displayMonthYear(previous + '-01') +
              ' · ' +
              fmt(then.subscriptions)
            }
            right={<MoneyText amount={now.subscriptions} />}
          />
          <ListRow
            title="Planned expenses"
            subtitle={
              displayMonthYear(previous + '-01') + ' · ' + fmt(then.planned)
            }
            right={<MoneyText amount={now.planned} />}
          />
        </Card>
        <Text style={{ color: colors.muted }}>
          {rows.length} cash movements. Statements include account names and
          descriptions in plain text. Share privately.
        </Text>
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <SecondaryButton
              title="Save PDF"
              disabled={busy}
              onPress={() => void share(true)}
            />
          </View>
          <View style={{ flex: 1 }}>
            <SecondaryButton
              title="Save CSV"
              disabled={busy}
              onPress={() => void share(false)}
            />
          </View>
        </View>
      </CurrencyProvider>
    </FormScreen>
  );
}

function MonthChanges({
  month,
  previous,
}: {
  month: string;
  previous: string;
}) {
  const { transactions, currency } = useCurrencyData();
  const { categories } = useAppData();
  const [expanded, setExpanded] = useState(false);
  const changes = useMemo(() => {
    const totals = new Map<string, { current: number; prior: number }>();
    for (const t of transactions) {
      if (t.type !== 'EXPENSE' || t.deleted_at) continue;
      const key = monthKey(t.occurred_on);
      if (key !== month && key !== previous) continue;
      const id = t.category_id ?? '';
      const entry = totals.get(id) ?? { current: 0, prior: 0 };
      entry[key === month ? 'current' : 'prior'] += t.amount_minor;
      totals.set(id, entry);
    }
    return Array.from(totals, ([id, v]) => ({
      id,
      ...v,
      change: v.current - v.prior,
    }))
      .filter((v) => v.change)
      .sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  }, [month, previous, transactions]);

  if (!changes.length) return null;
  const renderChange = (c: (typeof changes)[number]) => (
    <ListRow
      key={c.id}
      title={categories.find((v) => v.id === c.id)?.name ?? 'Other'}
      subtitle={
        formatMoney(c.prior, currency) +
        ' → ' +
        formatMoney(c.current, currency)
      }
      right={
        <Text
          style={{ color: c.change > 0 ? colors.negative : colors.positive }}
        >
          {(c.change > 0 ? '+ ' : '') + formatMoney(c.change, currency)}
        </Text>
      }
    />
  );
  return (
    <>
      <SectionHeader title="What changed?" />
      <Card>
        {changes.slice(0, 3).map(renderChange)}
        {changes.length > 3 && (
          <SecondaryButton
            expanded={expanded}
            title={expanded ? 'Show less' : 'All categories'}
            onPress={() => setExpanded(!expanded)}
          />
        )}
        <Reveal open={expanded}>{changes.slice(3).map(renderChange)}</Reveal>
      </Card>
    </>
  );
}
