import { useAmountsHidden } from '../features/device';
import { themedStyles, tones, colors, radius, spacing } from '../theme';
import { Ionicons } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import { AdaptiveText as Text } from './AdaptiveText';
import {
  Animated,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';

export function personHistoryLayout(
  body: number,
  summary: number,
  controls: number,
  fontScale = 1,
) {
  const compact = Math.max(64, 44 + 22 * fontScale);
  const distance = Math.max(0, summary - spacing.sm - compact);
  // The list viewport never changes while scrolling. Plain minimum content room
  // permits deliberate collapse even with empty history, without fake entries.
  return {
    collapsible: body > 0 && summary > 0 && controls > 0 && distance > 0,
    distance,
    minContentHeight: body + distance + 1,
  };
}

export function personSnapOffset(
  offset: number,
  distance: number,
): number | null {
  if (distance <= 0 || offset >= distance) return null;
  return offset < distance / 2 ? 0 : distance;
}

export function PersonSummary({
  name,
  note,
  balance,
  amount,
  given,
  received,
  archived,
  disabled,
  onArchive,
  onEdit,
  onExpandedHeight,
  scroll,
  collapsible,
  collapsed = false,
  interactive = true,
}: {
  name: string;
  note?: string | null;
  balance: number;
  amount: string;
  given: string;
  received: string;
  archived: boolean;
  disabled: boolean;
  onArchive: () => void;
  onEdit: () => void;
  onExpand: () => void;
  onExpandedHeight: (height: number) => void;
  scroll: Animated.Value;
  collapsible: boolean;
  collapsed?: boolean;
  interactive?: boolean;
}) {
  const [height, setHeight] = useState(0);
  const measuredHeight = useRef(0);
  const hidden = useAmountsHidden();
  const { fontScale } = useWindowDimensions();
  const compact = Math.max(64, 44 + 22 * fontScale);
  const distance = collapsible ? Math.max(0, height - compact) : 0;
  const move = (from: number, to: number) =>
    scroll.interpolate({
      inputRange: [0, Math.max(1, distance)],
      outputRange: [from, distance ? to : from],
      extrapolate: 'clamp',
    });
  const color =
    balance > 0 ? colors.positive : balance < 0 ? colors.negative : colors.text;
  const backgroundColor =
    balance > 0
      ? tones.positiveContainer
      : balance < 0
        ? tones.negativeContainer
        : colors.surface;
  const relationship =
    balance > 0 ? 'They owe you' : balance < 0 ? 'You owe them' : 'Settled';
  const rowHeight = compact + 26;
  const extras = {
    opacity: scroll.interpolate({
      inputRange: [0, Math.max(1, distance * 0.68)],
      outputRange: [1, distance ? 0 : 1],
      extrapolate: 'clamp',
    }),
    transform: [
      { translateY: move(0, -distance * 0.65) },
      { scale: move(1, 0.87) },
    ],
  };
  // Keep one measured header above the list. Only transforms follow the native
  // scroll value, so a change in text size never changes the scroll range mid-drag.
  return (
    <View pointerEvents="box-none" style={styles.layer}>
      <View
        pointerEvents="box-none"
        style={styles.clip}
        onLayout={({ nativeEvent: { layout } }) => {
          if (
            layout.height > 0 &&
            Math.abs(layout.height - measuredHeight.current) > 0.5
          ) {
            measuredHeight.current = layout.height;
            setHeight(layout.height);
            onExpandedHeight(layout.height + spacing.sm);
          }
        }}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor,
              borderRadius: radius.lg,
              transform: [{ translateY: move(0, -distance) }],
            },
          ]}
        />
        <Animated.View
          pointerEvents="none"
          style={[
            styles.row,
            { height: rowHeight, transform: [{ translateY: move(0, -13) }] },
          ]}
        >
          <Animated.Text
            style={[
              styles.avatar,
              {
                transform: [
                  { scale: move(1, 0.8) },
                  { translateX: move(0, -4) },
                ],
              },
            ]}
          >
            {name[0]?.toUpperCase()}
          </Animated.Text>
          <Animated.View
            style={{
              flex: 1,
              transformOrigin: 'left center',
              transform: [
                { translateX: move(0, -7) },
                { scale: move(1, 0.85) },
              ],
            }}
          >
            <Text style={styles.name} numberOfLines={1} adjustsFontSizeToFit>
              {name}
            </Text>
            <Text
              style={styles.relationship}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {relationship}
            </Text>
          </Animated.View>
          <Animated.Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[
              styles.amount,
              {
                color,
                transformOrigin: 'right center',
                transform: [{ scale: move(1, 0.78) }],
              },
            ]}
          >
            {hidden ? '\u2022\u2022\u2022\u2022' : amount}
          </Animated.Text>
        </Animated.View>
        <Animated.View
          style={[styles.details, extras]}
          pointerEvents={interactive && !collapsed ? 'box-none' : 'none'}
          accessibilityElementsHidden={collapsed}
          importantForAccessibility={collapsed ? 'no-hide-descendants' : 'auto'}
        >
          {note ? <Text style={styles.note}>{note}</Text> : null}
          <View style={styles.totals} pointerEvents="box-none">
            <View style={{ flex: 1 }}>
              <Text style={styles.relationship}>Total given</Text>
              <Text style={styles.total}>{given}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.relationship}>Total received</Text>
              <Text style={styles.total}>{received}</Text>
            </View>
            {!archived && (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Edit Person"
                  disabled={disabled}
                  onPress={onEdit}
                  style={styles.icon}
                >
                  <Ionicons
                    name="pencil-outline"
                    size={19}
                    color={colors.primary}
                  />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Remove from People"
                  disabled={disabled}
                  onPress={onArchive}
                  style={styles.icon}
                >
                  <Ionicons
                    name="person-remove-outline"
                    size={19}
                    color={colors.primary}
                  />
                </Pressable>
              </>
            )}
          </View>
        </Animated.View>
      </View>
    </View>
  );
}

// An accessible tap target and opaque mask under the header, never a second copy of its text.
export function PersonCapsule({
  name,
  balance,
  amount,
  collapsed,
  interactive,
  onExpand,
}: {
  name: string;
  balance: number;
  amount: string;
  distance: number;
  collapsed: boolean;
  interactive: boolean;
  onExpand: () => void;
}) {
  const hidden = useAmountsHidden();
  const { fontScale } = useWindowDimensions();
  return (
    <View
      pointerEvents={interactive && collapsed ? 'auto' : 'none'}
      accessibilityElementsHidden={!collapsed}
      importantForAccessibility={collapsed ? 'auto' : 'no-hide-descendants'}
      testID="person-summary-backdrop"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        top: 0,
        height: Math.max(64, 44 + 22 * fontScale),
        backgroundColor: colors.background,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Expand ${name} summary`}
        accessibilityHint={
          hidden
            ? undefined
            : `${balance > 0 ? 'They owe you' : balance < 0 ? 'You owe them' : 'Settled'}: ${amount}`
        }
        onPress={onExpand}
        style={{ flex: 1 }}
      />
    </View>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    layer: { position: 'absolute', top: 0, left: 0, right: 0 },
    clip: { overflow: 'hidden', borderRadius: radius.lg },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.md,
      gap: spacing.sm,
    },
    details: { paddingHorizontal: spacing.md, paddingBottom: spacing.md },
    totals: {
      flexDirection: 'row',
      gap: spacing.xs,
      alignItems: 'center',
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      paddingTop: spacing.sm,
    },
    icon: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatar: {
      width: 40,
      height: 40,
      borderRadius: 20,
      textAlign: 'center',
      lineHeight: 40,
      backgroundColor: colors.surface,
      color: colors.primary,
      fontSize: 20,
      fontWeight: '600',
    },
    name: { fontSize: 20, fontWeight: '600', color: colors.text },
    relationship: { fontSize: 13, color: colors.muted },
    amount: { maxWidth: '44%', fontSize: 23, fontWeight: '600' },
    note: { fontSize: 14, color: colors.text, paddingBottom: spacing.sm },
    total: { color: colors.text, fontWeight: '600' },
  }),
);
