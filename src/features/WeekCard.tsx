import { useMemo } from 'react';
import { Pressable, View } from 'react-native';
import { AdaptiveText as Text } from '../components/AdaptiveText';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '../components/common';
import { useAppData } from '../hooks/useAppData';
import type { useCurrencyData } from '../hooks/useCurrencyInfo';
import { colors, spacing, typography } from '../theme';
import { todayLocal } from '../utils/date';
import { weekRange, weekReader } from './week';

export function WeekCard({
  scoped,
  navigation,
}: {
  scoped: ReturnType<typeof useCurrencyData>;
  navigation: any;
}) {
  const { settings, currentDateKey = todayLocal() } = useAppData();
  const start = settings?.week_start;
  const { transactions, currency } = scoped;
  const week = useMemo(() => {
    try {
      return weekReader(
        transactions,
        currency,
        start,
        currentDateKey,
      )(currentDateKey);
    } catch {
      return null;
    }
  }, [transactions, currency, start, currentDateKey]);
  if (!week) return <Text>Weekly spending unavailable</Text>;
  return (
    <View style={{ marginTop: spacing.md }}>
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Open this week’s activity"
        accessibilityLabel={[
          'This week',
          week.total,
          week.comparison,
          ...week.days.map((day) => day.description),
        ].join('. ')}
        onPress={() =>
          navigation.navigate('RangeActivity', {
            ...weekRange(currentDateKey, start),
            currency,
          })
        }
      >
        <Card>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 4,
            }}
          >
            <Text
              style={{
                fontSize: typography.section,
                fontWeight: '600',
                color: colors.text,
              }}
            >
              This week
            </Text>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </View>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={{
              fontSize: typography.amount,
              fontWeight: '600',
              color: colors.text,
            }}
          >
            {week.total}
          </Text>
          <Text
            style={{
              color: colors.primary,
              fontWeight: '500',
              fontSize: typography.caption,
              marginTop: 4,
            }}
          >
            {week.comparison}
          </Text>
          <View style={{ flexDirection: 'row', marginTop: spacing.lg }}>
            {week.days.map(({ label, fraction, today }, i) => (
              <View key={i} style={{ flex: 1, alignItems: 'center' }}>
                <View
                  style={{
                    height: 72,
                    width: '70%',
                    justifyContent: 'flex-end',
                  }}
                >
                  <View
                    style={{
                      height: fraction
                        ? Math.max(4, Math.abs(fraction) * 72)
                        : 2,
                      borderRadius: 3,
                      borderTopLeftRadius: 6,
                      borderTopRightRadius: 6,
                      backgroundColor:
                        fraction < 0
                          ? colors.negative
                          : fraction
                            ? today
                              ? colors.primary
                              : colors.secondary
                            : colors.border,
                    }}
                  />
                </View>
                <Text
                  style={{
                    color: today ? colors.primary : colors.muted,
                    fontWeight: today ? '600' : '400',
                    fontSize: 12,
                    marginTop: spacing.xs,
                  }}
                >
                  {label}
                </Text>
                <View
                  style={{
                    width: 12,
                    height: 2,
                    borderRadius: 1,
                    marginTop: 2,
                    backgroundColor: today ? colors.primary : 'transparent',
                  }}
                />
              </View>
            ))}
          </View>
        </Card>
      </Pressable>
    </View>
  );
}
