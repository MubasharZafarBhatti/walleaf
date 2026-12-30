import { useMemo } from 'react';
import { AdaptiveText as Text } from '../components/AdaptiveText';
import { PanResponder, View } from 'react-native';
import { ListRow, MoneyText } from '../components/common';
import { useAppData } from '../hooks/useAppData';
import { calculateAccountBalance } from '../services/finance/FinanceService';
import { peopleEntryDisplayLabel, personEntryDelta } from '../services/people/PeopleBalanceService';
import { colors, spacing } from '../theme';
import type { PersonEntry } from '../types/models';
import { displayFullDate } from '../utils/date';
import { formatMoney } from '../utils/money';

export function runningBalances(history: PersonEntry[], currencyOf: ReadonlyMap<string,string>, fallback: string) {
  const balances = new Map<string, number>();
  const after = new Map<string,number>();
  // The repository supplies newest first. Filters must not change historical balances.
  for (let i = history.length - 1; i >= 0; --i) {
    const e = history[i];
    const code = currencyOf.get(e.account_id) ?? fallback;
    const value = (balances.get(code) ?? 0) + personEntryDelta(e.type, e.amount_minor);
    balances.set(code, value);
    after.set(e.id, value);
  }
  return after;
}

export function HistoryRow({ entry, currency, after, heading, open, repeat }: {
  entry: PersonEntry; currency: string; after: number; heading: boolean; open: () => void; repeat?: () => void;
}) {
  const delta = personEntryDelta(entry.type,entry.amount_minor);
  const cash = entry.settlement_cash_minor;
  const description = cash == null ? peopleEntryDisplayLabel(entry.type) :
    (delta > 0 ? 'Gave ' : 'Received ') + formatMoney(cash, currency) + (cash > entry.amount_minor ? ' · extra' : ' · less');
  const gesture = PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 18 && Math.abs(g.dx) > 2 * Math.abs(g.dy),
    onPanResponderRelease: (_, g) => {
      if (g.dx < -72) open();
      if (g.dx > 72 && repeat) repeat();
    },
  });
  return <View {...gesture.panHandlers}>
    {heading ? <Text style={{ color: colors.muted, marginVertical: spacing.sm, fontWeight: '600' }}>{displayFullDate(entry.occurred_on)}</Text> : null}
    <ListRow card onRepeat={repeat} title={entry.title} subtitle={description + ' · Balance ' + formatMoney(after,currency)}
      right={<MoneyText currency={currency} amount={delta} type={delta >= 0 ? 'positive' : 'negative'} />} onPress={open} />
  </View>;
}

export function BalancePreview({ accountId, change }: { accountId?: string; change: number }) {
  const { accounts, transactions, entries } = useAppData();
  const account = accounts?.find(a => a.id === accountId);
  const before = useMemo(() => account && transactions && entries ? calculateAccountBalance(account,transactions,entries) : undefined, [account,transactions,entries]);
  if (!account || before == null || !change || !Number.isSafeInteger(before + change)) return null;
  return <Text style={{ color: colors.muted, marginBottom: spacing.md }}>
    {account.name} · {formatMoney(before,account.currency)} → {formatMoney(before + change,account.currency)}
  </Text>;
}
