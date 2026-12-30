import { useMemo, useState } from 'react';
import { useTravel } from '../components/Motion';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AdaptiveText as Text } from '../components/AdaptiveText';
import { Card } from '../components/common';
import { useAppData } from '../hooks/useAppData';
import type { useCurrencyData } from '../hooks/useCurrencyInfo';
import { colors, spacing, typography } from '../theme';
import { todayLocal } from '../utils/date';
import { weekRange, weekReader, type WeekMode } from './week';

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
  const [mode, setMode] = useState<WeekMode>('rolling');
  const rolling = mode === 'rolling';
  const flip = useTravel(rolling ? 0 : 1, 440);
  const weeks = useMemo(() => {
    try {
      const read = weekReader(transactions, currency, start, currentDateKey);
      return {
        rolling: read(currentDateKey, 'rolling'),
        calendar: read(currentDateKey, 'calendar'),
      };
    } catch {
      return null;
    }
  }, [transactions, currency, start, currentDateKey]);
  if (!weeks) return <Text>Weekly spending unavailable</Text>;
  const week = weeks[mode];
  const labels = { rolling: 'Last 7 days', calendar: 'This week' };
  const modes = ['rolling', 'calendar'] as const;
  // Both faces use the same native clock. A second tap reverses from the
  // current angle, without timers or a midpoint change of ledger data.
  const face = (calendar: boolean, header: boolean) => {
    const t = calendar ? flip : Animated.subtract(1, flip);
    const sign = calendar ? 1 : -1;
    return {
      opacity: t.interpolate({
        inputRange: [0, 0.46, 0.66, 1],
        outputRange: [0, 0, 1, 1],
      }),
      transform: [
        { perspective: 900 },
        {
          rotateX: t.interpolate({
            inputRange: [0, 0.46, 1],
            outputRange: [
              sign * 90 + 'deg',
              sign * (header ? 90 : 25) + 'deg',
              '0deg',
            ],
          }),
        },
        {
          translateY: t.interpolate({
            inputRange: [0, 1],
            outputRange: [sign * (header ? 12 : 24), 0],
          }),
        },
      ],
    };
  };
  return (
    <Card
      style={{
        flexGrow: 1,
        marginTop: spacing.md,
        paddingTop: spacing.xs,
        overflow: 'hidden',
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={'Show ' + labels[rolling ? 'calendar' : 'rolling']}
        onPress={() =>
          setMode((old) => (old === 'rolling' ? 'calendar' : 'rolling'))
        }
      >
        {modes.map((key) => (
          <Animated.View
            pointerEvents="none"
            key={key}
            style={[
              styles.heading,
              key === 'calendar' && StyleSheet.absoluteFill,
              face(key === 'calendar', true),
            ]}
          >
            <Text
              adjustsFontSizeToFit
              numberOfLines={1}
              style={{
                flex: 1,
                fontSize: typography.section,
                fontWeight: '600',
              }}
            >
              {labels[key]}
            </Text>
            <View style={styles.switch}>
              {key === 'calendar' && (
                <Ionicons name="arrow-back" size={17} color={colors.primary} />
              )}
              <Text
                style={{
                  color: colors.primary,
                  fontSize: typography.caption,
                  fontWeight: '500',
                }}
              >
                {labels[key === 'rolling' ? 'calendar' : 'rolling']}
              </Text>
              {key === 'rolling' && (
                <Ionicons
                  name="arrow-forward"
                  size={17}
                  color={colors.primary}
                />
              )}
            </View>
          </Animated.View>
        ))}
      </Pressable>
      <Pressable
        style={{ flexGrow: 1 }}
        accessibilityRole="button"
        accessibilityHint="Open activity for these dates"
        accessibilityLabel={[
          labels[mode],
          week.total,
          week.comparison,
          ...week.days.map((day) => day.description),
        ].join('. ')}
        onPress={() =>
          navigation.navigate('RangeActivity', {
            ...weekRange(currentDateKey, start, mode),
            currency,
          })
        }
      >
        {modes.map((key) => (
          <Animated.View
            key={key}
            pointerEvents="none"
            importantForAccessibility="no-hide-descendants"
            style={[
              { flexGrow: 1 },
              key === 'calendar' && StyleSheet.absoluteFill,
              face(key === 'calendar', false),
            ]}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{ fontSize: typography.amount, fontWeight: '600' }}
            >
              {weeks[key].total}
            </Text>
            <Text
              style={{
                color: colors.primary,
                fontWeight: '500',
                fontSize: typography.caption,
                marginTop: 4,
              }}
            >
              {weeks[key].comparison}
            </Text>
            <View style={[styles.row, { marginTop: spacing.md }]}>
              {weeks[key].days.map(({ stamp, value, fraction, today }) => (
                <View key={stamp} style={styles.column}>
                  <Text
                    {...fitted}
                    style={[
                      styles.cell,
                      {
                        color:
                          fraction < 0
                            ? colors.negative
                            : today
                              ? colors.primary
                              : colors.text,
                        fontWeight: '600',
                        fontSize: 13,
                        lineHeight: 18,
                      },
                    ]}
                  >
                    {value}
                  </Text>
                </View>
              ))}
            </View>
            <Animated.View
              style={[
                styles.plot,
                {
                  transformOrigin: 'center bottom',
                  transform: [
                    {
                      scaleY: flip.interpolate({
                        inputRange: [0, 0.5, 1],
                        outputRange: [1, 0.22, 1],
                      }),
                    },
                  ],
                },
              ]}
            >
              <View style={[StyleSheet.absoluteFill, styles.row]}>
                {weeks[key].days.map(({ stamp, fraction, today }) => (
                  <View
                    key={stamp}
                    style={[styles.column, { justifyContent: 'flex-end' }]}
                  >
                    <View
                      style={{
                        width: '68%',
                        maxWidth: 48,
                        height: fraction
                          ? `${Math.min(1, Math.abs(fraction)) * 100}%`
                          : 2,
                        minHeight: 2,
                        borderRadius: 3,
                        borderTopLeftRadius: 6,
                        borderTopRightRadius: 6,
                        backgroundColor:
                          fraction < 0
                            ? colors.negative
                            : !fraction
                              ? colors.border
                              : today
                                ? colors.primary
                                : colors.secondary,
                      }}
                    />
                  </View>
                ))}
              </View>
            </Animated.View>
            <View style={styles.row}>
              {weeks[key].days.map(({ label, stamp, today }) => (
                <View key={stamp} style={styles.column}>
                  <Text
                    {...fitted}
                    style={[
                      styles.cell,
                      {
                        color: today ? colors.primary : colors.text,
                        fontSize: 13,
                        fontWeight: today ? '600' : '500',
                      },
                    ]}
                  >
                    {label}
                  </Text>
                  <Text
                    {...fitted}
                    style={[
                      styles.cell,
                      {
                        color: today ? colors.primary : colors.muted,
                        fontSize: 11,
                        marginTop: 2,
                      },
                    ]}
                  >
                    {stamp}
                  </Text>
                  <View
                    style={[
                      styles.mark,
                      {
                        backgroundColor: today ? colors.primary : 'transparent',
                      },
                    ]}
                  />
                </View>
              ))}
            </View>
          </Animated.View>
        ))}
      </Pressable>
    </Card>
  );
}

const fitted = {
  adjustsFontSizeToFit: true,
  numberOfLines: 1,
  maxFontSizeMultiplier: 1.2,
};
const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  switch: {
    flexDirection: 'row',
    minHeight: 48,
    alignItems: 'center',
    gap: spacing.xs,
  },
  row: { flexDirection: 'row', alignItems: 'stretch' },
  column: { flex: 1, alignItems: 'center' },
  cell: { width: '100%', textAlign: 'center', paddingHorizontal: 1 },
  plot: {
    minHeight: 48,
    flexGrow: 1,
    marginVertical: spacing.sm,
    overflow: 'hidden',
  },
  mark: { width: 14, height: 2, borderRadius: 1, marginTop: 4 },
});
