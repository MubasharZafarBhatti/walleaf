import { type ReactNode, useEffect, useState } from 'react';
import {
  Animated,
  BackHandler,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import { useAmountsHidden } from '../features/device';
import { colors, spacing, tones } from '../theme';
import { formatMoney } from '../utils/money';
import { AdaptiveText as Text } from './AdaptiveText';
import { AppHeader } from './common';
import { Reveal, useTravel } from './Motion';
import { PressableScale } from './PressableScale';

export const directions = {
  incoming: 'You get back',
  outgoing: 'You owe',
} as const;
export type BalanceDirection = keyof typeof directions;
export type BalanceGroup = {
  direction: BalanceDirection;
  total: number;
  members: { name: string; amount: number }[];
};

function Amount({
  amount,
  currency,
  incoming,
  compact = false,
}: {
  amount: number;
  currency: string;
  incoming: boolean;
  compact?: boolean;
}) {
  return (
    <Text
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.7}
      maxFontSizeMultiplier={1.3}
      style={{
        flexShrink: 1,
        fontSize: compact ? 15 : 17,
        fontWeight: '600',
        color: incoming ? colors.positive : colors.negative,
      }}
    >
      {formatMoney(amount, currency)}
    </Text>
  );
}

export function PeopleBalanceHeader({
  groups,
  currency,
  selected,
  onFilter,
  children,
}: {
  groups: BalanceGroup[];
  currency: string;
  selected: BalanceDirection | null;
  onFilter: (direction: BalanceDirection | null) => void;
  children: ReactNode;
}) {
  const focused = useIsFocused();
  const hidden = useAmountsHidden();
  const { height } = useWindowDimensions();
  const [expanded, setExpanded] = useState(false);
  const open = expanded && focused && groups.length > 0;
  const rotation = useTravel(open ? 1 : 0, 220);
  useEffect(() => {
    if (!open) {
      setExpanded(false);
      return;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setExpanded(false);
      return true;
    });
    return () => sub.remove();
  }, [open]);

  const both = groups.length > 1;
  const label = groups
    .map(
      (g) =>
        directions[g.direction] +
        (hidden ? '' : ' ' + formatMoney(g.total, currency)),
    )
    .join(', ');
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <AppHeader title="People" />
        </View>
        {groups.length > 0 && (
          <PressableScale
            testID="people-balance-toggle"
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityHint={
              open
                ? 'Close balance breakdown'
                : 'Show balance breakdown by person'
            }
            accessibilityState={{ expanded: open }}
            onPress={() => {
              Keyboard.dismiss();
              setExpanded((v) => !v);
            }}
            containerStyle={{ maxWidth: '62%', marginBottom: spacing.sm }}
            style={{
              minHeight: 48,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <View style={{ alignItems: 'flex-end', flexShrink: 1, gap: 2 }}>
              {!both && (
                <Text style={{ color: colors.muted, fontSize: 13 }}>
                  {directions[groups[0].direction]}
                </Text>
              )}
              {groups.map(({ direction, total }) => {
                const incoming = direction === 'incoming';
                return (
                  <View key={direction} style={styles.line}>
                    {both && (
                      <Ionicons
                        name={
                          incoming ? 'arrow-down-outline' : 'arrow-up-outline'
                        }
                        size={16}
                        style={{ transform: [{ rotate: '45deg' }] }}
                        color={incoming ? colors.positive : colors.negative}
                      />
                    )}
                    <Amount
                      amount={total}
                      currency={currency}
                      incoming={incoming}
                      compact={both}
                    />
                  </View>
                );
              })}
            </View>
            <Animated.View
              style={{
                transform: [
                  {
                    rotate: rotation.interpolate({
                      inputRange: [0, 1],
                      outputRange: ['0deg', '180deg'],
                    }),
                  },
                ],
              }}
            >
              <Ionicons name="chevron-down" size={18} color={colors.primary} />
            </Animated.View>
          </PressableScale>
        )}
      </View>
      <View style={{ flex: 1 }}>
        <View
          style={{ flex: 1 }}
          importantForAccessibility={open ? 'no-hide-descendants' : 'auto'}
          accessibilityElementsHidden={open}
        >
          {children}
        </View>
        <View
          style={StyleSheet.absoluteFill}
          pointerEvents={open ? 'box-none' : 'none'}
        >
          {open && (
            <Pressable
              style={StyleSheet.absoluteFill}
              accessible={false}
              testID="dismiss-people-balances"
              onPress={() => setExpanded(false)}
            />
          )}
          <Reveal open={open} origin="right">
            <View
              style={{
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderWidth: 1,
                borderRadius: 18,
                elevation: 6,
                padding: 6,
              }}
            >
              <ScrollView
                style={{ maxHeight: height * 0.48 }}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                {groups.map(({ direction, total, members }) => {
                  const incoming = direction === 'incoming';
                  const active = selected === direction;
                  return (
                    <Pressable
                      key={direction}
                      testID={'people-filter-' + direction}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityHint={
                        active
                          ? 'Clear filter'
                          : 'Show these people in the list'
                      }
                      onPress={() => {
                        setExpanded(false);
                        onFilter(active ? null : direction);
                      }}
                      style={({ pressed }) => ({
                        borderRadius: 13,
                        padding: 12,
                        gap: 7,
                        backgroundColor:
                          pressed || active
                            ? tones.primaryContainer
                            : colors.surface,
                      })}
                    >
                      <View style={styles.line}>
                        <Text
                          style={{ flex: 1, fontWeight: '600', fontSize: 15 }}
                        >
                          {directions[direction]} ({members.length})
                        </Text>
                        <Amount
                          amount={total}
                          currency={currency}
                          incoming={incoming}
                          compact
                        />
                        <Ionicons
                          name={active ? 'checkmark' : 'chevron-forward'}
                          size={16}
                          color={colors.primary}
                        />
                      </View>
                      {members.slice(0, 3).map(({ name, amount }, i) => (
                        <View key={i} style={styles.line}>
                          <Text
                            style={{ flex: 1, color: colors.muted }}
                            numberOfLines={1}
                          >
                            {name}
                          </Text>
                          <Text style={{ maxWidth: '60%' }}>
                            {formatMoney(amount, currency)}
                          </Text>
                        </View>
                      ))}
                      {members.length > 3 && (
                        <Text style={{ color: colors.primary }}>
                          {active
                            ? 'Clear filter'
                            : 'View all ' + members.length + ' people'}
                        </Text>
                      )}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          </Reveal>
        </View>
      </View>
    </>
  );
}
const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 5 },
});
