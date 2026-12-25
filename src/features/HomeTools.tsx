import { AdaptiveText as Text } from '../components/AdaptiveText';
import { daySummary } from './daySummary';
import { calendarDestination } from '../services/activity/ActivityService';
import { useMemo, useRef, useState } from 'react';
import { defaultAccountId } from '../services/accounts/AccountService';
import { MotionView, useTravel } from "../components/Motion";
import { Animated, Pressable, View } from 'react-native';
import {
  Card,
  DateField,
  ListRow,
  PrimaryButton,
  SecondaryButton,
  SectionHeader,
  TextField,
} from '../components/common';
import { Picker, FormScreen, SelectField } from '../components/forms';
import { useAppData } from '../hooks/useAppData';
import type { useCurrencyData } from '../hooks/useCurrencyInfo';
import { useAppDialog } from '../components/dialogs/AppDialogProvider';
import { colors, tones, spacing } from '../theme';
import {
  addDays,
  addMonthsNoDrift,
  dateKeyToInputDate,
  displayDate,
  displayMonthYear,
  inputDateToDateKey,
  parseDateKey,
  toDateKey,
  todayLocal,
} from '../utils/date';
import { formatMoney, moneyToMinorUnits } from '../utils/money';
import { validMoneyInput } from '../utils/formValidation';
import { calculateAccountBalance } from '../services/finance/FinanceService';
import { homeAccounts, homeSections, selectedSections } from './homeOptions';
import { saveOption, usePreferences } from './device';
import { bills, calendarPages, capacity, dayDistance, nextPayday, priorPeriod, totals } from './overview';
import { readOptions } from './alertOptions';

const shortNames: Record<string, string> = {
  recent: 'Recent',
  limits: 'Budgets',
  goals: 'Goals',
  month: 'Month',
  safe: 'Available',
  calendar: 'Calendar',
  insights: 'Insights',
  attention: 'Review',
  favourites: 'Favourites',
  payday: 'Payday',
  position: 'Snapshot',
  today: 'Today',
  savings: 'Savings',
};
export function PanelSelector({
  panels,
  active,
  select,
}: {
  panels: string[];
  active: string;
  select: (id: string) => void;
}) {
  const position = useTravel(Math.max(0, panels.indexOf(active)));
  const [width, setWidth] = useState(0);
  const segment = width / Math.max(1,panels.length);
  return (
    <View onLayout={e=>setWidth(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', borderRadius: 16, backgroundColor: tones.surfaceContainer }}>
      <Animated.View pointerEvents="none" style={{position:'absolute', top:0, bottom:0, left:0, borderRadius:16, width:segment, backgroundColor:tones.primaryContainer, transform:[{translateX:Animated.multiply(position,segment)}]}} />
      {panels.map((id) => (
        <Pressable
          key={id}
          accessibilityRole="tab"
          accessibilityState={{ selected: active === id }}
          onPress={() => select(id)}
          style={{
            flex: 1,
            minHeight: 44,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 16,
          }}
        >
          <Text
            maxFontSizeMultiplier={1.35}
            numberOfLines={1}
            adjustsFontSizeToFit
            style={{ color: active === id ? tones.onPrimaryContainer : colors.muted, fontWeight: '600' }}
          >
            {shortNames[id]}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

type Favourite = { title: string; amount: string; account: string; category: string; note: string; payer: string };
type Tools = {
  anchor: string;
  cycle: string;
  reserve: string;
  accounts: string[];
  percent: string;
  favourites: Favourite[];
};
function tools(raw: string, currency: string): Tools {
  return {
    anchor: '',
    cycle: 'month',
    reserve: '',
    accounts: [],
    percent: '20',
    favourites: [],
    ...JSON.parse(raw)[currency],
  };
}

export function HomeToolSettings({ navigation, route }: any) {
  const { currency, section, index } = route.params;
  const { homeTools } = usePreferences();
  const { accounts, categories, people, settings } = useAppData();
  const { showDialog } = useAppDialog();
  const [cfg, set] = useState(() => tools(homeTools, currency));
  const [date, setDate] = useState(cfg.anchor ? dateKeyToInputDate(cfg.anchor) : '');
  const choices = accounts.filter((a) => !a.is_archived && a.currency === currency).map((a) => [a.id, a.name]);
  const cats = categories.filter((c) => c.type === 'EXPENSE' && !c.is_archived).map((c) => [c.id, c.name]);
  const [item, edit] = useState<Favourite>(
    cfg.favourites[index] ?? {
      title: '',
      amount: '',
      note: '',
      account: defaultAccountId(accounts.filter(a=>!a.is_archived && a.currency===currency),settings) ?? '',
      category: '',
      payer: 'SELF',
    },
  );
  const [busy, setBusy] = useState(false);
  const fav = section === 'favourites';
  async function save(remove = false) {
    if (busy) return;
    const next = { ...cfg };
    if (fav) {
      if (
        !remove &&
        (!item.title.trim() ||
          !validMoneyInput(item.amount, { optional: true }) ||
          !choices.some(([id]) => id === item.account) ||
          !cats.some(([id]) => id === item.category) ||
          (item.payer !== 'SELF' && !people.some((p) => p.id === item.payer)))
      )
        return showDialog({
          title: 'Check the favourite',
          message: 'Enter a title and choose an active account, category and payer.',
        });
      next.favourites = [...cfg.favourites];
      if (remove) next.favourites.splice(index, 1);
      else if (index == null) next.favourites.push(item);
      else next.favourites[index] = item;
    } else {
      const anchor = date ? inputDateToDateKey(date) : '';
      if (!anchor && cfg.cycle !== 'month') return showDialog({ title: 'Choose a payday for this cycle' });
      if (anchor === null || !validMoneyInput(cfg.reserve, { optional: true, allowZero: true }))
        return showDialog({ title: 'Check payday and reserve' });
      next.anchor = anchor;
    }
    setBusy(true);
    try {
      await saveOption('homeTools', JSON.stringify({ ...JSON.parse(homeTools), [currency]: next }));
      navigation.goBack();
    } catch {
      setBusy(false);
      showDialog({ title: 'Could not save Home preferences' });
    }
  }
  return (
    <FormScreen title={fav ? 'Favourite expense' : 'Home estimates'}>
      {fav ? (
        <>
          <TextField label="Name" value={item.title} onChangeText={(title) => edit({ ...item, title })} />
          <TextField
            label={'Amount · ' + currency + ' (optional)'}
            keyboardType="decimal-pad"
            value={item.amount}
            onChangeText={(amount) => edit({ ...item, amount })}
          />
          <Picker
            label="Account"
            rows={choices}
            value={item.account}
            setValue={(account) => edit({ ...item, account })}
          />
          <Picker
            label="Category"
            rows={cats}
            value={item.category}
            setValue={(category) => edit({ ...item, category })}
          />
          <Picker
            label="Paid by"
            rows={[['SELF', 'You'], ...people.map((p) => [p.id, p.name])]}
            value={item.payer}
            setValue={(payer) => edit({ ...item, payer })}
          />
          <TextField label="Note" value={item.note} onChangeText={(note) => edit({ ...item, note })} />
        </>
      ) : (
        <>
          <DateField
            label="Payday (default first of month)"
            allowPast
            allowFuture
            value={date}
            onChangeText={setDate}
          />
          <Picker
            label="Pay cycle"
            value={cfg.cycle}
            rows={[
              ['month', 'Monthly'],
              ['week', 'Weekly'],
              ['fortnight', 'Every two weeks'],
            ]}
            setValue={(cycle) => set({ ...cfg, cycle })}
          />
          <SelectField
            label={'Available accounts · ' + currency}
            rows={choices}
            multiple={cfg.accounts}
            value={cfg.accounts.length ? cfg.accounts.length + ' selected' : 'All active accounts'}
            hint="Leave empty for all active accounts in this currency."
            onSelect={(v) => set({ ...cfg, accounts: v ? v.split(',') : [] })}
          />
          <TextField
            label="Separate savings reserve"
            value={cfg.reserve}
            keyboardType="decimal-pad"
            onChangeText={(reserve) => set({ ...cfg, reserve })}
          />
          <Text style={{ color: colors.muted }}>
            Exclude funds already kept in an unselected account. Expected income is never counted as available
            cash.
          </Text>
          <Picker
            label="Savings estimate"
            value={cfg.percent}
            rows={['5', '10', '15', '20', '25', '30'].map((v) => [v, v + '% less spending'])}
            setValue={(percent) => set({ ...cfg, percent })}
          />
        </>
      )}
      <PrimaryButton title="Save" saving={busy} onPress={() => save()} />
      {fav && index != null && (
        <SecondaryButton title="Remove favourite" disabled={busy} onPress={() => save(true)} />
      )}
    </FormScreen>
  );
}

type Scope = ReturnType<typeof useCurrencyData>;
export function ExtraPanel({ section, scoped, navigation }: { section: string; scoped: Scope; navigation: any }) {
  const {
    db, accounts = [],
    categories = [],
    people = [],
    currentDateKey: today = todayLocal(),
    settings,
  } = useAppData();
  const { alerts, homeTools, lastBackup, homeBalance,homeSection } = usePreferences();
  const hasTabs=selectedSections(homeSection).length>1;
  const { currency, transactions, plannedPayments, subscriptions, budgets, entries } = scoped;
  const cfg = tools(homeTools, currency);
  const openingActivity=useRef(false);
  const {showDialog}=useAppDialog();
  async function openCalendarItem(tx:Scope['transactions'][number]){
    if(!db||openingActivity.current)return;
    openingActivity.current=true;
    try{
      const target=await calendarDestination(db,tx);
      if(navigation.isFocused?.()===false)return;
      navigation.navigate('ActivityDetail',target);
    }catch{
      showDialog({title:'Could not open transaction',message:'Please try again.'});
    }finally{openingActivity.current=false;}
  }
  const pages=useMemo(()=>section==='calendar'?calendarPages(transactions,today):[],[section,transactions,today]);
  const [selection,pick]=useState('');
  const picked=pages.includes(selection.slice(0,7)+'-01')?selection:today;
  const fmt = (n: number) => formatMoney(n, currency);
  const config = (index?: number) => navigation.navigate('HomeToolSettings', { section, currency, index });
  const start = today.slice(0, 7) + '-01';
  const selected = homeAccounts(accounts, homeBalance, currency);
  const month = totals(transactions, start, today);
  const limit = budgets.find((b) => !b.category_id)?.amount_minor;
  const active = accounts.filter((a) => !a.is_archived && a.currency === currency);
  const balance = (a: (typeof active)[number]) => calculateAccountBalance(a, transactions, entries);
  const line = (title: string, value: string, open?: () => void) => (
    <ListRow
      key={title}
      title={title}
      right={<Text style={{ color: colors.text, fontWeight: '600' }}>{value}</Text>}
      onPress={open}
    />
  );
  function content() {
    if (section === 'favourites')
      return (
        <>
          {cfg.favourites.map((f, i) => {
            const good =
              active.some((a) => a.id === f.account) &&
              categories.some((c) => c.id === f.category && !c.is_archived) &&
              (f.payer === 'SELF' || people.some((p) => p.id === f.payer));
            return (
              <View key={i} style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ flex: 1 }}>
                  <ListRow
                    title={f.title}
                    subtitle={
                      !good ? 'Update favourite' : f.amount ? fmt(moneyToMinorUnits(f.amount)) : 'Enter amount'
                    }
                    onPress={() =>
                      good
                        ? navigation.push('TransactionForm', {
                            type: 'EXPENSE',
                            accountId: f.account,
                            favourite: f,
                          })
                        : config(i)
                    }
                  />
                </View>
                <SecondaryButton title="Edit" compact onPress={() => config(i)} />
              </View>
            );
          })}
          <SecondaryButton title="Add favourite" onPress={() => config()} />
        </>
      );
    if (section === 'safe' || section === 'payday') {
      const payday = nextPayday(today, cfg.anchor, cfg.cycle);
      const days = dayDistance(today, payday);
      const chosen = active.filter((a) => !cfg.accounts.length || cfg.accounts.includes(a.id));
      const cash = chosen.reduce((sum, a) => sum + balance(a), 0);
      const reserved = bills(plannedPayments, subscriptions, addDays(payday, -1))
        .filter((r) => chosen.some((a) => a.id === r.account))
        .reduce((sum, b) => sum + b.amount, 0);
      const savings = moneyToMinorUnits(cfg.reserve || '0');
      const result = capacity(cash, reserved, savings, limit == null ? null : limit - month.spent, days);
      return (
        <>
          {line('Next payday', displayDate(payday) + ' · ' + days + ' days')}
          {line('Safe to spend', fmt(result.safe))}
          {line('Per day', fmt(result.daily))}
          {line('Available accounts', fmt(cash))}
          {line('Unpaid bills', fmt(reserved), () => navigation.navigate('Upcoming'))}
          {line('Savings reserve', fmt(savings))}
          <Text style={{ color: colors.muted }}>
            Estimate based on selected accounts and unpaid bills before payday, capped by this month’s remaining
            plan after bills.
          </Text>
          <SecondaryButton title="Adjust estimate" onPress={() => config()} />
        </>
      );
    }
    if (section === 'position') {
      const cash = active.reduce((sum, a) => sum + balance(a), 0);
      const net = people.map((p) => p.balances?.find((b) => b.currency === currency)?.amountMinor ?? 0);
      const plus = net.reduce((sum, n) => sum + Math.max(0, n), 0),
        minus = net.reduce((sum, n) => sum + Math.min(0, n), 0);
      return (
        <>
          {line('Active accounts', fmt(cash))}
          {line('Receivable', fmt(plus))}
          {line('Payable', fmt(minus))}
          {line('Net position', fmt(cash + plus + minus))}
        </>
      );
    }
    if (section === 'today') {
      const scope = selected.length ? selected : active;
      const daily = daySummary(scope,transactions,entries,today);
      const {opening,transfers,adjustments,people:peopleChange,split}=daily;
      const groups = [...daily.categories].sort((a,b)=>b[1]-a[1]);
      const show = (category = '') => navigation.navigate('RangeActivity',{from:today,to:today,currency,category,account:scope.length===1?scope[0].id:'',accountIds:scope.length>1?scope.map(a=>a.id):undefined});
      return <>
        {scope.length<active.length && <Text style={{color:colors.muted}}>{scope.length===1?'Selected account':scope.length+' selected accounts'}</Text>}
        {!!selected.length && line('Starting balance', fmt(opening))}
        {line(groups.length===1?'Spent · '+(categories.find(c=>c.id===groups[0][0])?.name??'Other'):'Spent today', fmt(daily.spent),groups.length===1?()=>show(groups[0][0]):undefined)}
        {!!daily.income && line('Earned today', fmt(daily.income))}
        {groups.length>1 && groups.slice(0,3).map(([id,n])=><Pressable key={id} accessibilityRole="button" onPress={()=>show(id)}
          style={{flexDirection:'row',alignItems:'center',minHeight:44,gap:8}}>
          <Text style={{flex:1,color:colors.muted}}>{categories.find(c=>c.id===id)?.name ?? 'Other'}</Text>
          <Text style={{color:colors.text,maxWidth:'65%'}}>{fmt(n)}</Text>
        </Pressable>)}
        {groups.length>3 && line('Other categories',fmt(groups.slice(3).reduce((n,g)=>n+g[1],0)))}
        {!!transfers && line('Net transfers',fmt(transfers))}
        {!!adjustments && line('Balance adjustments',fmt(adjustments))}
        {!!peopleChange && line('People and settlements',fmt(peopleChange))}
        {!!split && line('Split cash difference',fmt(split))}
        {!daily.count && <Text style={{color:colors.muted}}>No expenses or income recorded today.</Text>}
        <SecondaryButton compact title="View today’s transactions" onPress={()=>show()}/>
      </>;
    }
    if (section === 'calendar') {
      const first = picked.slice(0, 7) + '-01',
        last = addDays(addMonthsNoDrift(first, 1), -1);
      const page=pages.indexOf(first);
      const monday = settings?.week_start === 'MONDAY';
      const offset = (parseDateKey(first).getDay() + (monday ? 6 : 0)) % 7;
      const days = dayDistance(first, last) + 1;
      const due = bills(plannedPayments, subscriptions, last).filter((b) => b.day >= first);
      const dates = new Set(transactions.filter((t) => !t.deleted_at).map((t) => t.occurred_on));
      const info = totals(transactions, picked, picked);
      return (
        <>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <SecondaryButton compact title="Prev" disabled={page<=0} onPress={() => pick(pages[page-1])} />
            <Text style={{ color: colors.text,flexShrink:1,textAlign:"center" }} adjustsFontSizeToFit numberOfLines={2}>{displayMonthYear(first)}</Text>
            <SecondaryButton compact title="Next" disabled={page>=pages.length-1} onPress={() => pick(pages[page+1])} />
          </View>
          <MotionView trigger={page} effect="slide" style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {(monday ? 'MTWTFSS' : 'SMTWTFS').split('').map((d, i) => (
              <Text key={i} style={{ width: '14.28%', textAlign: 'center', color: colors.muted }}>
                {d}
              </Text>
            ))}
            {Array.from({ length: offset + days }, (_, i) => {
              const date = addDays(first, i - offset);
              return (
                <Pressable
                  key={date}
                  accessibilityLabel={date}
                  disabled={i < offset}
                  onPress={() => pick(date)}
                  style={{
                    width: '14.28%',
                    minHeight: 41,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: 12,
                    backgroundColor: date === picked ? tones.primaryContainer : 'transparent',
                  }}
                >
                  {i >= offset && (
                    <>
                      <Text style={{ color: colors.text }}>{i - offset + 1}</Text>
                      <Text style={{ color: colors.primary, fontSize: 10 }}>
                        {dates.has(date) ? '● ' : ''}
                        {due.some((b) => b.day === date) ? '◆' : ''}
                      </Text>
                    </>
                  )}
                </Pressable>
              );
            })}
          </MotionView>
          <Text style={{ color: colors.muted }}>● Activity ◆ Bill due</Text>
          {line(displayDate(picked), fmt(info.income - info.spent))}
          {due
            .filter((b) => b.day === picked)
            .map((b) => (
              <ListRow
                key={b.key}
                title={b.name}
                subtitle={'Due · ' + fmt(b.amount)}
                onPress={() => navigation.navigate('Upcoming')}
              />
            ))}
          {transactions
            .filter((t) => !t.deleted_at && t.occurred_on === picked)
            .map((t) => (
              <ListRow
                key={t.id}
                title={t.title}
                subtitle={fmt(t.amount_minor)}
                onPress={()=>void openCalendarItem(t)}
              />
            ))}
        </>
      );
    }
    if (section === 'attention') {
      const alertsCfg = readOptions(alerts);
      const late = bills(plannedPayments, subscriptions, today).filter((b) => b.day < today);
      const low = active.filter(
        (a) => alertsCfg.floors[a.id] && balance(a) < moneyToMinorUnits(alertsCfg.floors[a.id]),
      );
      const base = lastBackup || alertsCfg.backupStart;
      const backupDue =
        base &&
        Number(alertsCfg.backup) > 0 &&
        dayDistance(toDateKey(new Date(base)), today) >= Number(alertsCfg.backup);
      return (
        <>
          {!late.length && !low.length && !backupDue && (
            <Text style={{ color: colors.text }}>You’re all caught up.</Text>
          )}
          {late.slice(0, 10).map((b) => (
            <ListRow
              key={b.key}
              title={b.name}
              subtitle={'Overdue · ' + displayDate(b.day)}
              onPress={() => navigation.navigate('Upcoming')}
            />
          ))}
          {low.map((a) => (
            <ListRow
              key={a.id}
              title={a.name}
              subtitle="Below minimum balance"
              onPress={() => navigation.navigate('Accounts')}
            />
          ))}
          {!!backupDue && <ListRow title="Backup due" onPress={() => navigation.navigate('Settings')} />}
        </>
      );
    }
    const range = priorPeriod(today);
    const before = totals(transactions, range.from, range.to);
    const savings = section === 'savings';
    return (
      <>
        {savings
          ? line('Potential monthly reduction', fmt(Math.round((month.spent * Number(cfg.percent)) / 100)))
          : line('Spending change', fmt(month.spent - before.spent))}
        <Text style={{ color: colors.muted }}>
          {savings
            ? 'Estimate at ' + cfg.percent + '% less spending so far.'
            : 'Compared with last month through ' + displayDate(range.to) + '.'}
        </Text>
        {[...month.categories]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([id, n]) =>
            line(
              categories.find((c) => c.id === id)?.name ?? 'Other',
              fmt(savings ? Math.round((n * Number(cfg.percent)) / 100) : n - (before.categories.get(id) ?? 0)),
            ),
          )}
        {savings && <SecondaryButton title="Adjust estimate" onPress={() => config()} />}
      </>
    );
  }
  return (
    <>
      {section!=='today'||!hasTabs ? <SectionHeader info={section==='savings'?
        'Cutting this month’s spending by '+cfg.percent+'% could save '+fmt(Math.round(month.spent*Number(cfg.percent)/100))+'. The five largest categories show where. Change the percentage in Adjust estimate. No money is moved.':undefined} title={homeSections.find((row) => row[0] === section)?.[1] ?? ''} /> : <View style={{height:8}}/>}
      <Card style={{ paddingVertical: spacing.sm }}>{content()}</Card>
    </>
  );
}
