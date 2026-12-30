import { forecast } from '../services/finance/Forecast';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';
import { InlineSearch } from '../components/InlineSearch';
import { MotionView } from '../components/Motion';
import { AdaptiveText as Text } from '../components/AdaptiveText';
import {
  AppHeader,
  Card,
  EmptyState,
  ListRow,
  MoneyText,
  Screen,
  SecondaryButton,
} from '../components/common';
import { FormScreen } from '../components/forms';
import { Segments } from '../components/Segments';
import { CurrencySwitch } from '../components/CurrencyView';
import { useAppDialog } from '../components/dialogs/AppDialogProvider';
import { useAppData } from '../hooks/useAppData';
import { useCurrencyData, useCurrencyInfo } from '../hooks/useCurrencyInfo';
import { useConfirmActivityChange } from '../hooks/useConfirmOutflow';
import { useSubmitGuard } from '../hooks/useSubmitGuard';
import {
  recentDeletes,
  restoreTransaction,
} from '../services/finance/TransactionService';
import {
  listActivity,
  type ActivityFilters,
  type ActivityRow,
} from '../services/activity/ActivityService';
import { addDays, displayFullDate, todayLocal } from '../utils/date';
import { colors, spacing } from '../theme';
import type { Transaction } from '../types/models';

function useUpcoming() {
  const { plannedPayments, subscriptions, currency } = useCurrencyData();
  return useMemo(
    () =>
      [
        ...plannedPayments
          .filter((p) => p.status === 'ACTIVE')
          .map((p) => ({
            name: p.name,
            date: p.next_due_date,
            amount: p.amount_minor,
            income: p.type === 'INCOME',
            id: p.id,
            subscription: false,
            currency,
          })),
        ...subscriptions
          .filter((p) => p.status === 'ACTIVE')
          .map((p) => ({
            name: p.name,
            date: p.next_renewal_date,
            amount: p.amount_minor,
            income: false,
            id: p.id,
            subscription: true,
            currency,
          })),
      ].sort(
        (a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name),
      ),
    [plannedPayments, subscriptions, currency],
  );
}

function DueRow({
  item,
  navigation,
}: {
  item: ReturnType<typeof useUpcoming>[number];
  navigation: any;
}) {
  const today = useAppData().currentDateKey ?? todayLocal();
  const due =
    item.date === today
      ? 'Today'
      : item.date === addDays(today, 1)
        ? 'Tomorrow'
        : (item.date < today ? 'Overdue · ' : '') + displayFullDate(item.date);
  return (
    <ListRow
      icon={item.subscription ? 'repeat-outline' : 'calendar-outline'}
      title={item.name}
      subtitle={
        due +
        ' · ' +
        (item.subscription
          ? 'Subscription'
          : item.income
            ? 'Income'
            : 'Planned expense')
      }
      right={
        <MoneyText
          currency={item.currency}
          amount={item.amount}
          type={item.income ? 'positive' : 'neutral'}
        />
      }
      onPress={() =>
        item.subscription
          ? navigation.navigate('SubscriptionDetail', {
              subscriptionId: item.id,
            })
          : navigation.navigate('PlannedPaymentDetail', {
              plannedPaymentId: item.id,
            })
      }
    />
  );
}

export function NextPayment({ navigation }: any) {
  const first = useUpcoming()[0];
  return first ? (
    <Card>
      <DueRow item={first} navigation={navigation} />
    </Card>
  ) : null;
}

export function PlanScreen({ navigation }: any) {
  const [tab, select] = useState('Upcoming');
  const { currentDateKey = todayLocal() } = useAppData();
  const { goals, currency } = useCurrencyData();
  const items = useUpcoming();
  const [limit, setLimit] = useState(10);
  const { plannedPayments, subscriptions } = useCurrencyData();
  const week = useMemo(
    () =>
      forecast(
        plannedPayments,
        subscriptions,
        currentDateKey,
        addDays(currentDateKey, 6),
      ),
    [plannedPayments, subscriptions, currentDateKey],
  );
  const total = (income: boolean) => (income ? week.income : week.expenses);
  const activeGoals = goals.filter((g) => !g.is_archived);
  return (
    <Screen scroll>
      <AppHeader
        title="Plan"
        action={<SearchButton navigation={navigation} />}
      />
      <CurrencySwitch />
      <Segments
        options={['Upcoming', 'Goals']}
        selected={tab}
        onChange={select}
      />
      {tab === 'Upcoming' ? (
        <>
          <Card>
            <Text
              style={{ color: colors.text, fontSize: 18, fontWeight: '600' }}
            >
              Next 7 days
            </Text>
            {week.overdue > 0 && (
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                }}
              >
                <Text style={{ color: colors.negative }}>Overdue bills</Text>
                <MoneyText amount={week.overdue} currency={currency} />
              </View>
            )}
            <View
              style={{ flexDirection: 'row', gap: spacing.md, marginTop: 8 }}
            >
              <View style={{ flex: 1 }}>
                <Text
                  style={{ color: colors.muted, fontSize: 13, marginBottom: 4 }}
                >
                  Bills due
                </Text>
                <MoneyText
                  style={{ fontSize: 18 }}
                  amount={total(false)}
                  currency={currency}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={{ color: colors.muted, fontSize: 13, marginBottom: 4 }}
                >
                  Income due
                </Text>
                <MoneyText
                  style={{ fontSize: 18 }}
                  amount={total(true)}
                  type="positive"
                  currency={currency}
                />
              </View>
            </View>
          </Card>
          <ListRow
            card
            title="Manage schedules"
            subtitle="Planned payments and subscriptions"
            icon="options-outline"
            onPress={() => navigation.navigate('Upcoming')}
          />
          {items.length ? (
            <Card>
              {items.slice(0, limit).map((i) => (
                <DueRow
                  item={i}
                  key={String(i.subscription) + i.id}
                  navigation={navigation}
                />
              ))}
            </Card>
          ) : (
            <EmptyState
              title="No upcoming payments"
              subtitle="Add a bill, subscription or expected income."
            />
          )}
          {limit < items.length && (
            <SecondaryButton
              title="Show more"
              onPress={() => setLimit((n) => n + 20)}
            />
          )}
        </>
      ) : (
        <>
          <ListRow
            card
            title="Manage goals"
            subtitle="Create a goal or view archived goals"
            icon="flag-outline"
            onPress={() => navigation.navigate('Goals')}
          />
          {activeGoals.length ? (
            activeGoals.map((g) => (
              <ListRow
                card
                key={g.id}
                title={g.name}
                subtitle="Saved"
                right={
                  <MoneyText
                    amount={g.saved_minor ?? g.initial_saved_minor}
                    currency={currency}
                  />
                }
                onPress={() =>
                  navigation.navigate('GoalDetail', { goalId: g.id })
                }
              />
            ))
          ) : (
            <EmptyState title="No savings goals yet" />
          )}
        </>
      )}
    </Screen>
  );
}

type SearchOptions = {
  navigation: any;
  scope?: 'all' | 'people' | 'activity';
  filters?: ActivityFilters;
  onPerson?: (id: string) => void;
};

export function SearchButton(props: SearchOptions) {
  const people = props.scope === 'people';
  const activity = props.scope === 'activity';
  return (
    <InlineSearch
      label={
        people
          ? 'Search people and groups'
          : activity
            ? 'Search activity'
            : 'Search Walleaf'
      }
      placeholder={
        people ? 'Person or group name' : 'Name, note, date or amount'
      }
    >
      {(query, close) => (
        <SearchResults {...props} query={query} close={close} />
      )}
    </InlineSearch>
  );
}

export function SearchResults({
  navigation,
  query,
  scope = 'all',
  filters,
  close,
  onPerson,
}: SearchOptions & { query: string; close: () => void }) {
  const { accounts, people, groups, db, entries, transactions } = useAppData();
  const term = query.trim().toLowerCase();
  // Keep the list and matching row keys alive across keystrokes. A pending
  // response for an older term must never become visible in the new query.
  const [page, setPage] = useState({ term, limit: 30 });
  const limit = page.term === term ? page.limit : 30;
  const [result, setResult] = useState<{
    term: string;
    limit: number;
    rows: ActivityRow[];
    error?: boolean;
  }>();
  const fetchRows = !!term && scope !== 'people' && !!db;
  const current = fetchRows && result?.term === term ? result : undefined;
  const rows = current?.rows ?? [];
  const error = current?.error;
  const loading = fetchRows && current?.limit !== limit;
  useEffect(() => {
    if (!db || !fetchRows) return;
    let live = true;
    const timer = setTimeout(() => {
      void listActivity(db, { ...filters, query: term, limit }).then(
        (data) => {
          if (live) setResult({ term, limit, rows: data });
        },
        () => {
          if (live) setResult({ term, limit, rows: [], error: true });
        },
      );
    }, 145);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [db, term, fetchRows, limit, filters, entries, transactions, groups]);

  const links = useMemo(() => {
    if (!term || scope === 'activity') return [];
    const matches = (item: { name: string }) =>
      item.name.toLowerCase().includes(term);
    return [
      ...(scope === 'all'
        ? accounts.filter(matches).map((a) => ({
            key: 'a' + a.id,
            title: a.name,
            type: 'Account',
            open: () =>
              navigation.navigate('AccountDetail', { accountId: a.id }),
          }))
        : []),
      ...people.filter(matches).map((p) => ({
        key: 'p' + p.id,
        title: p.name,
        type: 'Person',
        open: () =>
          onPerson
            ? onPerson(p.id)
            : navigation.navigate('PersonDetail', { personId: p.id }),
      })),
      ...groups.filter(matches).map((g) => ({
        key: 'g' + g.id,
        title: g.name,
        type: 'Group',
        open: () => navigation.navigate('GroupDetail', { groupId: g.id }),
      })),
    ];
  }, [term, scope, accounts, people, groups, navigation, onPerson]);
  const hint =
    scope === 'people'
      ? 'Find people and groups'
      : scope === 'activity'
        ? 'Search your filtered activity'
        : 'Find accounts, people, groups and activity';
  // No virtualized list, footer or row subscriptions on an empty search.
  if (!term) return <EmptyState title={hint} />;
  return (
    <FlatList<ActivityRow | (typeof links)[number]>
      initialNumToRender={8}
      maxToRenderPerBatch={8}
      windowSize={5}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      data={[...links, ...rows]}
      keyExtractor={(r) => ('key' in r ? r.key : 'row' + r.id)}
      ListEmptyComponent={
        loading || error ? null : <EmptyState title="No matches" />
      }
      ListFooterComponent={
        error ? (
          <EmptyState title="Could not load activity" />
        ) : loading ? (
          <EmptyState title="Searching…" />
        ) : rows.length >= limit ? (
          <SecondaryButton
            title="More results"
            onPress={() => setPage({ term, limit: limit + 30 })}
          />
        ) : null
      }
      renderItem={({ item, index }) => {
        const row =
          'open' in item ? (
            <ListRow
              card
              title={item.title}
              subtitle={item.type}
              icon={
                item.type === 'Person'
                  ? 'person-outline'
                  : item.type === 'Group'
                    ? 'people-outline'
                    : 'wallet-outline'
              }
              onPress={() => {
                close();
                item.open();
              }}
            />
          ) : (
            <ListRow
              card
              title={item.title}
              subtitle={displayFullDate(item.occurred_on) + ' · ' + item.label}
              right={
                <MoneyText
                  amount={item.amount_minor}
                  currency={item.currency}
                />
              }
              onPress={() => {
                close();
                navigation.navigate('ActivityDetail', {
                  kind: item.kind,
                  sourceId: item.source_id,
                });
              }}
            />
          );
        return index < 5 ? (
          <MotionView enter effect="rise" delay={index * 24}>
            {row}
          </MotionView>
        ) : (
          row
        );
      }}
    />
  );
}

export function DeletedScreen() {
  const { db, refresh, transactions } = useAppData();
  const { accountCurrency } = useCurrencyInfo();
  const { confirm, showDialog } = useAppDialog();
  const confirmChange = useConfirmActivityChange();
  const form = useSubmitGuard(refresh);
  const [rows, set] = useState<Transaction[] | null>(null);
  const [error, fail] = useState(false);
  useEffect(() => {
    if (!db) return;
    let active = true;
    void recentDeletes(db)
      .then((v) => {
        if (active) set(v);
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [db, transactions]);
  const restore = (item: Transaction) =>
    form.submit(async () => {
      if (!db || !item.deleted_at) return;
      if (
        !(await confirm({
          title: 'Restore transaction?',
          message: item.title + ' will be included in your balances again.',
          confirmText: 'Restore',
        }))
      )
        return;
      if (!(await confirmChange([], [], [{ ...item, deleted_at: null }], [])))
        return;
      try {
        await restoreTransaction(db, item.id, item.deleted_at);
        await form.saved('Restored', () =>
          set((old) => old?.filter((t) => t.id !== item.id) ?? []),
        );
      } catch (e) {
        showDialog({
          title: 'Could not restore',
          message: e instanceof Error ? e.message : 'Try again.',
        });
      }
    });
  return (
    <FormScreen title="Recently deleted">
      <Text style={{ color: colors.muted, marginBottom: 12 }}>
        Restore manual expenses, income and transfers deleted in the last 30
        days.
      </Text>
      {error ? (
        <EmptyState title="Could not read deleted records" />
      ) : !rows ? (
        <EmptyState title="Loading…" />
      ) : rows.length ? (
        rows.map((t) => (
          <Card key={t.id}>
            <ListRow
              title={t.title}
              subtitle={displayFullDate(t.occurred_on)}
              right={
                <MoneyText
                  amount={t.amount_minor}
                  currency={accountCurrency.get(t.account_id)}
                />
              }
            />
            <SecondaryButton
              title="Undo deletion"
              disabled={form.saving}
              onPress={() => void restore(t)}
            />
          </Card>
        ))
      ) : (
        <EmptyState title="No recent deletions" />
      )}
    </FormScreen>
  );
}
