import { themedStyles , colors, spacing } from '../theme';
import { AdaptiveText as Text } from './AdaptiveText';
import { View, StyleSheet } from 'react-native';
import { calculateSharedBill, type Contribution } from '../services/split/SharedBillCalculation';
import { type SplitMethod, type SplitParticipantInput } from '../services/split/SplitService';
import { moneyToMinorUnits } from '../utils/money';
import { ListRow, MoneyText } from './common';
import { LabelWithInfo } from './InfoTip';

export type SharedBillResult = ReturnType<typeof calculateSharedBill>;
export function billPositionText(net: number, fmt: (amount: number) => string) {
  return net < 0 ? `You will owe ${fmt(-net)}.` : net > 0 ? `You should receive ${fmt(net)}.` : 'You are settled for this bill.';
}

/** Presentation only: all shares, common amounts, positions and routes are canonical output. */
export function SharedBillSummary({ result, totalMinor, payers, participants, method, values, label, fmt, accountName, historical = false, collector }: {
  result: SharedBillResult; totalMinor: number; payers: Contribution[]; participants: SplitParticipantInput[];
  method: SplitMethod; values: Record<string, string>; label: (id: string) => string; fmt: (amount: number) => string;
  accountName?: string; historical?: boolean; collector?: string;
}) {
  return <View style={styles.sections}>
    {!historical ? <><Text style={styles.heading}>Full bill</Text><Text style={{ color: colors.text }}>{fmt(totalMinor)}</Text></> : null}
    <Text style={styles.heading}>{historical ? 'Your part' : 'Your effect'}</Text>
    <Text style={{ color: colors.text }}>{historical ? 'You paid' : 'You pay now'}: {fmt(result.userPaidMinor)}{result.userPaidMinor > 0 ? ` from ${accountName ?? 'choose an account'}` : ''}</Text>
    <Text style={{ color: colors.text }}>{historical ? 'Your final share' : 'Your personal expense'}: {fmt(result.userShareMinor)}</Text>
    <Text style={{ color: colors.text }}>Your position after this bill</Text><Text style={{ color: colors.text }}>{billPositionText(result.userNetMinor, fmt)}</Text>
    <Text style={styles.heading}>Who paid</Text>
    {payers.map(payer => <Text key={payer.identity} style={{ color: colors.text }}>{label(payer.identity)} — {fmt(payer.paidMinor)}</Text>)}
    <Text style={styles.heading}>Final shares</Text>
    {result.shares.map((share, index) => <View key={participants[index].key}>
      {historical ? <ListRow title={share.isSelf ? 'You' : share.name} right={<MoneyText amount={share.shareMinor} />} /> : <Text style={{ color: colors.text }}>{share.isSelf ? 'You' : share.name} — {fmt(share.shareMinor)}</Text>}
      {method === 'Exact' && result.commonAllocations.some(amount => amount > 0) ? <Text style={styles.muted}>Individual {fmt(moneyToMinorUnits(values[participants[index].key]))} | Common {fmt(result.commonAllocations[index])} | Total {fmt(share.shareMinor)}</Text> : null}
    </View>)}
    <LabelWithInfo label={historical ? 'Settlement plan' : 'Suggested settlement'} info={historical ? 'Who should pay whom on the original bill. Later payments and confirmed offsets are shown in Group settlements. This plan does not record a payment.' : 'Who should pay whom. This plan does not record a payment.'} textStyle={styles.heading} />
    {collector ? <Text style={styles.muted}>{collector === 'SELF' ? 'You collect' : `${label(collector)} collects`} from everyone who owes and {collector === 'SELF' ? 'pay' : 'pays'} back everyone who paid extra.</Text> : null}
    {result.routes.length ? result.routes.map((route, index) => <Text key={`${route.from}:${route.to}:${index}`} style={{ color: colors.text }}>{label(route.from)} {route.from === 'SELF' ? 'pay' : 'pays'} {label(route.to)} — {fmt(route.amountMinor)}</Text>) : <Text style={{ color: colors.text }}>No payment is needed for this bill.</Text>}
  </View>;
}

const styles = themedStyles(() => StyleSheet.create({
  sections: { gap: spacing.xs },
  heading: { color: colors.text, fontWeight: '600', fontSize: 16, marginTop: spacing.sm },
  muted: { color: colors.muted },
}));
