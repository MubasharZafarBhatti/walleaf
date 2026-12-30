import { useMemo } from 'react';
import { Pressable, View } from 'react-native';
import { AdaptiveText as Text } from '../components/AdaptiveText';
import { Card, SectionHeader } from '../components/common';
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
    <View>
      <SectionHeader title="This week" />
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Open this week’s activity"
        accessibilityLabel={[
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
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={{
              fontSize: typography.amount,
              fontWeight: '800',
              color: colors.text,
            }}
          >
            {week.total}
          </Text>
          <Text style={{ color: colors.primary, fontWeight: '600' }}>
            {week.comparison}
          </Text>
          <View style={{ flexDirection: 'row', marginTop: spacing.lg }}>
            {week.days.map(({ label, fraction }, i) => (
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
                      borderRadius: 7,
                      backgroundColor:
                        fraction < 0
                          ? colors.negative
                          : fraction
                            ? colors.positive
                            : colors.border,
                    }}
                  />
                </View>
                <Text style={{ color: colors.muted, marginTop: spacing.xs }}>
                  {label}
                </Text>
              </View>
            ))}
          </View>
        </Card>
      </Pressable>
    </View>
  );
}
