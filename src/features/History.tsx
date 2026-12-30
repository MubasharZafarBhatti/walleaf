import { useMemo, useState } from 'react';
import { AdaptiveText as Text } from '../components/AdaptiveText';
import { Animated, PanResponder, StyleSheet, View } from 'react-native';
import { motionAllowed } from './device';
import { ListRow, MoneyText } from '../components/common';
import { useAppData } from '../hooks/useAppData';
import { calculateAccountBalance } from '../services/finance/FinanceService';
import {
  peopleEntryDisplayLabel,
  personEntryDelta,
} from '../services/people/PeopleBalanceService';
import { colors, spacing } from '../theme';
import type { PersonEntry } from '../types/models';
import { displayFullDate } from '../utils/date';
import { formatMoney } from '../utils/money';

export function runningBalances(
  history: PersonEntry[],
  currencyOf: ReadonlyMap<string, string>,
  fallback: string,
) {
  const balances = new Map<string, number>();
  const after = new Map<string, number>();
  // The repository supplies newest first. Filters must not change historical balances.
  for (let i = history.length - 1; i >= 0; --i) {
    const e = history[i];
    const code = currencyOf.get(e.account_id) ?? fallback;
    const value =
      (balances.get(code) ?? 0) + personEntryDelta(e.type, e.amount_minor);
    balances.set(code, value);
    after.set(e.id, value);
  }
  return after;
}

export function HistoryRow({
  entry,
  currency,
  after,
  heading,
  open,
  repeat,
}: {
  entry: PersonEntry;
  currency: string;
  after: number;
  heading: boolean;
  open: () => void;
  repeat?: () => void;
}) {
  const delta = personEntryDelta(entry.type, entry.amount_minor);
  const cash = entry.settlement_cash_minor;
  const description =
    cash == null
      ? peopleEntryDisplayLabel(entry.type)
      : (delta > 0 ? 'Gave ' : 'Received ') +
        formatMoney(cash, currency) +
        (cash > entry.amount_minor ? ' · extra' : ' · less');
  const [offset] = useState(() => new Animated.Value(0));
  const gesture = useMemo(() => {
    function reset() {
      if (!motionAllowed()) {
        offset.setValue(0);
        return;
      }
      Animated.spring(offset, {
        toValue: 0,
        damping: 22,
        stiffness: 290,
        mass: 0.8,
        useNativeDriver: true,
        isInteraction: false,
      }).start();
    }
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) =>
        (g.dx < 0 || !!repeat) &&
        Math.abs(g.dx) > 18 &&
        Math.abs(g.dx) > 2 * Math.abs(g.dy),
      onPanResponderGrant: () => offset.stopAnimation(),
      onPanResponderMove: (_, g) => {
        if (motionAllowed())
          offset.setValue(
            Math.max(-96, Math.min(repeat ? 96 : 0, g.dx)),
          );
      },
      onPanResponderTerminate: reset,
      onPanResponderRelease: (_, g) => {
        reset();
        if (g.dx < -72) open();
        else if (g.dx > 72) repeat?.();
      },
    });
  }, [offset, open, repeat]);
  return (
    <View>
      {heading ? (
        <Text
          style={{
            color: colors.muted,
            marginVertical: spacing.sm,
            fontWeight: '600',
          }}
        >
          {displayFullDate(entry.occurred_on)}
        </Text>
      ) : null}
      <View {...gesture.panHandlers} style={{ overflow: 'hidden' }}>
        <View
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          style={[StyleSheet.absoluteFill, { justifyContent: 'center' }]}
        >
          {repeat && (
            <Animated.View
              style={{
                position: 'absolute',
                left: 6,
                opacity: offset.interpolate({
                  inputRange: [0, 71, 72],
                  outputRange: [0, 0.55, 1],
                  extrapolate: 'clamp',
                }),
              }}
            >
              <Text style={{ color: colors.primary, fontWeight: '600' }}>
                Repeat
              </Text>
            </Animated.View>
          )}
          <Animated.View
            style={{
              position: 'absolute',
              right: 6,
              opacity: offset.interpolate({
                inputRange: [-72, -71, 0],
                outputRange: [1, 0.55, 0],
                extrapolate: 'clamp',
              }),
            }}
          >
            <Text style={{ color: colors.primary, fontWeight: '600' }}>
              Details
            </Text>
          </Animated.View>
        </View>
        <Animated.View style={{ transform: [{ translateX: offset }] }}>
          <ListRow
            card
            onRepeat={repeat}
            title={entry.title}
            subtitle={
              description + ' · Balance ' + formatMoney(after, currency)
            }
            right={
              <MoneyText
                currency={currency}
                amount={delta}
                type={delta >= 0 ? 'positive' : 'negative'}
              />
            }
            onPress={open}
          />
        </Animated.View>
      </View>
    </View>
  );
}

export function BalancePreview({
  accountId,
  change,
}: {
  accountId?: string;
  change: number;
}) {
  const { accounts, transactions, entries } = useAppData();
  const account = accounts?.find((a) => a.id === accountId);
  const before = useMemo(
    () =>
      account && transactions && entries
        ? calculateAccountBalance(account, transactions, entries)
        : undefined,
    [account, transactions, entries],
  );
  if (
    !account ||
    before == null ||
    !change ||
    !Number.isSafeInteger(before + change)
  )
    return null;
  return (
    <Text style={{ color: colors.muted, marginBottom: spacing.md }}>
      {account.name} · {formatMoney(before, account.currency)} →{' '}
      {formatMoney(before + change, account.currency)}
    </Text>
  );
}
