import { useEffect, useState, type ReactNode } from 'react';
import { BackHandler, Pressable, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import {
  device,
  preferences,
  saveOption,
  useAmountsHidden,
} from '../features/device';
import { colors, tones } from '../theme';
import { formatMoney } from '../utils/money';
import { AdaptiveText as Text } from './AdaptiveText';
import { Reveal } from './Motion';
import { MorphText, SwapIcon } from './Transitions';
import { useAppDialog } from './dialogs/AppDialogProvider';

const labels = {
  incoming: 'Owed to you',
  outgoing: 'You owe',
  net: 'Net balance',
} as const;
export type BalanceDirection = keyof typeof labels;

export function PeopleBalanceHeader({
  totals,
  currency,
  selected,
  onFilter,
  action,
  children,
}: {
  totals: Record<BalanceDirection, number>;
  currency: string;
  selected: BalanceDirection | null;
  onFilter: (direction: BalanceDirection | null) => void;
  action: ReactNode;
  children: ReactNode;
}) {
  const focused = useIsFocused();
  const hidden = useAmountsHidden();
  const { showDialog } = useAppDialog();
  const [metric, choose] = useState<BalanceDirection>(() => {
    const value = preferences().peopleMetric;
    return value === 'incoming' || value === 'outgoing' ? value : 'net';
  });
  const [expanded, expand] = useState(false);
  const open = expanded && focused && !selected;
  useEffect(() => {
    if (!focused) expand(false);
    if (!open) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      expand(false);
      return true;
    });
    return () => listener.remove();
  }, [open, focused]);
  const amount = (key: BalanceDirection) =>
    hidden ? '••••' : formatMoney(totals[key], currency);
  const color = (key: BalanceDirection) =>
    hidden || !totals[key]
      ? colors.text
      : key === 'outgoing' || totals[key] < 0
        ? colors.negative
        : colors.positive;
  const label = labels[metric] + (hidden ? '' : ' ' + amount(metric));
  return (
    <>
      <View
        style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}
      >
        <View style={{ flexGrow: 1, flexBasis: 92, minWidth: 92 }}>
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            adjustsFontSizeToFit
            style={{
              fontSize: 20,
              fontWeight: '600',
              color: colors.text,
              alignSelf: 'flex-start',
            }}
          >
            People
          </Text>
        </View>
        <Pressable
          testID="people-balance-amount"
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint={
            selected ? 'Balance filter active' : 'Filter people by this balance'
          }
          accessibilityState={{ selected: !!selected }}
          onPress={() => {
            expand(false);
            onFilter(metric);
          }}
          style={{
            flexShrink: 1,
            maxWidth: '50%',
            minHeight: 52,
            justifyContent: 'center',
            alignItems: 'center',
            paddingHorizontal: 8,
            borderRadius: 14,
            backgroundColor: selected ? tones.primaryContainer : undefined,
          }}
        >
          <MorphText
            numberOfLines={1}
            adjustsFontSizeToFit
            style={{ color: colors.muted, fontSize: 12, fontWeight: '500' }}
          >
            {labels[metric]}
          </MorphText>
          <MorphText
            adjustsFontSizeToFit
            numberOfLines={1}
            style={{ fontSize: 21, fontWeight: '700', color: color(metric) }}
          >
            {amount(metric)}
          </MorphText>
        </Pressable>
        <View
          style={{
            flexGrow: 1,
            flexBasis: 92,
            minWidth: 92,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Pressable
            testID="people-balance-toggle"
            accessibilityRole="button"
            accessibilityLabel={
              selected ? 'Clear balance filter' : 'Choose balance'
            }
            accessibilityState={{ expanded: open }}
            onPress={() => (selected ? onFilter(null) : expand(!open))}
            style={{
              height: 48,
              width: 44,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <SwapIcon
              from={open ? 'chevron-up' : 'chevron-down'}
              to="close"
              active={!!selected}
              size={16}
            />
          </Pressable>
          {action}
        </View>
      </View>
      <Reveal open={open}>
        <View
          style={{
            padding: 6,
            borderRadius: 18,
            marginBottom: 12,
            backgroundColor: colors.surface,
          }}
        >
          {(Object.keys(labels) as BalanceDirection[]).map((key) => (
            <Pressable
              key={key}
              testID={'people-filter-' + key}
              accessibilityRole="radio"
              accessibilityState={{ checked: metric === key }}
              onPress={() => {
                expand(false);
                choose(key);
                if (device)
                  void saveOption('peopleMetric', key).catch(() =>
                    showDialog({
                      title: 'Could not remember this balance',
                      message: 'You can still use it until you leave People.',
                    }),
                  );
              }}
              style={{
                minHeight: 48,
                borderRadius: 12,
                backgroundColor:
                  metric === key ? tones.primaryContainer : undefined,
                paddingHorizontal: 12,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <Text
                style={{ color: colors.text, fontSize: 15, fontWeight: '500' }}
              >
                {labels[key]}
              </Text>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={{
                  flexShrink: 1,
                  color: color(key),
                  fontSize: 16,
                  fontWeight: '600',
                }}
              >
                {amount(key)}
              </Text>
            </Pressable>
          ))}
        </View>
      </Reveal>
      {children}
    </>
  );
}
