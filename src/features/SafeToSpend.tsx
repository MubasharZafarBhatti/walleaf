import { AdaptiveText as Text } from '../components/AdaptiveText';
import { useAppDialog } from '../components/dialogs/AppDialogProvider';
import { colors } from '../theme';
import { spendingEstimate } from '../services/finance/Forecast';
import { displayFullDate } from '../utils/date';
import type { useCurrencyData } from '../hooks/useCurrencyInfo';
import { useAppData } from '../hooks/useAppData';
import { usePreferences } from './device';
import { tools } from './HomeTools';

export function SafeToSpend({
  scoped,
  today,
  fmt,
  adjust,
}: {
  scoped: ReturnType<typeof useCurrencyData>;
  today: string;
  fmt: (n: number) => string;
  adjust: () => void;
}) {
  const { showDialog } = useAppDialog();
  const { accounts } = useAppData();
  const { homeTools } = usePreferences();
  function details() {
    const cfg = tools(homeTools, scoped.currency);
    const { cash, linked, savings, reserved, left, payday, result } =
      spendingEstimate(scoped, accounts, cfg, today);
    showDialog({
      title: 'Safe to spend · ' + fmt(result.safe),
      message: [
        'Until ' +
          displayFullDate(payday) +
          ' · ' +
          fmt(result.daily) +
          ' per day',
        '',
        'Available accounts  ' + fmt(cash),
        'Linked savings  − ' + fmt(linked),
        'Separate reserve  − ' + fmt(savings),
        'Unpaid bills  − ' + fmt(reserved),
        left == null
          ? 'No monthly limit'
          : 'Budget left before bills  ' + fmt(left),
        '',
        'The estimate uses the lower of cash after reserves and your remaining monthly budget, then subtracts bills due before payday once. Expected income and unscheduled debts are excluded.',
      ].join('\n'),
      actions: [
        { text: 'Close' },
        { text: 'Adjust estimate', onPress: adjust, variant: 'primary' },
      ],
    });
  }
  return (
    <Text
      accessibilityRole="button"
      onPress={details}
      style={{
        color: colors.primary,
        fontWeight: '600',
        marginLeft: 'auto',
        textAlign: 'right',
        paddingVertical: 10,
      }}
    >
      Check safe to spend ›
    </Text>
  );
}
