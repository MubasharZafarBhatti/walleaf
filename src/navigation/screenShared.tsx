import {
  themedStyles,
  tones,
  colors,
  elevation,
  radius,
  spacing,
} from '../theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StyleSheet } from 'react-native';
import { useAppDialog } from '../components/dialogs/AppDialogProvider';
import { SelectField } from '../components/forms';
import { useMoney } from '../components/CurrencyView';

type AlertAction = {
  text: string;
  onPress?: () => void | Promise<void>;
  style?: 'cancel' | 'destructive' | 'default';
};

export const weekStartRows = [
  ['SUNDAY', 'Sunday'],
  ['MONDAY', 'Monday'],
  ['TUESDAY', 'Tuesday'],
  ['WEDNESDAY', 'Wednesday'],
  ['THURSDAY', 'Thursday'],
  ['FRIDAY', 'Friday'],
  ['SATURDAY', 'Saturday'],
];

export function useThemedAlert() {
  const { showDialog } = useAppDialog();
  return (title: string, message?: string, actions?: AlertAction[]) => {
    showDialog({
      title,
      message,
      actions: actions?.map((action, index) => ({
        text: action.text,
        onPress: action.onPress,
        variant:
          action.style === 'destructive'
            ? 'destructive'
            : index === actions.length - 1 && action.style !== 'cancel'
              ? 'primary'
              : 'secondary',
      })),
    });
  };
}

/** Formats in the screen's currency (see CurrencyProvider), or in the currency given. */
export function useMoneyFormat() {
  return useMoney();
}

export function SettingSelectRow({
  title,
  value,
  rows,
  onSelect,
  info,
}: {
  title: string;
  value: string;
  rows: string[][];
  onSelect: (value: string) => void;
  info?: string;
}) {
  const selectedLabel = rows.find(([id]) => id === value)?.[1] ?? value;
  return (
    <SelectField
      label={title}
      info={info}
      value={selectedLabel}
      rows={rows}
      onSelect={onSelect}
    />
  );
}

/** On full-screen (stack) lists the + button must also clear Android's gesture bar / 3-button navigation. */
export function useStackFabStyle() {
  const insets = useSafeAreaInsets();
  return [styles.fab, { bottom: 28 + insets.bottom }];
}

export const styles = themedStyles(() =>
  StyleSheet.create({
    appRoot: { flex: 1 },
    resumeNotice: {
      position: 'absolute',
      left: spacing.md,
      right: spacing.md,
      bottom: 76,
      padding: spacing.md,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.negative,
      backgroundColor: colors.surface,
    },
    resumeNoticeText: {
      color: colors.negative,
      fontWeight: '700',
      marginBottom: spacing.sm,
    },
    muted: { color: colors.muted, fontSize: 14, marginBottom: spacing.md },
    planMonthNav: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.md,
    },
    planMonthButton: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 22,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    planMonthButtonDisabled: { opacity: 0.45 },
    planMonthTitle: {
      flex: 1,
      alignItems: 'center',
      paddingHorizontal: spacing.sm,
    },
    homeGreetingSubtitle: { color: colors.muted, marginBottom: spacing.sm },
    summaryCaption: { color: tones.onPrimaryContainer, fontSize: 14 },
    summaryTarget: {
      minHeight: 44,
      maxWidth: '100%',
      gap: 2,
      justifyContent: 'center',
    },
    homeActionPair: { minHeight: 48, flexDirection: 'row', gap: 8 },
    setupIntro: { marginBottom: spacing.sm },
    setupSection: { marginTop: spacing.md },
    setupTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
    setupHelper: {
      color: colors.muted,
      fontSize: 14,
      lineHeight: 20,
      marginTop: spacing.xs,
      marginBottom: spacing.sm,
    },
    rowBetween: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
    },
    rowBetweenFull: {
      width: '100%',
      marginTop: spacing.lg,
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    quick: {
      flexDirection: 'row',
      gap: spacing.md,
      marginVertical: spacing.md,
      flexWrap: 'wrap',
    },
    personActionRow: {
      flexDirection: 'row',
      gap: spacing.sm,
      marginVertical: spacing.xs,
    },
    personActionCell: { flex: 1, minWidth: 0 },
    filterLine: {
      flexDirection: 'row',
      gap: spacing.sm,
      marginBottom: spacing.sm,
    },
    filterTag: {
      flex: 1,
      minHeight: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      borderColor: colors.border,
      borderWidth: 1,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.xs,
    },
    filterTagActive: {
      borderColor: colors.primary,
    },
    filterTagText: {
      color: colors.text,
      fontSize: 12,
      fontWeight: '700',
      textAlign: 'center',
    },
    homeActions: {
      flexDirection: 'row',
      gap: spacing.sm,
      marginBottom: spacing.sm,
    },
    homeActionOuter: {
      flex: 1,
      borderRadius: radius.md,
      backgroundColor: colors.background,
    },
    homeActionAdd: {
      minHeight: 64,
      gap: 4,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.md,
      backgroundColor: colors.primary,
    },
    homeActionAddText: {
      color: colors.surface,
      fontSize: 13,
      fontWeight: '700',
    },
    homeActionSplit: {
      minHeight: 64,
      gap: 4,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    homeActionSplitText: {
      color: colors.text,
      fontSize: 13,
      fontWeight: '600',
    },
    homeQuickTitle: {
      color: colors.text,
      fontSize: 18,
      fontWeight: '700',
    },
    currencyLink: {
      alignSelf: 'flex-start',
      paddingVertical: spacing.sm,
      marginBottom: spacing.sm,
    },
    homeActivityLink: {
      minHeight: 44,
      justifyContent: 'center',
    },
    homeActivityLinkText: {
      color: colors.primary,
      fontSize: 14,
      fontWeight: '700',
    },
    overlay: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: '#00000055',
      padding: spacing.lg,
    },
    sheet: { gap: spacing.sm },
    suggestion: { marginBottom: spacing.md },
    paidByCard: { marginBottom: spacing.md },
    paidByAfter: { color: colors.text, fontSize: 14, fontWeight: '700' },
    label: { color: colors.text, marginBottom: spacing.sm, fontWeight: '600' },
    personAddPanel: { overflow: 'hidden' },
    personAddCard: { marginBottom: spacing.md },
    peopleTab: {
      flex: 1,
      minHeight: 48,
      paddingHorizontal: spacing.xl,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    peopleTabSelected: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    peopleTabText: { color: colors.primary, fontSize: 16, fontWeight: '700' },
    peopleTabTextSelected: { color: colors.surface },
    chip: {
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
      borderRadius: 12,
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderWidth: 1,
      marginRight: spacing.sm,
    },
    chipActive: {
      backgroundColor: colors.surface,
      borderColor: colors.primary,
      borderWidth: 1.5,
    },
    sectionSmall: {
      color: colors.text,
      fontSize: 18,
      fontWeight: '700',
      marginBottom: spacing.sm,
    },
    warn: { color: colors.warning, marginTop: spacing.sm, fontWeight: '700' },
    homeOver: { color: colors.warning, fontWeight: '700' },
    avatar: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: colors.secondary,
      color: colors.surface,
      textAlign: 'center',
      textAlignVertical: 'center',
      fontSize: 22,
      fontWeight: '700',
      marginBottom: spacing.sm,
    },
    titleSmall: { color: colors.text, fontSize: 20, fontWeight: '700' },
    body: { color: colors.text, fontSize: 16, fontWeight: '600' },
    shareLine: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      borderTopColor: colors.border,
      borderTopWidth: StyleSheet.hairlineWidth,
      paddingTop: spacing.sm,
      marginTop: spacing.sm,
    },
    goalProgress: { width: 64 },
    goalPercent: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '700',
      textAlign: 'right',
      marginBottom: -spacing.sm,
    },
    // Lets the last row scroll clear of the floating + button.
    fabListPadding: { paddingBottom: 96 },
    // Material 3 FAB: 56dp rounded square, raised so it reads as the main action.
    fab: {
      position: 'absolute',
      right: 24,
      bottom: 28,
      width: 56,
      height: 56,
      borderRadius: radius.md,
      backgroundColor: colors.primary,
      ...elevation.level3,
    },
    fabInner: {
      flex: 1,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    formContent: { paddingBottom: spacing.xl },
  }),
);
