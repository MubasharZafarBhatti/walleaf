import { Reveal } from '../components/Motion';
import { useMemo, useState } from 'react';
import { AdaptiveText as Text } from '../components/AdaptiveText';
import { FlatList, View } from 'react-native';
import { Card, EmptyState, ListRow, MoneyText, Screen, SecondaryButton, SectionHeader } from '../components/common';
import { CurrencyProvider, CurrencySwitch } from '../components/CurrencyView';
import { BackHeader, Picker } from '../components/forms';
import { useAppData } from '../hooks/useAppData';
import { useCurrencyInfo } from '../hooks/useCurrencyInfo';
import { orderCurrencies } from '../services/currency/CurrencyScope';
import { adjustmentLabels, adjustmentTotals, settlementAdjustments, type Adjustment } from '../services/insights/SettlementAdjustments';
import { colors, spacing } from '../theme';
import type { PersonEntry } from '../types/models';
import { displayFullDate, displayMonthYear } from '../utils/date';

function Breakdown({ rows }: { rows: Adjustment[] }) {
  const result = adjustmentTotals(rows);
  if (!result) return <Text accessibilityRole="alert" style={{ color: colors.negative }}>Total too large. Choose a shorter period.</Text>;
  const { totals, net } = result;
  return <Card>
    <ListRow title={net < 0 ? 'Net loss' : net > 0 ? 'Net gain' : 'Net adjustment'}
      subtitle={`${rows.length} adjusted settlement${rows.length === 1 ? '' : 's'}`}
      right={<MoneyText amount={net} type={net < 0 ? 'negative' : net > 0 ? 'positive' : 'neutral'} />} />
    {adjustmentLabels.map((kind) => <ListRow key={kind} title={kind}
      right={<MoneyText amount={totals[kind]} type={totals[kind] < 0 ? 'negative' : totals[kind] > 0 ? 'positive' : 'neutral'} />} />)}
    <Text style={{ color: colors.muted }}>Already reflected in your accounts. These differences do not count as income or spending.</Text>
  </Card>;
}

export function AdjustmentSummary({ entries, from, to, onOpen }: {
  entries: PersonEntry[]; from: string; to: string; onOpen: () => void;
}) {
  const rows = useMemo(() => settlementAdjustments(entries).filter(({ entry }) =>
    entry.occurred_on >= from && entry.occurred_on <= to), [entries, from, to]);
  return <>
    <SectionHeader title="Settlement adjustments" />
    {rows.length ? <Breakdown rows={rows} /> : <Text style={{ color: colors.muted }}>No adjusted settlements in this period.</Text>}
    <SecondaryButton title="View All Adjustments" onPress={onOpen} />
  </>;
}

export function AdjustmentHistoryScreen({ navigation, route }: any) {
  const { entries, allPeople, accounts, accountNames } = useAppData();
  const { accountCurrency, mainCurrency, currencies, viewCurrency } = useCurrencyInfo();
  const [currency, setCurrency] = useState<string>(route.params?.currency ?? viewCurrency);
  const [period, setPeriod] = useState('');
  const [person, setPerson] = useState('');
  const [account, setAccount] = useState('');
  const [kind, setKind] = useState('');
  const [expanded, setExpanded] = useState(false);
  const people = useMemo(() => new Map(allPeople.map((p) => [p.id, p.name])), [allPeople]);
  const names = useMemo(() => accountNames ?? new Map(accounts.map((a) => [a.id, a.name])), [accountNames, accounts]);
  const adjustments = useMemo(() => settlementAdjustments(entries), [entries]);
  const options = useMemo(() => {
    const codes = new Set(currencies);
    const months = new Set<string>();
    const years = new Set<string>();
    const peopleIds = new Set<string>();
    const accountIds = new Set<string>();
    const rows = adjustments.filter(({ entry }) => {
      const code = accountCurrency.get(entry.account_id) ?? mainCurrency;
      codes.add(code);
      if (code !== currency) return false;
      months.add(entry.occurred_on.slice(0, 7));
      years.add(entry.occurred_on.slice(0, 4));
      peopleIds.add(entry.person_id);
      accountIds.add(entry.account_id);
      return true;
    });
    const byName = (ids: Set<string>, labels: ReadonlyMap<string, string>) => Array.from(ids, (id) => [id, labels.get(id) ?? id])
      .sort((a, b) => a[1].localeCompare(b[1]));
    return {
      rows, codes: orderCurrencies(codes, mainCurrency),
      periods: [['', 'All time'], ...Array.from(years).sort().reverse().map((y) => [y, y]),
        ...Array.from(months).sort().reverse().map((m) => [m, displayMonthYear(m + '-01')])],
      people: [['', 'All people'], ...byName(peopleIds, people)],
      accounts: [['', 'All accounts'], ...byName(accountIds, names)],
    };
  }, [adjustments, currencies, currency, mainCurrency, accountCurrency, people, names]);
  const rows = useMemo(() => options.rows.filter((row) =>
    row.entry.occurred_on.startsWith(period) && (!person || person === row.entry.person_id) &&
    (!account || account === row.entry.account_id) && (!kind || kind === row.kind)
  ), [options, period, person, account, kind]);
  const clear = () => { setPeriod(''); setAccount(''); setPerson(''); setKind(''); };
  const active = [person, account, kind].filter(Boolean).length;
  return <Screen>
    <BackHeader title="Adjustment History" />
    <CurrencySwitch options={options.codes} value={currency} onChange={(code) => { if (code !== currency) { clear(); setCurrency(code); } }} />
    <CurrencyProvider currency={currency}>
      <FlatList
        data={rows}
        windowSize={9}
        contentContainerStyle={{ paddingBottom: spacing.xxl }}
        keyExtractor={({ entry }) => entry.id}
        ListHeaderComponent={<View>
          <Picker label="Month or year" value={period} setValue={setPeriod} rows={options.periods} />
          <SecondaryButton expanded={expanded} title={expanded ? 'Hide filters' : active ? 'Filters (' + active + ')' : 'More filters'} onPress={() => setExpanded(!expanded)} />
          <Reveal open={expanded}>
            <Picker label="Person" value={person} setValue={setPerson} rows={options.people} />
            <Picker label="Account" value={account} setValue={setAccount} rows={options.accounts} />
            <Picker label="Adjustment type" value={kind} setValue={setKind} rows={[['', 'All types'], ...adjustmentLabels.map((label) => [label, label])]} />
          </Reveal>
          {active || period ? <SecondaryButton title="Clear filters" onPress={clear} /> : null}
          {rows.length ? <><Breakdown rows={rows} /><SectionHeader title="Settlements" /></> : null}
        </View>}
        ListEmptyComponent={<EmptyState title={active || period ? 'No matches for these filters.' : 'No adjustments in this currency.'}
          subtitle={active || period ? 'Clear the filters to see all settlements with adjustments.' : 'Settle a different amount in full to see the difference here.'} />}
        renderItem={({ item: { entry, kind: label, change } }) => <ListRow card
          title={people.get(entry.person_id) ?? 'Person'}
          subtitle={label + ' · ' + displayFullDate(entry.occurred_on) + ' · ' + (names.get(entry.account_id) ?? 'Account')}
          right={<MoneyText amount={change} type={change < 0 ? 'negative' : 'positive'} />}
          onPress={() => navigation.navigate('ActivityDetail', { kind: 'person', sourceId: entry.id })} />}
      />
    </CurrencyProvider>
  </Screen>;
}
