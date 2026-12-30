import { useMemo } from 'react';
import { AdaptiveText as Text } from '../components/AdaptiveText';
import { View } from 'react-native';
import { ListRow, SectionHeader } from '../components/common';
import { useAppData } from '../hooks/useAppData';
import type { useCurrencyData } from '../hooks/useCurrencyInfo';
import { getBudgetUsagePercentage, isPersonalSpendingTransaction } from '../services/budget/BudgetService';
import {percentLabel} from '../utils/progress';
import { calculateGoalRemaining } from '../services/goals/GoalService';
import { colors } from '../theme';
import { formatMoney } from '../utils/money';
import { ExtraPanel } from './HomeTools';
import { homeSections } from './homeOptions';
import { WeekCard } from './WeekCard';

type Scope = ReturnType<typeof useCurrencyData>;
export function categoryLimits({ transactions, budgets }: Pick<Scope, 'transactions' | 'budgets'>, month: string) {
  const totals = new Map<string, number>();
  for (const t of transactions) {
    if (!t.category_id || !isPersonalSpendingTransaction(t) || !t.occurred_on.startsWith(month)) continue;
    totals.set(t.category_id, (totals.get(t.category_id) ?? 0) + t.amount_minor);
  }
  return budgets.flatMap(b => {
    if (!b.category_id || b.deleted_at || b.month_key !== month) return [];
    const spent = totals.get(b.category_id) ?? 0;
    return [{ id: b.category_id, left: b.amount_minor - spent, percent: getBudgetUsagePercentage(b.amount_minor, spent) }];
  }).sort((a,b) => b.percent - a.percent);
}

export function HomeSection({ section, navigation, month, spent, scoped }: {
  section: string; navigation: any; month: string; spent: number; scoped: Scope;
}) {
  const { categories = [] } = useAppData();
  const { goals, transactions, currency } = scoped;
  const fmt = (n: number) => formatMoney(n, currency);
  const limits = useMemo(() => section === 'limits' ? categoryLimits(scoped, month) : [], [section, scoped, month]);
  const income = useMemo(() => section === 'month' ? transactions.reduce((sum,t) =>
    !t.deleted_at && t.type === 'INCOME' && t.occurred_on.startsWith(month) ? sum + t.amount_minor : sum, 0) : 0,
    [section, transactions, month]);
  const amount = (value: number) => <Text style={{ color: value < 0 ? colors.negative : colors.text, fontWeight: '600' }}>{fmt(value)}</Text>;
  if (section === 'week') return <WeekCard scoped={scoped} navigation={navigation} />;
  return <View>
    {!['month','limits','goals'].includes(section) && <ExtraPanel section={section} scoped={scoped} navigation={navigation}/>}
    {['month','limits','goals'].includes(section) && <SectionHeader title={homeSections.find(([id]) => id === section)?.[1] ?? ''} />}
    {section === 'goals' && (goals.length ? goals.map(g => {
      const saved = g.saved_minor ?? g.initial_saved_minor;
      const left = calculateGoalRemaining(g.target_amount_minor, saved);
      return <ListRow key={g.id} card icon="flag-outline" title={g.name}
        subtitle={left ? fmt(left) + ' to go' : 'Goal reached'}
        right={<Text style={{color:colors.primary}}>{percentLabel(saved,g.target_amount_minor)}</Text>}
        onPress={() => navigation.navigate('GoalDetail', { goalId:g.id })} />;
    }) : <ListRow card title="Create a savings goal" subtitle={'No active goals in ' + currency} onPress={() => navigation.navigate('Goals')} />)}
    {section === 'limits' && (limits.length ? limits.map(item =>
      <ListRow key={item.id} card title={categories.find(c => c.id === item.id)?.name ?? 'Category'}
        subtitle={item.percent + '% used'} right={<Text style={{color:item.left < 0 ? colors.negative : colors.text}}>
          {fmt(Math.abs(item.left)) + (item.left < 0 ? ' over' : ' left')}</Text>}
        onPress={() => navigation.navigate('Budget')} />)
      : <ListRow card title="Set a category budget" subtitle={'No category limits in ' + currency + ' this month'} onPress={() => navigation.navigate('Budget')} />)}
    {section === 'month' && <>
      <ListRow card title="Income" right={amount(income)} onPress={() => navigation.navigate('Report')} />
      <ListRow card title="Personal spending" right={amount(-spent)} onPress={() => navigation.navigate('Insights')} />
      <ListRow card title="Income minus spending" right={amount(income - spent)} onPress={() => navigation.navigate('Report')} />
    </>}
  </View>;
}
