import {
  PeopleBalanceHeader,
  directions,
  type BalanceDirection,
  type BalanceGroup,
} from '../components/PeopleBalanceHeader';
import { Reveal } from '../components/Motion';
import {
  SaveIssues,
  BackHeader,
  FormScreen,
  Picker,
  SelectField,
} from '../components/forms';
import { AdaptiveText as Text } from '../components/AdaptiveText';
import {
  BalancePreview,
  HistoryRow,
  runningBalances,
} from '../features/History';
import { colors, spacing } from '../theme';
import { motionAllowed } from '../features/device';
import { Ionicons } from '@expo/vector-icons';
import {
  PersonCapsule,
  PersonSummary,
  personHistoryLayout,
  personSnapOffset,
} from '../components/PersonSummary';
import { changedName, validMoneyInput } from '../utils/formValidation';
import { type IconTone } from '../utils/icons';
import {
  Animated,
  Easing,
  FlatList,
  Keyboard,
  Pressable,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Card,
  EmptyState,
  ListRow,
  MoneyText,
  PrimaryButton,
  Screen,
  SecondaryButton,
  SectionHeader,
  TextField,
} from '../components/common';
import { useAppDialog } from '../components/dialogs/AppDialogProvider';
import { useAppData } from '../hooks/useAppData';
import { useCurrencyInfo } from '../hooks/useCurrencyInfo';
import {
  CurrencySwitch,
  useAccountLabel,
  useMoneyLabel,
} from '../components/CurrencyView';
import { orderCurrencies } from '../services/currency/CurrencyScope';
import { useSubmitGuard } from '../hooks/useSubmitGuard';
import { useDirtyForm } from '../hooks/useDirtyForm';
import { useConfirmOutflow } from '../hooks/useConfirmOutflow';
import { GroupListPanel } from './GroupScreens';
import { PressableScale } from '../components/PressableScale';
import {
  dateKeyToInputDate,
  displayMonthYear,
  inputDateToDateKey,
} from '../utils/date';
import { moneyToMinorUnits } from '../utils/money';
import { defaultAccountId } from '../services/accounts/AccountService';
import {
  balanceStatus,
  buildBalanceCrossingMessage,
  detectBalanceCrossing,
  peopleActionLabel,
  peopleEntryDisplayLabel,
  settlementSummary,
  personEntryDelta,
  resolvePeopleAction,
  type VisiblePeopleAction,
} from '../services/people/PeopleBalanceService';
import {
  PersonArchiveError,
  archivePerson,
  recordPeopleAction,
  renamePerson,
  restorePerson,
  updatePersonEntry,
} from '../services/people/PersonService';
import type { Person, PersonEntry } from '../types/models';
import { useThemedAlert, useMoneyFormat, styles } from './screenShared';

/** A row's tone and wording when a person may have balances in several currencies. */
function peopleTone(balances: Person['balances']): IconTone {
  if (!balances?.length) return 'neutral';
  if (balances.every((balance) => balance.amountMinor > 0)) return 'positive';
  if (balances.every((balance) => balance.amountMinor < 0)) return 'negative';
  return 'neutral';
}

/** A person's non-zero balances, main currency first (older data without them: the main balance). */
function balancesOf(
  person: Pick<Person, 'balances' | 'balance_minor'>,
  mainCurrency: string,
): NonNullable<Person['balances']> {
  return (
    person.balances?.filter((b) => b.amountMinor !== 0) ??
    (person.balance_minor
      ? [{ currency: mainCurrency, amountMinor: person.balance_minor }]
      : [])
  );
}

function peopleRelationship(balances: Person['balances']): string {
  if (!balances?.length) return 'Settled';
  if (balances.every((balance) => balance.amountMinor > 0))
    return 'They owe you';
  if (balances.every((balance) => balance.amountMinor < 0))
    return 'You owe them';
  return 'Balances in both directions';
}

export function PeopleScreen({ navigation, route }: any) {
  const { people, allPeople, db, repo, refresh } = useAppData();
  const { mainCurrency, viewCurrency } = useCurrencyInfo();
  const alert = useThemedAlert();
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [personPanelMounted, setPersonPanelMounted] = useState(false);
  const [mode, setMode] = useState<'People' | 'Groups'>('People');
  const [name, setName] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [personPanelProgress] = useState(() => new Animated.Value(0));
  const personNameInput = useRef<TextInput>(null);
  const form = useSubmitGuard(refresh);
  const pendingAction = route?.params?.action as
    VisiblePeopleAction | undefined;
  const dirty = useDirtyForm(adding && !!name.trim(), form.isSaving);
  function animatePersonPanel(open: boolean, onFinished?: () => void) {
    personPanelProgress.stopAnimation();
    Animated.timing(personPanelProgress, {
      toValue: open ? 1 : 0,
      duration: !motionAllowed() ? 0 : 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start(({ finished }) => {
      if (finished) onFinished?.();
    });
  }
  function openPersonPanel() {
    setPersonPanelMounted(true);
    setAdding(true);
    animatePersonPanel(true);
  }
  function resetPerson() {
    Keyboard.dismiss();
    personNameInput.current?.blur();
    setName('');
    setAdding(false);
    animatePersonPanel(false, () => setPersonPanelMounted(false));
  }
  const add = () =>
    form.submit(async () => {
      const cleanName = name.trim();
      if (!db || !cleanName)
        return alert('Name required', 'Enter a person name.');
      const duplicate = allPeople.find(
        (p) => p.name.trim().toLowerCase() === cleanName.toLowerCase(),
      );
      if (duplicate)
        return alert(
          'Person already exists',
          duplicate.is_archived
            ? 'This name belongs to an archived person. Restore that person to use the same identity and history.'
            : `${cleanName} is already in your people list.`,
        );
      await repo.savePerson(db, cleanName);
      await form.saved('Person saved', resetPerson);
    });
  const [filter, setFilter] = useState<BalanceDirection | null>(null);
  const showBalances = mode === 'People' && !adding && !pendingAction;
  const summary = useMemo(() => {
    const totals: Record<BalanceDirection, BalanceGroup> = {
      incoming: { direction: 'incoming', total: 0, members: [] },
      outgoing: { direction: 'outgoing', total: 0, members: [] },
    };
    const amounts = new Map<string, number>();
    for (const person of people) {
      if (person.is_archived) continue;
      const value = balancesOf(person, mainCurrency).find(
        (b) => b.currency === viewCurrency,
      )?.amountMinor;
      if (!value) continue;
      amounts.set(person.id, value);
      const group = value > 0 ? totals.incoming : totals.outgoing;
      group.members.push({ name: person.name, amount: Math.abs(value) });
      group.total += Math.abs(value);
    }
    const groups = Object.values(totals).filter((g) => g.total > 0);
    for (const group of groups)
      group.members.sort(
        (a, b) => b.amount - a.amount || a.name.localeCompare(b.name),
      );
    return { groups, amounts };
  }, [people, mainCurrency, viewCurrency]);
  const activeFilter =
    showBalances && summary.groups.some((g) => g.direction === filter)
      ? filter
      : null;
  useEffect(() => {
    setFilter(null);
  }, [viewCurrency, showBalances]);
  useEffect(() => {
    if (!activeFilter) setFilter(null);
  }, [activeFilter]);
  const source =
    showArchived && !pendingAction && !activeFilter ? allPeople : people;
  const search = query.trim().toLowerCase();
  const rows = useMemo(() => {
    const visible = [];
    for (const person of source) {
      if (person.is_archived && !showArchived) continue;
      if (!person.name.toLowerCase().includes(search)) continue;
      if (!activeFilter) {
        visible.push({ ...person, balances: balancesOf(person, mainCurrency) });
        continue;
      }
      // Restrict mixed-currency contacts to the amount in this total.
      const value = summary.amounts.get(person.id);
      if (!value || (activeFilter === 'incoming' ? value < 0 : value > 0))
        continue;
      visible.push({
        ...person,
        balances: [{ currency: viewCurrency, amountMinor: value }],
      });
    }
    return visible.sort(
      (a, b) =>
        Number(!!b.balances.length) - Number(!!a.balances.length) ||
        a.name.localeCompare(b.name),
    );
  }, [
    activeFilter,
    source,
    mainCurrency,
    viewCurrency,
    search,
    showArchived,
    summary,
  ]);
  return (
    <Screen>
      <PeopleBalanceHeader
        groups={showBalances ? summary.groups : []}
        currency={viewCurrency}
        selected={activeFilter}
        onFilter={(next) => {
          setQuery('');
          setFilter(next);
        }}
      >
        <View style={styles.quick}>
          {(['People', 'Groups'] as const).map((tab) => (
            <Pressable
              key={tab}
              accessibilityRole="tab"
              accessibilityState={{ selected: mode === tab }}
              onPress={() =>
                tab !== mode &&
                dirty.discard(() => {
                  resetPerson();
                  setMode(tab);
                })
              }
              style={[
                styles.peopleTab,
                mode === tab && styles.peopleTabSelected,
              ]}
            >
              <Text
                style={[
                  styles.peopleTabText,
                  mode === tab && styles.peopleTabTextSelected,
                ]}
              >
                {tab}
              </Text>
            </Pressable>
          ))}
        </View>
        {showBalances && <CurrencySwitch />}
        <Reveal open={!!activeFilter} origin="right">
          {activeFilter && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear balance filter"
              onPress={() => setFilter(null)}
              style={{
                minHeight: 44,
                marginBottom: 8,
                paddingHorizontal: 14,
                borderRadius: 14,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: colors.surface,
              }}
            >
              <Text style={{ fontWeight: '600' }}>
                {directions[activeFilter]}
              </Text>
              <Text style={{ color: colors.primary }}>Clear ×</Text>
            </Pressable>
          )}
        </Reveal>
        {personPanelMounted ? (
          <Animated.View
            accessibilityLabel="Add person panel"
            pointerEvents={adding ? 'auto' : 'none'}
            style={[
              styles.personAddPanel,
              {
                maxHeight: personPanelProgress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, 180],
                }),
                opacity: personPanelProgress,
                transform: [
                  {
                    translateY: personPanelProgress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [-8, 0],
                    }),
                  },
                ],
              },
            ]}
          >
            <Card style={styles.personAddCard}>
              <TextField
                ref={personNameInput}
                label={mode === 'People' ? 'Person name' : 'Group name'}
                placeholder={mode === 'People' ? 'Name' : 'Murree Trip'}
                value={name}
                onChangeText={setName}
                autoFocus
              />
              <PrimaryButton
                title="Save Person"
                onPress={add}
                saving={form.saving}
                disabled={!name.trim()}
              />
            </Card>
          </Animated.View>
        ) : null}
        {mode === 'People' ? (
          <>
            <TextField
              placeholder="Search people..."
              value={query}
              onChangeText={setQuery}
            />
            {!activeFilter &&
            !pendingAction &&
            allPeople.some((person) => person.is_archived) ? (
              <SecondaryButton
                title={
                  showArchived ? 'Hide Archived People' : 'Show Archived People'
                }
                onPress={() => setShowArchived((value) => !value)}
              />
            ) : null}
            <FlatList
              key={activeFilter ?? 'all'}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.fabListPadding}
              data={rows}
              keyExtractor={(item) => item.id}
              ListEmptyComponent={
                <EmptyState
                  title={
                    query.trim() ? 'No matching people.' : 'No people yet.'
                  }
                  subtitle="Add someone when you give, receive or split an expense."
                />
              }
              renderItem={({ item }) => {
                const balances = item.balances;
                return (
                  <ListRow
                    card
                    icon="person-outline"
                    iconTone={peopleTone(balances)}
                    title={item.name}
                    subtitle={
                      item.is_archived
                        ? 'Archived'
                        : peopleRelationship(balances)
                    }
                    onPress={() => {
                      if (pendingAction && !item.is_archived) {
                        navigation.setParams({ action: undefined });
                        navigation.push('PersonEntryForm', {
                          personId: item.id,
                          action: pendingAction,
                        });
                      } else
                        navigation.navigate('PersonDetail', {
                          personId: item.id,
                        });
                    }}
                    right={
                      balances.length ? (
                        <View style={{ alignItems: 'flex-end' }}>
                          {balances.map((balance) => (
                            <MoneyText
                              key={balance.currency}
                              amount={balance.amountMinor}
                              currency={balance.currency}
                              type={
                                balance.amountMinor > 0
                                  ? 'positive'
                                  : 'negative'
                              }
                            />
                          ))}
                        </View>
                      ) : undefined
                    }
                  />
                );
              }}
            />
          </>
        ) : null}
        <GroupListPanel navigation={navigation} active={mode === 'Groups'} />
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={mode === 'Groups' ? 'Add group' : 'Add person'}
          onPress={() =>
            mode === 'Groups'
              ? navigation.navigate('GroupEdit')
              : adding
                ? dirty.discard(resetPerson)
                : openPersonPanel()
          }
          android_ripple={{ color: colors.secondary }}
          scaleTo={0.92}
          containerStyle={styles.fab}
          style={styles.fabInner}
        >
          <Ionicons
            name={adding ? 'close' : 'add'}
            size={28}
            color={colors.surface}
          />
        </PressableScale>
      </PeopleBalanceHeader>
    </Screen>
  );
}

export function PersonDetailScreen({ route, navigation }: any) {
  const { db, allPeople, entries, refresh } = useAppData();
  const { accountCurrency, mainCurrency } = useCurrencyInfo();
  const { confirm, showDialog } = useAppDialog();
  const form = useSubmitGuard(refresh);
  const fmtMoney = useMoneyFormat();
  const person = allPeople.find((p) => p.id === route.params.personId);
  const history = useMemo(
    () => entries.filter((e) => e.person_id === person?.id),
    [entries, person?.id],
  );
  // Money in different currencies never cancels out: the summary and the
  // Give/Borrow/Settle buttons work in one currency; the switch shows only with several.
  const entryCurrency = (entry: PersonEntry) =>
    accountCurrency.get(entry.account_id) ?? mainCurrency;
  const personCurrencies = useMemo(() => {
    const codes = new Set([mainCurrency]);
    for (const entry of history)
      codes.add(accountCurrency.get(entry.account_id) ?? mainCurrency);
    return orderCurrencies(codes, mainCurrency);
  }, [history, accountCurrency, mainCurrency]);
  const [chosenCurrency, setChosenCurrency] = useState<string | null>(null);
  const currency =
    chosenCurrency && personCurrencies.includes(chosenCurrency)
      ? chosenCurrency
      : ((person ? balancesOf(person, mainCurrency)[0]?.currency : undefined) ??
        mainCurrency);
  const fmt = (amountMinor: number) => fmtMoney(amountMinor, currency);
  const { given, received } = useMemo(() => {
    let given = 0,
      received = 0;
    for (const entry of history) {
      if ((accountCurrency.get(entry.account_id) ?? mainCurrency) !== currency)
        continue;
      const delta = personEntryDelta(entry.type, entry.amount_minor);
      if (delta > 0) given += entry.amount_minor;
      if (delta < 0) received += entry.amount_minor;
    }
    return { given, received };
  }, [history, currency, accountCurrency, mainCurrency]);
  const [scroll] = useState(() => new Animated.Value(0));
  const historyList = useRef<FlatList>(null);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [period, setPeriod] = useState('');
  const [limit, setLimit] = useState(40);
  const running = useMemo(
    () => runningBalances(history, accountCurrency, mainCurrency),
    [history, accountCurrency, mainCurrency],
  );
  const periods = useMemo(
    () =>
      Array.from(new Set(history.map((e) => e.occurred_on.slice(0, 7)))).map(
        (key) => [key, displayMonthYear(key + '-01')],
      ),
    [history],
  );
  const matches = useMemo(() => {
    const term = query.trim().toLowerCase().replace(/,/g, '');
    if (!term && !period) return history;
    return history.filter(
      (e) =>
        e.occurred_on.startsWith(period) &&
        [
          e.title,
          e.note,
          e.occurred_on,
          e.amount_minor / 100,
          (e.settlement_cash_minor ?? e.amount_minor) / 100,
          peopleEntryDisplayLabel(e.type),
        ]
          .join(' ')
          .toLowerCase()
          .includes(term),
    );
  }, [history, query, period]);
  const page = useMemo(() => matches.slice(0, limit), [matches, limit]);
  const resetPage = () => {
    setLimit(40);
    historyList.current?.scrollToOffset({ offset: 0, animated: false });
    scroll.setValue(0);
    setSummaryCollapsed(false);
    setSummaryInteractive(true);
  };
  const [bodyHeight, setBodyHeight] = useState(0);
  const [summaryHeight, setSummaryHeight] = useState(0);
  const [controlsHeight, setControlsHeight] = useState(0);
  const [summaryCollapsed, setSummaryCollapsed] = useState(false);
  const [summaryInteractive, setSummaryInteractive] = useState(true);
  const offset = useRef(0);
  const snapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { fontScale } = useWindowDimensions();
  const { collapsible, distance, minContentHeight } = personHistoryLayout(
    bodyHeight,
    summaryHeight,
    controlsHeight,
    fontScale,
  );
  const controlsTranslation = scroll.interpolate({
    inputRange: [0, Math.max(1, distance)],
    outputRange: [0, -distance],
    extrapolate: 'clamp',
  });
  const clearSnapTimer = () => {
    if (snapTimer.current) {
      clearTimeout(snapTimer.current);
      snapTimer.current = null;
    }
  };
  const finishRest = (value: number) => {
    setSummaryCollapsed(value >= distance && distance > 0);
    setSummaryInteractive(true);
  };
  const snap = () => {
    clearSnapTimer();
    const target = personSnapOffset(offset.current, distance);
    if (target === null || Math.abs(target - offset.current) < 0.5) {
      finishRest(offset.current);
      return;
    }
    historyList.current?.scrollToOffset({
      offset: target,
      animated: motionAllowed(),
    });
    if (!motionAllowed()) finishRest(target);
  };
  const expand = () => {
    clearSnapTimer();
    setSummaryInteractive(false);
    historyList.current?.scrollToOffset({
      offset: 0,
      animated: motionAllowed(),
    });
    if (!motionAllowed()) finishRest(0);
  };
  useEffect(
    () => () => {
      if (snapTimer.current) clearTimeout(snapTimer.current);
    },
    [],
  );
  useEffect(() => {
    if (!collapsible) scroll.setValue(0);
  }, [collapsible, scroll]);
  if (!person)
    return (
      <Screen>
        <BackHeader title="Person" />
        <EmptyState title="Person not found." />
      </Screen>
    );
  const balance =
    balancesOf(person, mainCurrency).find((item) => item.currency === currency)
      ?.amountMinor ?? 0;
  const archive = () => {
    if (!db || person.is_archived) return;
    const open = balancesOf(person, mainCurrency)[0];
    if (open) {
      const balance = open.amountMinor;
      const fmt = (amountMinor: number) => fmtMoney(amountMinor, open.currency);
      showDialog({
        title: 'Settle balance first',
        message:
          balance > 0
            ? `They still owe you ${fmt(Math.abs(balance))}. Settle this balance before archiving.`
            : `You still owe them ${fmt(Math.abs(balance))}. Settle this balance before archiving.`,
      });
      return;
    }
    void form.submit(async () => {
      if (
        !(await confirm({
          title: 'Remove from People?',
          message:
            'They will be hidden from new entries. Historical records and group references will be kept.',
          destructive: true,
          cancelText: 'Cancel',
          confirmText: 'Remove',
        }))
      )
        return;
      try {
        await archivePerson(db, person.id, person.updated_at);
        await form.saved('Person archived', () => {});
      } catch (reason) {
        const freshBalance =
          reason instanceof PersonArchiveError
            ? reason.balanceMinor
            : undefined;
        showDialog({
          title: 'Could not archive',
          message:
            freshBalance == null
              ? reason instanceof Error
                ? reason.message
                : 'Please reopen this person.'
              : freshBalance > 0
                ? `They still owe you ${fmtMoney(Math.abs(freshBalance), reason instanceof PersonArchiveError ? reason.currency : null)}. Settle this balance before archiving.`
                : `You still owe them ${fmtMoney(Math.abs(freshBalance), reason instanceof PersonArchiveError ? reason.currency : null)}. Settle this balance before archiving.`,
        });
      }
    });
  };
  const restore = () => {
    if (!db || !person.is_archived) return;
    void form.submit(async () => {
      try {
        await restorePerson(db, person.id, person.updated_at);
        await form.saved('Person restored', () => {});
      } catch (reason) {
        showDialog({
          title: 'Could not restore',
          message:
            reason instanceof Error && reason.message === 'PERSON_NAME_EXISTS'
              ? 'An active person now uses this name. Rename that person before restoring this history.'
              : reason instanceof Error
                ? reason.message
                : 'Please reopen this person and try again.',
        });
      }
    });
  };
  return (
    <Screen>
      <BackHeader title="Person details" />
      {/* Stays above the scrolling history, so the summary and its buttons keep their positions. */}
      <CurrencySwitch
        options={personCurrencies}
        value={currency}
        onChange={setChosenCurrency}
      />
      <View
        testID="person-history-viewport"
        style={{ flex: 1, overflow: 'hidden' }}
        onLayout={(event) => setBodyHeight(event.nativeEvent.layout.height)}
      >
        <Animated.FlatList
          ref={historyList}
          contentContainerStyle={{
            minHeight: minContentHeight,
            paddingBottom: spacing.md,
          }}
          ListHeaderComponent={
            <View style={{ height: summaryHeight + controlsHeight }} />
          }
          onScroll={Animated.event(
            [{ nativeEvent: { contentOffset: { y: scroll } } }],
            { useNativeDriver: true },
          )}
          onScrollBeginDrag={() => {
            clearSnapTimer();
            setSummaryInteractive(false);
          }}
          onScrollEndDrag={(event) => {
            offset.current = Math.max(0, event.nativeEvent.contentOffset.y);
            clearSnapTimer();
            snapTimer.current = setTimeout(snap, 80);
          }}
          onMomentumScrollBegin={clearSnapTimer}
          onMomentumScrollEnd={(event) => {
            offset.current = Math.max(0, event.nativeEvent.contentOffset.y);
            snap();
          }}
          scrollEventThrottle={16}
          removeClippedSubviews={false}
          windowSize={9}
          showsVerticalScrollIndicator={false}
          data={page}
          keyboardShouldPersistTaps="handled"
          onEndReachedThreshold={0.5}
          onEndReached={() => {
            if (limit < matches.length) setLimit((n) => n + 40);
          }}
          keyExtractor={(item) => item.id}
          ListEmptyComponent={
            <EmptyState
              title={
                query || period ? 'No matching entries.' : 'No entries yet.'
              }
            />
          }
          renderItem={({ item, index }) => (
            <HistoryRow
              entry={item}
              currency={entryCurrency(item)}
              heading={
                index === 0 || page[index - 1].occurred_on !== item.occurred_on
              }
              after={running.get(item.id) ?? 0}
              open={() =>
                navigation.navigate('ActivityDetail', {
                  kind: 'person',
                  sourceId: item.id,
                })
              }
              repeat={
                person.is_archived ||
                item.split_group_id ||
                item.type === 'ADJUSTMENT'
                  ? undefined
                  : () =>
                      navigation.push('PersonEntryForm', {
                        personId: person.id,
                        action:
                          personEntryDelta(item.type, item.amount_minor) > 0
                            ? 'GIVE'
                            : 'BORROW',
                        amountMinor:
                          item.settlement_cash_minor ?? item.amount_minor,
                        currency: entryCurrency(item),
                        repeatAccount: item.account_id,
                        repeatTitle: item.title,
                      })
              }
            />
          )}
        />
        {collapsible ? (
          <PersonCapsule
            name={person.name}
            balance={balance}
            amount={fmt(Math.abs(balance))}
            distance={distance}
            collapsed={summaryCollapsed}
            interactive={summaryInteractive}
            onExpand={expand}
          />
        ) : null}
        <PersonSummary
          name={person.name}
          note={person.note}
          balance={balance}
          amount={fmt(Math.abs(balance))}
          given={fmt(given)}
          received={fmt(received)}
          archived={!!person.is_archived}
          disabled={form.saving}
          onArchive={archive}
          onEdit={() =>
            navigation.navigate('PersonEdit', { personId: person.id })
          }
          scroll={scroll}
          collapsible={collapsible}
          collapsed={summaryCollapsed}
          interactive={summaryInteractive}
          onExpandedHeight={setSummaryHeight}
          onExpand={expand}
        />
        {/* Starts one gap higher (over the summary's empty bottom margin), so once collapsed it meets the name bar and no history shows between them. */}
        <Animated.View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            top: Math.max(0, summaryHeight - spacing.sm),
            paddingTop: spacing.sm,
            left: 0,
            right: 0,
            backgroundColor: colors.background,
            transform: [{ translateY: controlsTranslation }],
          }}
        >
          <View
            testID="person-history-controls"
            onLayout={(event) =>
              setControlsHeight(event.nativeEvent.layout.height)
            }
          >
            {!person.is_archived ? (
              <>
                <View style={styles.personActionRow}>
                  <View style={styles.personActionCell}>
                    <SecondaryButton
                      compact
                      title={peopleActionLabel(balance, 'GIVE')}
                      onPress={() =>
                        navigation.push('PersonEntryForm', {
                          personId: person.id,
                          action: 'GIVE',
                          currency,
                        })
                      }
                    />
                  </View>
                  {balance !== 0 ? (
                    <View style={styles.personActionCell}>
                      <PrimaryButton
                        compact
                        title="Settle"
                        disabled={form.saving}
                        onPress={() =>
                          navigation.push('PersonEntryForm', {
                            personId: person.id,
                            action: balance > 0 ? 'BORROW' : 'GIVE',
                            settlement: true,
                            currency,
                            amountMinor: Math.abs(balance),
                            expectedBalanceMinor: balance,
                          })
                        }
                      />
                    </View>
                  ) : null}
                  <View style={styles.personActionCell}>
                    <SecondaryButton
                      compact
                      title={peopleActionLabel(balance, 'BORROW')}
                      onPress={() =>
                        navigation.push('PersonEntryForm', {
                          personId: person.id,
                          action: 'BORROW',
                          currency,
                        })
                      }
                    />
                  </View>
                </View>
              </>
            ) : (
              <Card>
                <Text style={styles.muted}>
                  Archived people remain available in historical records and
                  groups.
                </Text>
                <SecondaryButton
                  title="Restore Person"
                  disabled={form.saving}
                  onPress={restore}
                />
              </Card>
            )}
            <View style={styles.rowBetween}>
              <SectionHeader
                title="History"
                info="Search by title, date or amount. Tap or swipe left for details. Swipe right on a payment to prefill a new Give or Receive form. The balance shown is after each entry."
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Search and filter history"
                accessibilityState={{ expanded: searching }}
                onPress={() => {
                  setSearching(!searching);
                  setQuery('');
                  setPeriod('');
                  resetPage();
                }}
                style={{ padding: 12 }}
              >
                <Ionicons
                  name={searching ? 'close' : 'search'}
                  size={22}
                  color={colors.primary}
                />
              </Pressable>
            </View>
            <Reveal open={searching} origin="right">
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <View style={{ flex: 1 }}>
                  <TextField
                    placeholder="Search history"
                    value={query}
                    onChangeText={(v) => {
                      setQuery(v);
                      resetPage();
                    }}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <SelectField
                    label="Month"
                    showLabel={false}
                    selectedId={period}
                    value={
                      period ? displayMonthYear(period + '-01') : 'All months'
                    }
                    rows={[['', 'All months'], ...periods]}
                    onSelect={(v) => {
                      setPeriod(v);
                      resetPage();
                    }}
                  />
                </View>
              </View>
            </Reveal>
          </View>
        </Animated.View>
      </View>
    </Screen>
  );
}

export function PersonEditScreen({ route, navigation }: any) {
  const { db, allPeople, refresh } = useAppData();
  const { showDialog } = useAppDialog();
  const form = useSubmitGuard(refresh);
  const person = allPeople.find((item) => item.id === route.params.personId);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const initializedPerson = useRef('');
  useEffect(() => {
    if (person && initializedPerson.current !== person.id) {
      initializedPerson.current = person.id;
      setName(person.name);
      setNote(person.note ?? '');
    }
  }, [person]);
  const dirty = useDirtyForm(
    !!person &&
      (name.trim() !== person.name || note.trim() !== (person.note ?? '')),
    form.isSaving,
  );
  const save = () =>
    form.submit(async () => {
      if (!db || !person) return;
      try {
        await renamePerson(db, person.id, person.updated_at, name, note);
        await form.saved(
          'Person updated',
          () => dirty.leave(() => navigation.goBack()),
          true,
        );
      } catch (reason) {
        showDialog({
          title:
            reason instanceof Error && reason.message === 'PERSON_NAME_EXISTS'
              ? 'Duplicate person'
              : 'Could not update person',
          message:
            reason instanceof Error && reason.message === 'PERSON_NAME_EXISTS'
              ? 'An active person with this name already exists.'
              : reason instanceof Error
                ? reason.message
                : 'Your input has been kept. Please try again.',
        });
      }
    });
  if (!person)
    return (
      <FormScreen title="Edit Person">
        <EmptyState title="Person not found." />
      </FormScreen>
    );
  return (
    <FormScreen title="Edit Person">
      <TextField
        label="Person name"
        placeholder="Name"
        value={name}
        onChangeText={setName}
      />
      <TextField
        label="Note optional"
        placeholder="Anything helpful to remember"
        value={note}
        onChangeText={setNote}
      />
      <SaveIssues
        issues={[!name.trim() && 'Enter a name.'].filter(Boolean) as string[]}
      />
      <PrimaryButton
        title="Save"
        onPress={save}
        saving={form.saving}
        disabled={
          !name.trim() ||
          (!changedName(name, person.name) &&
            note.trim() === (person.note ?? ''))
        }
      />
    </FormScreen>
  );
}

export function PersonEntryFormScreen({ route, navigation }: any) {
  const { db, people, accounts, refresh, settings } = useAppData();
  const { accountCurrency, mainCurrency } = useCurrencyInfo();
  const alert = useThemedAlert();
  const fmtMoney = useMoneyFormat();
  const accountLabel = useAccountLabel();
  const moneyLabel = useMoneyLabel();
  const person = people.find((p) => p.id === route.params.personId);
  // Editing an existing plain Give/Receive record keeps its direction fixed.
  const editing = route.params?.entry as PersonEntry | undefined;
  const editingDelta = editing
    ? personEntryDelta(editing.type, editing.amount_minor)
    : 0;
  const action = (
    editing
      ? editingDelta > 0
        ? 'GIVE'
        : 'BORROW'
      : (route.params?.action ?? 'GIVE')
  ) as VisiblePeopleAction;
  const settlement = !editing && route.params?.settlement === true;
  // The money is in the chosen account's currency and is matched only against the
  // balance in that currency. Person Detail sends the currency it was showing.
  const requestedCurrency: string | undefined = editing
    ? accountCurrency.get(editing.account_id)
    : route.params?.currency;
  const preferredAccount =
    accounts.find((a) => a.id === route.params?.repeatAccount && !a.is_archived)
      ?.id ?? defaultAccountId(accounts, settings);
  const initialAccount =
    editing?.account_id ??
    (settings?.default_account_id !== 'ASK' &&
    requestedCurrency &&
    accountCurrency.get(preferredAccount ?? '') !== requestedCurrency
      ? (accounts.find((a) => a.currency === requestedCurrency)?.id ??
        preferredAccount)
      : preferredAccount);
  const initial = {
    amount: editing
      ? String(editing.amount_minor / 100)
      : route.params?.amountMinor
        ? String(route.params.amountMinor / 100)
        : '',
    title: editing?.title ?? route.params?.repeatTitle ?? '',
    account: initialAccount,
    date: dateKeyToInputDate(editing?.occurred_on),
  };
  const [amount, setAmount] = useState(initial.amount);
  const [title, setTitle] = useState(initial.title);
  const [account, setAccount] = useState(initial.account);
  const currency =
    settlement && requestedCurrency
      ? requestedCurrency
      : ((account ? accountCurrency.get(account) : undefined) ??
        requestedCurrency ??
        mainCurrency);
  const fmt = (amountMinor: number) => fmtMoney(amountMinor, currency);
  const listedBalance = person
    ? (balancesOf(person, mainCurrency).find(
        (item) => item.currency === currency,
      )?.amountMinor ?? 0)
    : 0;
  const expectedBalance =
    route.params?.expectedBalanceMinor != null &&
    (route.params?.currency ?? mainCurrency) === currency
      ? (route.params.expectedBalanceMinor as number)
      : listedBalance;
  const [adjust, setAdjust] = useState(false);
  const due = Math.abs(expectedBalance);
  const cash = moneyToMinorUnits(amount);
  const differs =
    settlement && due > 0 && validMoneyInput(amount) && cash !== due;
  const adjusting = differs && adjust;
  const summary = adjusting
    ? settlementSummary(action === 'BORROW', due, cash, currency)
    : '';
  const actionLabel = peopleActionLabel(expectedBalance, action);
  // An edit keeps its currency, and a settlement pays the balance in the currency
  // it was opened for: only accounts in that currency can hold it.
  const sameCurrencyAccounts = accounts.filter(
    (a) => a.currency === requestedCurrency || a.id === editing?.account_id,
  );
  const accountChoices =
    editing || (settlement && requestedCurrency)
      ? sameCurrencyAccounts
      : accounts;
  const [date, setDate] = useState(initial.date);
  const form = useSubmitGuard(refresh);
  const { confirm } = useAppDialog();
  const confirmOutflow = useConfirmOutflow();
  const editChanged =
    !!editing &&
    (amount !== initial.amount ||
      title !== initial.title ||
      account !== initial.account ||
      date !== initial.date);
  const [originalFields] = useState(
    JSON.stringify([
      initial.amount,
      initial.title,
      initial.date,
      initial.account,
      false,
    ]),
  );
  const dirty = useDirtyForm(
    editing
      ? editChanged
      : JSON.stringify([amount, title, date, account, adjusting]) !==
          originalFields,
    form.isSaving,
  );
  const saveEdit = (entry: PersonEntry) =>
    form.submit(async () => {
      if (!db || !person || !account) return;
      const minor = moneyToMinorUnits(amount);
      const dateKey = inputDateToDateKey(date);
      if (!minor || minor <= 0)
        return alert(
          'Invalid amount',
          'Please enter an amount greater than zero.',
        );
      if (!dateKey)
        return alert('Invalid date', 'Use DD-MM-YYYY, for example 09-09-2026.');
      const nextBalance =
        expectedBalance - editingDelta + personEntryDelta(entry.type, minor);
      if (
        detectBalanceCrossing(
          expectedBalance,
          nextBalance - expectedBalance,
        ) !== null &&
        !(await confirm({
          title: 'Balance will switch sides',
          message: `${person.name}'s balance will change from ${balanceStatus(expectedBalance, person.name).toLowerCase()} ${fmt(Math.abs(expectedBalance))} to ${balanceStatus(nextBalance, person.name).toLowerCase()} ${fmt(Math.abs(nextBalance))}.`,
        }))
      )
        return;
      // Only the extra money leaving an account needs the low-balance check.
      const extraOutflow =
        action === 'GIVE'
          ? account === entry.account_id
            ? minor - entry.amount_minor
            : minor
          : 0;
      if (extraOutflow > 0 && !(await confirmOutflow(account, extraOutflow)))
        return;
      try {
        await updatePersonEntry(db, entry.id, entry.updated_at, {
          amountMinor: minor,
          accountId: account,
          occurredOn: dateKey,
          title,
          note: entry.note,
        });
        await form.saved(
          'People record updated',
          () => dirty.leave(() => navigation.goBack()),
          true,
        );
      } catch (reason) {
        alert(
          'Could not update',
          reason instanceof Error
            ? reason.message
            : 'Your input has been kept. Please try again.',
        );
      }
    });
  const save = () =>
    editing
      ? saveEdit(editing)
      : form.submit(async () => {
          if (!db || !person || !account) return;
          const minor = moneyToMinorUnits(amount);
          const dateKey = inputDateToDateKey(date);
          if (!minor || minor <= 0)
            return alert(
              'Invalid amount',
              'Please enter an amount greater than zero.',
            );
          if (!dateKey)
            return alert(
              'Invalid date',
              'Use DD-MM-YYYY, for example 09-09-2026.',
            );
          if (
            adjusting &&
            !(await confirm({
              title: 'Settle in full?',
              message: `${summary} Your balance with ${person.name} in ${currency} will be zero.`,
              confirmText: 'Settle in full',
            }))
          )
            return;
          const cleared = adjusting ? due : minor;
          const resolved = resolvePeopleAction(
            expectedBalance,
            action,
            cleared,
          );
          const crossing = detectBalanceCrossing(
            expectedBalance,
            resolved.delta,
          );
          if (
            crossing !== null &&
            !(await confirm({
              title: 'Balance will switch sides',
              message: buildBalanceCrossingMessage(
                person.name,
                expectedBalance,
                action,
                minor,
                currency,
              ),
            }))
          )
            return;
          if (action === 'GIVE' && !(await confirmOutflow(account, minor)))
            return;
          try {
            await recordPeopleAction(db, {
              personId: person.id,
              action,
              settlement,
              amountMinor: cleared,
              settlementCashMinor: adjusting ? minor : undefined,
              accountId: account,
              title,
              occurredOn: dateKey,
              expectedBalanceMinor: expectedBalance,
            });
            await form.saved(
              settlement ? 'Balance updated' : 'Money recorded',
              () => dirty.leave(() => navigation.goBack()),
              true,
            );
          } catch (reason) {
            alert(
              'Could not record money',
              reason instanceof Error
                ? reason.message
                : 'Your input has been kept. Please try again.',
            );
          }
        });
  return (
    <FormScreen
      title={
        editing
          ? `Edit ${action === 'GIVE' ? 'Given' : 'Received'}`
          : settlement
            ? 'Settle Balance'
            : `${actionLabel} Money`
      }
    >
      <Text style={styles.muted}>
        {editing
          ? `Changing the amount, account or date updates ${person?.name ?? 'this person'}'s balance and the account together.`
          : settlement
            ? `${balanceStatus(expectedBalance, person?.name)} ${fmt(due)}. Enter the actual amount ${action === 'GIVE' ? 'paid' : 'received'}.`
            : action === 'GIVE'
              ? 'Money leaves your account and appears as Given in People history.'
              : 'Money comes into your account and appears as Received in People history.'}
      </Text>
      <TextField
        label={moneyLabel('Amount', currency)}
        placeholder="0"
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
      />
      {differs ? (
        <Card>
          <Text style={{ color: colors.text }}>
            {adjusting
              ? summary
              : cash < due
                ? `${fmt(due - cash)} will remain due.`
                : `The balance will switch sides by ${fmt(cash - due)}.`}
          </Text>
          <SecondaryButton
            title={
              adjusting
                ? 'Keep the difference open'
                : 'Settle in full and adjust difference'
            }
            onPress={() => setAdjust(!adjust)}
          />
        </Card>
      ) : null}
      {settlement && !accountChoices.length ? (
        <Text style={{ color: colors.text }}>
          Choose an active {currency} account before settling.
        </Text>
      ) : null}
      <TextField
        label="Description"
        placeholder="What was the money for?"
        value={title}
        onChangeText={setTitle}
      />
      <Picker
        label="Account"
        value={account}
        setValue={setAccount}
        rows={accountChoices.map((a) => [a.id, accountLabel(a)])}
      />
      {!editing ? (
        <BalancePreview
          accountId={account}
          change={action === 'GIVE' ? -cash : cash}
        />
      ) : null}
      <TextField
        label="Date"
        placeholder="DD-MM-YYYY"
        value={date}
        onChangeText={setDate}
      />
      <SaveIssues
        issues={
          [
            !person && 'Choose a person.',
            (!account || !accountChoices.some((a) => a.id === account)) &&
              'Choose an active account.',
            !validMoneyInput(amount) && 'Enter an amount above zero.',
            !inputDateToDateKey(date) && 'Enter a valid date.',
          ].filter(Boolean) as string[]
        }
      />
      <PrimaryButton
        title={
          editing ? 'Save Changes' : settlement ? 'Confirm Settlement' : 'Save'
        }
        onPress={save}
        saving={form.saving}
        disabled={
          !person ||
          !account ||
          !accountChoices.some((a) => a.id === account) ||
          !validMoneyInput(amount) ||
          !inputDateToDateKey(date) ||
          (!!editing && !editChanged)
        }
      />
    </FormScreen>
  );
}
