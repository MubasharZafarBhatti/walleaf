import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { useAppData } from '../hooks/useAppData';
import { useCurrencyData, useCurrencyInfo } from '../hooks/useCurrencyInfo';
import { CurrencyProvider, CurrencySwitch } from '../components/CurrencyView';
import { FormScreen, Picker } from '../components/forms';
import { Card, ListRow, MoneyText, SecondaryButton, SectionHeader } from '../components/common';
import { useAppDialog } from '../components/dialogs/AppDialogProvider';
import { addDays, addMonthsNoDrift, displayMonthYear, monthKey, todayLocal } from '../utils/date';
import { formatMoney } from '../utils/money';
import { calculatePersonalSpendingForRange } from '../services/budget/BudgetService';
import { recurringTotals, statementRows, statementCSV } from './statement';
import { device } from './device';
import { colors, spacing } from '../theme';

export function ReportScreen() {
  const { accountNames, currentDateKey = todayLocal() } = useAppData();
  const { accountCurrency, mainCurrency } = useCurrencyInfo();
  const { transactions, entries, currency } = useCurrencyData();
  const [month, choose] = useState(monthKey(currentDateKey));
  const [busy, setBusy] = useState(false);
  const { showDialog } = useAppDialog();
  const fmt = (n: number) => formatMoney(n,currency);
  const months = useMemo(() => {
    const keys = new Set([monthKey(currentDateKey),month]);
    for (const t of transactions) keys.add(monthKey(t.occurred_on));
    for (const e of entries) keys.add(monthKey(e.occurred_on));
    return Array.from(keys).sort().reverse().map(k => [k,displayMonthYear(k + '-01')]);
  },[transactions,entries,currentDateKey,month]);
  const previous = monthKey(addMonthsNoDrift(month+'-01',-1));
  const rows = useMemo(() => statementRows(transactions,entries,accountNames,accountCurrency,month,currency,mainCurrency),
    [transactions,entries,accountNames,accountCurrency,month,currency,mainCurrency]);
  const cash = rows.reduce((n,r) => n+r.amount,0);
  const spending = calculatePersonalSpendingForRange(transactions,month+'-01',addDays(addMonthsNoDrift(month+'-01',1),-1));
  const lastSpending=calculatePersonalSpendingForRange(transactions,previous+'-01',addDays(month+'-01',-1));
  const income = transactions.reduce((n,t) => !t.deleted_at && t.type === 'INCOME' && t.occurred_on.startsWith(month) ? n+t.amount_minor : n,0);
  const now = recurringTotals(transactions,month), then = recurringTotals(transactions,previous);
  async function share(pdf: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      const sharing = await import('expo-sharing');
      if (!await sharing.isAvailableAsync()) throw Error('Sharing unavailable.');
      let uri: string;
      if (pdf) {
        if (!device) throw Error('PDF requires the Android build.');
        uri = await device.statement([
          displayMonthYear(month + '-01') + '   /   ' + currency,
          'Income ' + fmt(income) + '   |   Personal spending ' + fmt(spending) + '   |   Cash change ' + fmt(cash),
          'Subscriptions paid ' + fmt(now.subscriptions) + '   |   Scheduled expenses paid ' + fmt(now.planned),
          'Cash movements by account', ...rows.map(r => [r.date,fmt(r.amount),r.account.slice(0,25),r.title.slice(0,52)].join('    ')),
        ]);
      } else {
        const { File, Paths } = await import('expo-file-system');
        const file = new File(Paths.cache, 'Walleaf-' + month + '-' + currency + '-' + Date.now() + '.csv');
        file.create();
        file.write(statementCSV(rows,currency));
        uri = file.uri;
      }
      await sharing.shareAsync(uri, { mimeType: pdf ? 'application/pdf' : 'text/csv', dialogTitle: 'Save personal statement' });
    } catch (error) { showDialog({ title: 'Export failed', message: error instanceof Error ? error.message : 'Try again.' }); }
    finally { setBusy(false); }
  }
  return <FormScreen title="Monthly report">
    <CurrencySwitch />
    <CurrencyProvider currency={currency}>
      <Picker label="Statement month" value={month} rows={months} setValue={choose} />
      <Card>
        <ListRow title="Income" right={<MoneyText amount={income} type="positive" />} />
        <ListRow title="Personal spending" right={<MoneyText amount={-spending} type="negative" />} />
        <ListRow title="Spending change" subtitle={'Compared with '+displayMonthYear(previous+'-01')} right={<MoneyText amount={spending-lastSpending} type={spending>lastSpending?'negative':'neutral'} />} />
        <ListRow title="Income minus spending" right={<MoneyText amount={income-spending} />} />
        <ListRow title="Cash change" subtitle="Includes settlements and account transfers" right={<MoneyText amount={cash} />} />
      </Card>
      <SectionHeader title="Payments this month" />
      <Card>
        <ListRow title="Subscriptions" subtitle={displayMonthYear(previous+'-01') + ' · ' + fmt(then.subscriptions)} right={<MoneyText amount={now.subscriptions} />} />
        <ListRow title="Planned expenses" subtitle={displayMonthYear(previous+'-01') + ' · ' + fmt(then.planned)} right={<MoneyText amount={now.planned} />} />
      </Card>
      <Text style={{ color: colors.muted }}>{rows.length} cash movements. Statements include account names and descriptions in plain text. Share privately.</Text>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <View style={{flex:1}}><SecondaryButton title="Save PDF" disabled={busy} onPress={() => void share(true)} /></View>
        <View style={{flex:1}}><SecondaryButton title="Save CSV" disabled={busy} onPress={() => void share(false)} /></View>
      </View>
    </CurrencyProvider>
  </FormScreen>;
}
