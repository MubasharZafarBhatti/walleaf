import {forecast} from '../services/finance/Forecast';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AdaptiveText as Text } from '../components/AdaptiveText';
import {
  AppHeader,
  Card,
  EmptyState,
  ListRow,
  MoneyText,
  Screen,
  SecondaryButton,
  SectionHeader,
  TextField,
} from '../components/common';
import { BackHeader, FormScreen } from '../components/forms';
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
  type ActivityRow,
} from '../services/activity/ActivityService';
import { addDays, displayFullDate, todayLocal } from '../utils/date';
import { colors, spacing } from '../theme';
import type { Transaction } from '../types/models';

export function SearchButton({ navigation }: any) {
  return (
    <Pressable
      accessibilityLabel="Search Walleaf"
      accessibilityRole="button"
      style={{ padding: 12 }}
      onPress={() => navigation.navigate('GlobalSearch')}
    >
      <Ionicons name="search-outline" color={colors.primary} size={22} />
    </Pressable>
  );
}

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
  const {plannedPayments,subscriptions}=useCurrencyData();
  const week=useMemo(()=>forecast(plannedPayments,subscriptions,currentDateKey,addDays(currentDateKey,6)),[plannedPayments,subscriptions,currentDateKey]);
  const total=(income:boolean)=>income?week.income:week.expenses;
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
            <Text style={{ color: colors.text, fontSize: 18, fontWeight: '600' }}>Next 7 days</Text>
            {week.overdue>0&&<View style={{flexDirection:'row',justifyContent:'space-between'}}><Text style={{color:colors.negative}}>Overdue bills</Text><MoneyText amount={week.overdue} currency={currency}/></View>}
            <View
              style={{ flexDirection: 'row', gap: spacing.md, marginTop: 8 }}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 4 }}>Bills due</Text>
                <MoneyText style={{fontSize:18}} amount={total(false)} currency={currency} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 4 }}>Income due</Text>
                <MoneyText
                  style={{fontSize:18}}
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

export function GlobalSearchScreen({ navigation }: any) {
  const { accounts, people, groups, db, entries, transactions } = useAppData();
  const [query, set] = useState('');
  const [rows, show] = useState<ActivityRow[]>([]);
  const [error, fail] = useState(false);
  const [loading, busy] = useState(false);
  const [limit, more] = useState(30);
  const term = query.trim().toLowerCase();
  useEffect(() => {
    show([]);
    fail(false);
    busy(!!term);
    if (!db || !term) return;
    let current = true;
    const timer = setTimeout(() => {
      void listActivity(db, { query: term, limit })
        .then((v) => {
          if (current) show(v);
        })
        .catch(() => {
          if (current) fail(true);
        })
        .finally(() => {
          if (current) busy(false);
        });
    }, 180);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [db, term, entries, transactions, groups, limit]);
  const matches = (name: string) => name.toLowerCase().includes(term);
  const links = !term
    ? []
    : [
        ...accounts
          .filter((a) => matches(a.name))
          .map((a) => ({
            name: a.name,
            type: 'Account',
            open: () =>
              navigation.navigate('AccountDetail', { accountId: a.id }),
          })),
        ...people
          .filter((p) => matches(p.name))
          .map((p) => ({
            name: p.name,
            type: 'Person',
            open: () => navigation.navigate('PersonDetail', { personId: p.id }),
          })),
        ...groups
          .filter((g) => matches(g.name))
          .map((g) => ({
            name: g.name,
            type: 'Group',
            open: () => navigation.navigate('GroupDetail', { groupId: g.id }),
          })),
      ];
  return (
    <Screen>
      <BackHeader title="Search Walleaf" />
      <TextField
        autoFocus
        placeholder="Name, note, category, date or amount"
        value={query}
        onChangeText={(v) => {
          set(v);
          more(30);
        }}
      />
      <FlatList
        keyboardShouldPersistTaps="handled"
        data={rows}
        keyExtractor={(r) => r.id}
        ListHeaderComponent={
          <>
            {links.map((l, i) => (
              <ListRow
                card
                key={i}
                title={l.name}
                subtitle={l.type}
                onPress={l.open}
              />
            ))}
            {rows.length > 0 && <SectionHeader title="Activity" />}
          </>
        }
        ListEmptyComponent={
          error ? (
            <EmptyState title="Could not load activity" />
          ) : loading ? (
            <EmptyState title="Searching…" />
          ) : links.length ? null : (
            <EmptyState
              title={
                term
                  ? 'No matches'
                  : 'Find accounts, people, groups and activity'
              }
            />
          )
        }
        ListFooterComponent={
          rows.length >= limit ? (
            <SecondaryButton
              title="More results"
              onPress={() => more(limit + 30)}
            />
          ) : null
        }
        renderItem={({ item }) => (
          <ListRow
            card
            title={item.title}
            subtitle={displayFullDate(item.occurred_on) + ' · ' + item.label}
            right={
              <MoneyText amount={item.amount_minor} currency={item.currency} />
            }
            onPress={() =>
              navigation.navigate('ActivityDetail', {
                kind: item.kind,
                sourceId: item.source_id,
              })
            }
          />
        )}
      />
    </Screen>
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
