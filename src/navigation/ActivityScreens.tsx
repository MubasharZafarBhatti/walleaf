import { SearchButton } from './WorkspaceScreens';
import { RefundPanel } from '../features/RefundPanel';
import { MotionView, Reveal, easeLayout } from "../components/Motion";
import { AdaptiveText as Text } from '../components/AdaptiveText';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Popup, usePopup } from '../components/Popup';
import { ScrollView, StyleSheet, FlatList, Pressable, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { AppHeader, Card, EmptyState, ListRow, MoneyText, PrimaryButton, Screen, SecondaryButton, TextField } from '../components/common';
import { useAppDialog } from '../components/dialogs/AppDialogProvider';
import { useAppData } from '../hooks/useAppData';
import { useSubmitGuard } from '../hooks/useSubmitGuard';
import { useDirtyForm } from '../hooks/useDirtyForm';
import { useConfirmActivityChange } from '../hooks/useConfirmOutflow';
import { activityTotals, type DailyActivity, activityDateBounds, activityDisplayLabel, activityOrderSetting, type ActivityOrder, activitySubtitle, legacyReadOnlyMessage, listActivity, ordinaryReadOnlyReason, readPaymentAllocations, readSharedEvent, type ActivityRange, type ActivityRow, type ActivityType, type PaymentAllocationDetail, type SharedEventRecords } from '../services/activity/ActivityService';
import { deleteSharedExpense, sharedReadOnlyReason } from '../services/sharedExpense/SharedExpenseService';
import { deleteTransaction } from '../services/finance/TransactionService';
import { deleteRecordedPayment, readRecordedPaymentDeletion, type RecordedPaymentDeletion } from '../services/planned/RecordedPaymentService';
import { exchangeRateText, formatMoney } from '../utils/money';
import { CurrencyProvider, useAccountLabel } from '../components/CurrencyView';
import { useCurrencyInfo } from '../hooks/useCurrencyInfo';
import { currencyRows } from '../utils/currency';
import { isSettlement, reverseSettlement } from '../services/people/ReverseSettlement';
import { deletePersonEntry, personEntryReadOnlyReason } from '../services/people/PersonService';
import { personEntryDelta, settlementSummary } from '../services/people/PeopleBalanceService';
import type { PersonEntry, Transaction } from '../types/models';
import { quote } from '../features/statement';
import { parseDateKey,addDays,todayLocal,dateKeyToInputDate, displayFullDate, inputDateToDateKey } from '../utils/date';
import { colors, spacing, tones } from '../theme';
import { BackHeader, FormScreen, Picker } from '../components/forms';
import { SharedBillDetail } from '../components/SharedBillDetail';
import { activityIcon, categoryRows } from '../utils/icons';

const typeRows = [['ALL', 'All'], ['EXPENSE', 'Expense'], ['INCOME', 'Income'], ['TRANSFER', 'Move Money'], ['ADJUSTMENT', 'Balance adjustment'], ['PEOPLE', 'People'], ['SHARED', 'Shared']];
const rangeRows = [['ALL', 'All dates'], ['THIS_MONTH', 'This month'], ['LAST_MONTH', 'Last month'], ['LAST_3_MONTHS', 'Last 3 months'], ['LAST_6_MONTHS', 'Last 6 months'], ['THIS_YEAR', 'This year'], ['CUSTOM', 'Custom range']];

/** "16 Nov 2026, 5:05 AM": when the record was created on this device. */
function recordedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}, ${date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
}

const ACTIVITY_PAGE = 100;

function DayHeading({day, totals}:{day:string;totals:DailyActivity[]}) {
  const label = {color:colors.muted,fontSize:14,fontWeight:'400' as const};
  return <View style={{flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:8,paddingVertical:12}}>
    <Text style={label}>{displayFullDate(day)}</Text>
    <View style={{marginLeft:'auto',maxWidth:'100%'}}>
      {totals.map(d=><Text key={d.currency} style={[label,{textAlign:'right'}]}>{d.spent<0?'Net refunds':'Spent'} {formatMoney(Math.abs(d.spent),d.currency)}</Text>)}
    </View>
  </View>;
}

export function ActivityListScreen({ navigation, route }: any) {
  const detail=route?.name==='RangeActivity';
  const initial=detail?route.params:{};
  const [summaryKey,markSummary]=useState('');
  const [daily,setDaily]=useState<DailyActivity[]>([]);
  const [more,setMore]=useState(false);
  const [summaryOpen,setSummaryOpen]=useState(false);
  const { db, transactions, entries, accounts, categories, people, groups, settings, setSetting, refresh,currentDateKey } = useAppData();
  const accountLabel = useAccountLabel();
  const { currencies, viewCurrency } = useCurrencyInfo();
  const query = initial.query ?? '';
  // Saved choice: the list keeps the user's order across restarts until they tap again.
  const savedOrder = detail ? 'DATE' : activityOrderSetting(settings?.activity_sort_order);
  const [order, setOrder] = useState<ActivityOrder>(savedOrder);
  useEffect(() => setOrder(savedOrder), [savedOrder]);
  const toggleOrder = () => {
    const next: ActivityOrder = order === 'DATE' ? 'CREATED' : 'DATE';
    setOrder(next);
    if (db && !detail) void setSetting(db, 'activity_sort_order', next).then(refresh).catch(() => setOrder(order));
  };
  const [type, setType] = useState<ActivityType>(initial.type??'ALL');
  const [range, setRange] = useState<ActivityRange>(detail && initial.from && initial.to?'CUSTOM':'ALL');
  const [from, setFrom] = useState(dateKeyToInputDate(initial.from));
  const [to, setTo] = useState(dateKeyToInputDate(initial.to));
  const [advanced, setAdvanced] = useState(false);
  const selectedIds: string[] | undefined = initial.accountIds;
  const [account, setAccount] = useState<string>(selectedIds?.length?'@home':initial.account??'');
  // The currency filter is offered only once there is more than one currency.
  const [currencyChoice, setCurrencyChoice] = useState<string>(initial.currency??'');
  const currency = currencies.length > 1 ? currencyChoice : '';
  const [category, setCategory] = useState<string>(initial.category??'');
  const [person, setPerson] = useState<string>(initial.person??'');
  const [group, setGroup] = useState<string>(initial.group??'');
  const {showDialog}=useAppDialog();
  const [exporting,setExporting]=useState(false);
  async function exportRange(){
    if(!db||exporting)return;
    setExporting(true);
    try{
      const sharing=await import('expo-sharing');
      const {File,Paths}=await import('expo-file-system');
      if(!await sharing.isAvailableAsync())throw Error();
      const all=await listActivity(db,{type,range,from:inputDateToDateKey(from)??'',to:inputDateToDateKey(to)??'',query,accountId:account==='@home'?'':account,accountIds:account==='@home'?selectedIds:undefined,currency,categoryId:category,personId:person,groupId:group,order});
      const file=new File(Paths.cache,'Walleaf-activity-'+Date.now()+'.csv');
      file.create();
      file.write(['Date,Type,Title,Account,Currency,Activity amount (full bill for splits),Destination,Received currency,Received amount,Account paid for split,Personal share',...all.map(r=>[quote(r.occurred_on),quote(r.label),quote(r.title),quote(r.account_name),quote(r.currency),(r.amount_minor/100).toFixed(2),quote(r.destination_name||''),quote(r.destination_currency||''),r.type==='TRANSFER'?((r.destination_amount_minor??r.amount_minor)/100).toFixed(2):'',r.account_cash_minor==null?'':(r.account_cash_minor/100).toFixed(2),r.personal_share_minor==null?'':(r.personal_share_minor/100).toFixed(2)].join(','))].join('\r\n'));
      await sharing.shareAsync(file.uri,{mimeType:'text/csv',dialogTitle:'Save filtered activity privately'});
    }catch{showDialog({title:'Could not export activity',message:'Try again with a shorter date range.'});}
    finally{setExporting(false);}
  }
  const selection={type,range,from,to,account,category,currencyChoice,person,group};
  const filterKey=JSON.stringify([selection,query,selectedIds,currency,currentDateKey]);
  const previous=useRef(selection);
  const [filterError,setFilterError]=useState('');
  const { ref: popupRef, dismiss: dismissPopup } = usePopup();
  const closeFilters=(apply:boolean)=>{
    if(apply && range==='CUSTOM'){
      const start=inputDateToDateKey(from),end=inputDateToDateKey(to);
      if(!start||!end||start>end){setFilterError('Choose a valid start and end date.');return;}
    }
    dismissPopup(() => {
      if(!apply){
        const old=previous.current;
        setType(old.type);setRange(old.range);setFrom(old.from);setTo(old.to);setAccount(old.account);
        setCategory(old.category);setCurrencyChoice(old.currencyChoice);setPerson(old.person);setGroup(old.group);
      }else{setPageLimit(ACTIVITY_PAGE);}
      setAdvanced(false);setFilterError('');
    });
  };
  const previousCount = useRef(0);
  const [rows, setRows] = useState<ActivityRow[]>([]);
  const [hasSnapshot, setHasSnapshot] = useState(false);
  const hasSnapshotRef = useRef(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [invalidRange, setInvalidRange] = useState(false);
  const [retry, setRetry] = useState(0);
  const focused = useIsFocused();
  // Inputs of the last successful load. While this tab is not visible, a save
  // elsewhere only marks the list stale; it reloads when the tab is shown, so
  // saving an expense does not also re-read the whole history in the background.
  const loadedFor = useRef<unknown[] | null>(null);
  // Years of history can mean thousands of rows; read a page at a time and grow
  // the page when the list nears its end, so low-end phones never load it all at once.
  const [pageLimit, setPageLimit] = useState(ACTIVITY_PAGE);
  const dailyByDate=useMemo(()=>{
    const days=new Map<string,DailyActivity[]>();
    for(const d of daily)days.set(d.day,[...(days.get(d.day)??[]),d]);
    return days;
  },[daily]);
  const totalsCache=useRef<{keys:unknown[];rows:DailyActivity[]}|null>(null);
  useEffect(() => {
    if (!db || advanced) return;
    const inputs = [db, transactions, entries, groups, type, range, from, to, query, account, selectedIds, currency, category, person, group, retry,currentDateKey, pageLimit, order];
    if (hasSnapshotRef.current && (!focused || (loadedFor.current?.length === inputs.length && inputs.every((value, index) => Object.is(value, loadedFor.current![index]))))) return;
    let active = true;
    if (!hasSnapshotRef.current) setLoading(true);
    setError('');
    setInvalidRange(false);
    const filters = { type, range, from: from.trim() ? inputDateToDateKey(from) ?? '' : '', to: to.trim() ? inputDateToDateKey(to) ?? '' : '', query, accountId:account==='@home'?'':account,accountIds:account==='@home'?selectedIds:undefined, currency: currency || undefined, categoryId: category, personId: person, groupId: group, limit: pageLimit, order };
    async function load() {
      try {
        activityDateBounds(filters);
      } catch (e) {
        if (active) { setInvalidRange(true); setError(e instanceof Error ? e.message : 'Check your date range.'); setLoading(false); setRefreshing(false); }
        return;
      }
      try {
        // Totals include the whole day even when it spans several list pages.
        const keys=inputs.slice(0,-2);
        const cache=totalsCache.current;
        const totals=cache && keys.every((k,i)=>Object.is(k,cache.keys[i]))
          ? cache.rows : (await activityTotals(db!,filters)) ?? [];
        if(!active)return;
        totalsCache.current={keys,rows:totals};
        const result=await listActivity(db!,filters);
        if (active) {
          markSummary(filterKey);
          setDaily(totals);
          // Collapse a removed row only when the filters, page and sort are unchanged.
          if (focused && previousCount.current === result.length + 1 &&
              loadedFor.current?.slice(4).every((v,i)=>Object.is(v,inputs[i+4]))) easeLayout();
          previousCount.current = result.length;
          setRows(result);
          loadedFor.current = inputs;
          hasSnapshotRef.current = true;
          setHasSnapshot(true);
          setError('');
        }
      } catch { if (active) setError('Could not load activity. Please try again.'); }
      finally { if (active) { setLoading(false); setRefreshing(false); } }
    }
    void load();
    return () => { active = false; };
  }, [advanced,filterKey,detail,db, focused, transactions, entries, groups, type, range, from, to, query, account, selectedIds, currency, category, person, group, retry,currentDateKey, pageLimit, order]);
  // Stable row renderer: a data refresh elsewhere re-renders this screen's header, not every loaded row.
  const renderRow = useCallback(({ item, index }: { item: ActivityRow; index: number }) => {
    const first = rows[index - 1]?.occurred_on !== item.occurred_on;
    const last = rows[index + 1]?.occurred_on !== item.occurred_on;
    const position = first ? (last ? 'only' : 'first') : (last ? 'last' : 'middle');
    const icon = activityIcon(item);
    return <ListRow card groupPosition={position} icon={icon.name} iconTone={icon.tone} title={item.title} subtitle={item.type==='TRANSFER'?item.account_name+' → '+item.destination_name+(item.destination_amount_minor!=null?' · Received '+formatMoney(item.destination_amount_minor,item.destination_currency):''):activitySubtitle(item, '')} onPress={() => navigation.navigate('ActivityDetail', { kind: item.kind, sourceId: item.source_id })} right={<MoneyText amount={item.source==='REFUND'?-item.amount_minor:item.amount_minor} currency={item.currency} type={item.source==='REFUND'?'positive':item.type === 'EXPENSE' ? 'negative' : item.type === 'INCOME' ? 'positive' : 'neutral'} />} />;
  }, [navigation, rows]);
  const filterSummary = [
    type !== 'ALL' && `Type: ${typeRows.find(([id]) => id === type)?.[1] ?? type}`,
    range !== 'ALL' && `Dates: ${range === 'CUSTOM' ? `${from} to ${to}` : rangeRows.find(([id]) => id === range)?.[1] ?? range}`,
    currency && `Currency: ${currency}`,
    account && `Account: ${(() => { const found = accounts.find((a) => a.id === account); return account==='@home'?'Home accounts':found ? accountLabel(found) : 'Unavailable account'; })()}`,
    category && `Category: ${categories.find((c) => c.id === category)?.name ?? 'Unavailable category'}`,
    person && `Person: ${people.find((p) => p.id === person)?.name ?? 'Unavailable person'}`,
    group && `Group: ${groups.find((g) => g.id === group)?.name ?? 'Unavailable group'}`,
  ].filter(Boolean).join(' | ');
  const count=filterSummary?filterSummary.split(' | ').length:0;
  const byCurrency=new Map<string,{spent:number;earned:number;count:number}>();
  const showRange=detail || range!=='ALL';
  if(showRange) for(const d of daily){
    const total=byCurrency.get(d.currency)??{spent:0,earned:0,count:0};
    total.spent+=d.spent;total.earned+=d.earned;total.count+=d.count;
    byCurrency.set(d.currency,total);
  }
  if(!byCurrency.size)byCurrency.set(currency||viewCurrency,{spent:0,earned:0,count:0});
  const bounds=range==='CUSTOM'?{from:inputDateToDateKey(from),to:inputDateToDateKey(to)}:activityDateBounds({range});
  const heading=bounds?.from && bounds?.to && bounds.from!==bounds.to && bounds.from.slice(0,7)===bounds.to.slice(0,7)
    ? Number(bounds.from.slice(-2))+'–'+Number(bounds.to.slice(-2))+' '+parseDateKey(bounds.from).toLocaleDateString(undefined,{month:'short'})+' '+bounds.from.slice(0,4)
    : bounds?.from && bounds?.to ? displayFullDate(bounds.from)+(bounds.from===bounds.to?'':' – '+displayFullDate(bounds.to)):'All dates';
  const search = <SearchButton navigation={navigation} scope="activity" filters={{type, range, from:inputDateToDateKey(from)??'',to:inputDateToDateKey(to)??'',accountId:account==='@home'?'':account,accountIds:account==='@home'?selectedIds:undefined,currency,categoryId:category,personId:person,groupId:group,order}}/>;
  return <Screen>
    {detail?<BackHeader title="Transactions" action={<View style={{flexDirection:'row'}}>{!!daily.length && !error && <Pressable accessibilityRole="button" accessibilityLabel="Export filtered CSV" disabled={exporting} onPress={exportRange} style={{padding:12}}><Ionicons name="download-outline" size={20} color={colors.primary}/></Pressable>}{search}</View>}/>:<AppHeader title="Activity" action={<View style={{flexDirection:'row'}}><Pressable accessibilityLabel="Manage categories" accessibilityRole="button" style={{padding: 12}} onPress={() => navigation.navigate('Categories')}><Ionicons name="pricetags-outline" color={colors.primary} size={22} /></Pressable>{search}</View>} />}
    <FlatList
      data={rows}
      showsVerticalScrollIndicator={false}
      refreshing={refreshing}
      onRefresh={() => { setRefreshing(true); setRetry((value) => value + 1); }}
      contentContainerStyle={{ paddingBottom: spacing.xxl }}
      keyExtractor={(item) => item.id}
      keyboardShouldPersistTaps="handled"
      onEndReachedThreshold={0.5}
      onEndReached={() => { if (rows.length >= pageLimit) setPageLimit((value) => value + ACTIVITY_PAGE); }}
      ListHeaderComponent={<View>
        {/* Type and date range live in the Filter panel so the list starts higher on small screens. */}
        {/* Two equal halves, so neither button changes size when its label changes. */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <View style={{ flex: 1 }}><SecondaryButton compact icon="options-outline" title={count?'Filter · '+count:'Filter'} onPress={()=>{previous.current=selection;setMore(!!(currencyChoice||person||group));setAdvanced(true)}} /></View>
          <View style={{ flex: 1 }}>
            <SecondaryButton
              compact
              icon="swap-vertical-outline"
              title={order === 'DATE' ? 'By Date' : 'By Entry'}
              accessibilityLabel={order === 'DATE' ? 'Sorted by date. Tap to sort by entry time' : 'Sorted by entry time. Tap to sort by date'}
              onPress={toggleOrder}
            />
          </View>
        </View>
        {advanced ? <Popup ref={popupRef} onRequestClose={()=>closeFilters(false)}>
          <View style={{flex:1,backgroundColor:tones.scrim,justifyContent:'center',padding:18}}>
          <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Dismiss filters" onPress={()=>closeFilters(false)}/>
          <MotionView enter effect="pop" style={{backgroundColor:colors.background,padding:16,width:'100%',alignSelf:'center',maxWidth:520,maxHeight:'90%',borderRadius:20}}>
          <Text style={{color:colors.text,fontSize:20,fontWeight:'600',marginBottom:12}}>Filters</Text>
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <Picker label="Type" value={type} setValue={(value) => setType(value as ActivityType)} rows={typeRows} />
          <Picker label="Date range" value={range} setValue={(value) => {
            if(['DAY','YESTERDAY','WEEK'].includes(value)){
              const end=addDays(todayLocal(),value==='YESTERDAY'?-1:0);
              setFrom(dateKeyToInputDate(addDays(end,value==='WEEK'?-6:0)));setTo(dateKeyToInputDate(end));setRange('CUSTOM');
            }else setRange(value as ActivityRange);
          }} rows={[rangeRows[0],['DAY','Today'],['YESTERDAY','Yesterday'],['WEEK','Last 7 days'],...rangeRows.slice(1)]} />
          <Reveal open={range==='CUSTOM'} origin="left">
            <TextField label="From" placeholder="DD-MM-YYYY" value={from} onChangeText={setFrom} />
            <TextField label="To" placeholder="DD-MM-YYYY" value={to} onChangeText={setTo} />

          </Reveal>

          <Picker label="Account" value={account} setValue={setAccount} rows={ [['', 'All accounts'], ...(selectedIds?.length?[['@home','Home accounts']]:[]), ...accounts.map((a) => [a.id, accountLabel(a)])] } />
           <Picker label="Category" value={category} setValue={setCategory} rows={ [['', 'All categories'], ...categoryRows(categories.filter((c) => !c.is_archived || c.id === category))] } />
          <SecondaryButton expanded={more} title={more?'Fewer filters':'More filters'} onPress={()=>setMore(!more)}/>
          <Reveal open={more}>
          {currencies.length > 1 ? <Picker label="Currency" value={currency} setValue={setCurrencyChoice} rows={[['', 'All currencies'], ...currencies.map((code) => [code, currencyRows.find(([id]) => id === code)?.[1] ?? code])]} /> : null}
          <Picker label="Person" value={person} setValue={setPerson} rows={ [['', 'All people'], ...people.map((p) => [p.id, p.name])] } />
          <Picker label="Group" value={group} setValue={setGroup} rows={ [['', 'All groups'], ...groups.map((g) => [g.id, g.name])] } />
          </Reveal>
          </ScrollView>
          {!!filterError&&<Text style={{color:colors.negative}}>{filterError}</Text>}
          <View style={{flexDirection:'row',gap:8}}><View style={{flex:1}}><SecondaryButton title="Clear filters" onPress={() => { setAccount(''); setCurrencyChoice(''); setCategory(''); setPerson(''); setGroup(''); setType('ALL'); setRange('ALL'); }} /></View><View style={{flex:1}}><PrimaryButton title="Apply filters" onPress={()=>closeFilters(true)}/></View></View>
          </MotionView></View></Popup> : null}
        {showRange && !error && !advanced && summaryKey===filterKey && <>
          <Pressable accessibilityRole="button" accessibilityState={{expanded:summaryOpen}}
            accessibilityHint="Show entry count, income and net" disabled={!daily.length && detail}
            onPress={()=>setSummaryOpen(v=>!v)}
            style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:6,minHeight:44,paddingVertical:6}}>
            <Text style={{fontSize:14,fontWeight:'600',color:colors.text}}>{heading}</Text>
            <View style={{marginLeft:'auto',maxWidth:'100%'}}>
              {[...byCurrency].map(([code,total])=><Text key={code} style={{textAlign:'right',fontWeight:'600',color:colors.text}}>{total.spent<0?'Net refunds':'Spent'} {formatMoney(Math.abs(total.spent),code)}</Text>)}
            </View>
            {(!!daily.length || !detail) && <Ionicons name={summaryOpen?'chevron-up':'chevron-down'} size={14} color={colors.primary}/>}
          </Pressable>
          <Reveal open={summaryOpen && (!!daily.length || !detail)}>
            {[...byCurrency].map(([code,t])=><View key={code} style={{marginBottom:8}}>
              <Text style={{color:colors.muted}}>{t.count} {t.count===1?'entry':'entries'} · {code}</Text>
              <Text style={{color:colors.text}}>Income {formatMoney(t.earned,code)} · Net {formatMoney(t.earned-t.spent,code)}</Text>
            </View>)}
            {!detail && <SecondaryButton title="Clear date range" onPress={()=>{setRange('ALL');setSummaryOpen(false)}}/>}
            {!detail && bounds?.from && bounds?.to && <SecondaryButton title="View range summary" onPress={()=>navigation.navigate('RangeActivity',{...selection,...bounds,currency,query})}/>}
          </Reveal>
        </>}
        {!advanced&&filterSummary.split(' | ').some(t=>t&&!t.startsWith('Dates:'))&&<MotionView enter trigger={filterSummary} style={{flexDirection:'row',flexWrap:'wrap',gap:6,marginBottom:8}}>
          {filterSummary.split(' | ').filter(tag=>!tag.startsWith('Dates:')).map(tag=><Pressable key={tag} accessibilityRole="button" accessibilityLabel={'Remove '+tag}
            style={{paddingHorizontal:10,minHeight:44,justifyContent:'center',maxWidth:'100%',backgroundColor:colors.surface,borderRadius:16}}
            onPress={()=>{easeLayout();switch(tag.split(':')[0]){
              case 'Type':setType('ALL');break;case 'Currency':setCurrencyChoice('');break;
              case 'Account':setAccount('');break;case 'Category':setCategory('');break;case 'Person':setPerson('');break;case 'Group':setGroup('');break;
            }}}><Text style={{color:colors.primary}}>{tag} ×</Text></Pressable>)}
        </MotionView>}
        {error ? <Text accessibilityRole="alert" style={{ color: colors.negative }}>{error}</Text> : null}
        {error && !invalidRange ? <SecondaryButton title="Retry" onPress={() => setRetry((value) => value + 1)} /> : null}
      </View>}
      ListEmptyComponent={<EmptyState title={!hasSnapshot && loading ? 'Loading activity...' : invalidRange ? 'Check your date range.' : !hasSnapshot && error ? 'Activity unavailable.' : query.trim() || type !== 'ALL' || range !== 'ALL' || account || currency || category || person || group ? 'No matching activity.' : 'No activity yet.'} subtitle="Expenses, income, money moved, People and shared bills appear here." />}
      renderItem={info=>{
        const day=info.item.occurred_on;
        const heading=!(bounds?.from && bounds.from===bounds.to && summaryKey===filterKey) && (info.index===0 || (info.index>0 && rows[info.index-1]?.occurred_on!==day));
        const row=renderRow(info);
        return heading?<><DayHeading day={day} totals={dailyByDate.get(day)??[]}/>{row}</>:row;
      }}
    />
  </Screen>;
}

type Detail = { row: ActivityRow; transaction?: Transaction; entry?: PersonEntry; shared?: SharedEventRecords; allocations?: PaymentAllocationDetail[]; subscriptionId?: string; paymentDeletion?: RecordedPaymentDeletion; reason: string | null };

export function ActivityDetailScreen({ navigation, route }: any) {
  const { db, transactions, entries, refresh } = useAppData();
  const accountLabel = useAccountLabel();
  const focused = useIsFocused();
  const { confirm, showDialog } = useAppDialog();
  const form = useSubmitGuard(refresh);
  const dirty = useDirtyForm(false, form.isSaving);
  const confirmChange = useConfirmActivityChange();
  const [refundActive,setRefundActive]=useState(false);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const { kind, sourceId } = route.params;
  useEffect(() => {
    if (!db || !focused) return;
    let active = true;
    setDetail(null);
    setError('');
    async function load() {
      try {
        let row = (await listActivity(db!, { activityId: `${kind}:${sourceId}` }))[0];
        // Home's raw transaction row can point to a shared child. Resolve only explicit links.
        if (!row && kind === 'transaction') {
          const tx = await db!.getFirstAsync<Transaction>('SELECT * FROM transactions WHERE id = ? AND deleted_at IS NULL;', sourceId);
          if (tx) {
            const linked = await db!.getAllAsync<{ id: string }>('SELECT id FROM split_groups WHERE deleted_at IS NULL AND (id = ? OR financial_event_id = ?);', tx.group_id ?? null, tx.financial_event_id ?? null);
            if (linked.length === 1) row = (await listActivity(db!, { activityId: `shared:${linked[0].id}` }))[0];
          }
        }
        // A People history row can be one share of a split/group bill: open that bill.
        if (!row && kind === 'person') {
          const linkedEntry = await db!.getFirstAsync<PersonEntry>('SELECT * FROM person_entries WHERE id = ? AND deleted_at IS NULL;', sourceId);
          if (linkedEntry && (linkedEntry.split_group_id || linkedEntry.financial_event_id)) {
            const linked = await db!.getAllAsync<{ id: string }>('SELECT id FROM split_groups WHERE deleted_at IS NULL AND (id = ? OR financial_event_id = ?);', linkedEntry.split_group_id ?? null, linkedEntry.financial_event_id ?? null);
            if (linked.length === 1) row = (await listActivity(db!, { activityId: `shared:${linked[0].id}` }))[0];
          }
        }
        if (!row) throw new Error('Activity is unavailable. Return to Transactions and refresh.');
        let value: Detail;
        if (row.kind === 'shared') {
          const shared = await readSharedEvent(db!, row.source_id);
          value = { row, shared, reason: await sharedReadOnlyReason(db!, shared) };
        } else if (row.kind === 'transaction') {
          const transaction = await db!.getFirstAsync<Transaction>('SELECT * FROM transactions WHERE id = ? AND deleted_at IS NULL;', row.source_id);
          if (!transaction) throw new Error('Activity no longer exists.');
          value = { row, transaction, reason: await ordinaryReadOnlyReason(db!, transaction) };
          if (transaction.source === 'PLANNED' || transaction.source === 'SUBSCRIPTION') {
            try { value.paymentDeletion = await readRecordedPaymentDeletion(db!, transaction.id); }
            catch { /* Unlinked/ambiguous historical payments remain read-only. */ }
          }
          if (transaction.source === 'SUBSCRIPTION' && transaction.type === 'EXPENSE') {
            const payment = await db!.getFirstAsync<{ subscription_id: string }>('SELECT subscription_id FROM subscription_payments WHERE transaction_id = ? AND id = ?;', transaction.id, transaction.financial_event_id ?? null);
            value.subscriptionId = payment?.subscription_id;
          }
        } else {
          const entry = await db!.getFirstAsync<PersonEntry>('SELECT * FROM person_entries WHERE id = ?;', row.source_id);
          const allocations = row.label.endsWith('for shared bills') ? await readPaymentAllocations(db!, row.source_id) : [];
          value = { row, entry: entry ?? undefined, allocations, reason: allocations.length ? 'This payment is applied to the shared bills shown above. It is one People/account movement; applying earlier money never records it again. Reconciled bills and payments are read-only.' : entry ? await personEntryReadOnlyReason(db!, entry) : 'This People record no longer exists.' };
        }
        if (active) setDetail(value);
      } catch (e) { if (active) setError(e instanceof Error ? e.message : 'Could not load activity.'); }
    }
    void load();
    return () => { active = false; };
  }, [db, focused, kind, sourceId, transactions, entries, retry]);
  const remove = () => form.submit(async () => {
    if (!db || !detail || (detail.reason && !detail.paymentDeletion)) return;
    if (detail.entry && detail.row.kind === 'person') {
      const entry = detail.entry;
      const amount = formatMoney(entry.amount_minor, detail.row.currency);
      const outflow = personEntryDelta(entry.type, entry.amount_minor) > 0;
      if (!await confirm({ title: 'Delete People record?', message: `This removes ${amount} ${outflow ? 'given to' : 'received from'} ${detail.row.person_name}. ${outflow ? `${amount} goes back into ${detail.row.account_name}` : `${amount} is taken back out of ${detail.row.account_name}`}, and ${detail.row.person_name}'s balance updates. Spending is not affected.`, destructive: true, cancelText: 'Cancel', confirmText: 'Delete' })) return;
      try {
        await deletePersonEntry(db, entry.id, entry.updated_at);
        await form.saved('People record deleted', () => dirty.leave(() => navigation.goBack()), true);
      } catch (e) { showDialog({ title: 'Could not delete', message: e instanceof Error ? e.message : 'Your records were kept. Please reopen this record.' }); }
      return;
    }
    if (detail.paymentDeletion) {
      const payment = detail.paymentDeletion;
      const amount = formatMoney(payment.transaction.amount_minor, detail.row.currency);
      const effect = payment.transaction.type === 'INCOME' ? `This removes ${amount} of income and deducts it from ${detail.row.account_name}.` : `This restores ${amount} to ${detail.row.account_name} and removes the recorded personal expense.`;
      if (!await confirm({ title: 'Delete Transaction?', message: `${effect} Spending Plan and Insights will update. ${payment.explanation} The tracking template and unrelated occurrences will be kept.`, destructive: true, confirmText: 'Delete Transaction', cancelText: 'Cancel' })) return;
      try {
        if (!await confirmChange([payment.transaction], [], [], [])) return;
        await deleteRecordedPayment(db, payment);
        await form.saved('Transaction deleted', () => dirty.leave(() => navigation.goBack()), true);
      } catch (e) { showDialog({ title: 'Could not delete', message: e instanceof Error ? e.message : 'Your records were kept. Please reopen this transaction.' }); }
      return;
    }
    if (!await confirm({ title: detail.shared ? 'Delete shared expense?' : 'Delete transaction?', message: 'This will remove this activity and update related balances. Unrelated repayments will be kept.', destructive: true, cancelText: 'Cancel', confirmText: 'Delete' })) return;
    try {
      if (detail.shared) await deleteSharedExpense(db, detail.shared.split.id, detail.shared.split.updated_at);
      else if (detail.transaction) {
        if (!await confirmChange([detail.transaction], [], [], [])) return;
        await deleteTransaction(db, detail.transaction.id, detail.transaction.updated_at);
      }
      await form.saved(detail.transaction ? 'Deleted · Undo in More → Recently deleted' : 'Activity deleted', () => dirty.leave(() => navigation.goBack()), true);
    } catch (e) { showDialog({ title: 'Could not delete', message: e instanceof Error ? e.message : 'Please reopen this activity.' }); }
  });
  if (!detail) return <FormScreen title="Activity"><EmptyState title={error || 'Loading activity...'} />{error ? <SecondaryButton title="Retry" onPress={() => setRetry(retry + 1)} /> : null}</FormScreen>;
  const { row, shared, reason, transaction } = detail;
  const undo = (entry: PersonEntry) => form.submit(async () => {
    if (!db) return;
    const delta = personEntryDelta(entry.type, entry.amount_minor);
    const cash = entry.settlement_cash_minor ?? entry.amount_minor;
    if (!await confirm({ title: 'Undo settlement?', destructive: true, confirmText: 'Undo settlement',
      message: `${row.account_name} will ${delta > 0 ? 'gain' : 'lose'} ${formatMoney(cash,row.currency)}. This reverses ${formatMoney(entry.amount_minor,row.currency)} of the balance with ${row.person_name}.${detail.allocations?.length ? ' The linked group amounts will reopen.' : ''} This changes your records only.`,
    })) return;
    try {
      await reverseSettlement(db,entry);
      await form.saved('Settlement reversed', () => dirty.leave(() => navigation.goBack()), true);
    } catch (e) { showDialog({ title: 'Could not undo', message: e instanceof Error ? e.message : 'Reopen the payment.' }); }
  });
  // A record is always shown in the currency of its account.
  return <FormScreen title={row.title}>
    <CurrencyProvider currency={row.currency}>
    <Card>
      <Text style={{ color: colors.muted }}>{shared ? 'Full bill' : activityDisplayLabel(row)}</Text>
      <View style={{ alignItems: 'center' }}>
      {row.source === 'PLANNED' ? <Text style={{ color: colors.text }}>Planned payment occurrence</Text> : null}
      {row.source === 'SUBSCRIPTION' ? <Text style={{ color: colors.text }}>Subscription payment</Text> : null}
      {detail.subscriptionId ? <SecondaryButton title="View Subscription" onPress={() => navigation.navigate('SubscriptionDetail', { subscriptionId: detail.subscriptionId })} /> : null}
       <MoneyText amount={row.source==='REFUND'?-row.amount_minor:row.amount_minor} style={{ fontSize: 28, textAlign: 'center' }} />
      <Text style={{ color: colors.text, textAlign: 'center' }}>{displayFullDate(row.occurred_on)}</Text>
      {detail.entry?.settlement_cash_minor != null ? (
        <Text style={{ color: colors.text, marginTop: spacing.sm, textAlign: 'center' }}>
          {settlementSummary(personEntryDelta(detail.entry.type, detail.entry.amount_minor) < 0, detail.entry.amount_minor, detail.entry.settlement_cash_minor, row.currency)}
        </Text>
      ) : null}
      {row.category_name ? <Text style={{ color: colors.text, textAlign: 'center' }}>{row.category_name}</Text> : null}
      {row.person_name && !shared ? <Text style={{ color: colors.text, textAlign: 'center' }}>{row.person_name}</Text> : null}
      {!shared ? <Text style={{ color: colors.text, textAlign: 'center' }}>Account: {accountLabel({ name: row.account_name, currency: row.currency })}</Text> : null}
      {transaction?.type === 'TRANSFER' ? <><Text style={{ color: colors.text, textAlign: 'center' }}>To: {accountLabel({ name: row.destination_name, currency: row.destination_currency || row.currency })}</Text>{transaction.destination_amount_minor != null ? <>
        <Text style={{ color: colors.text, textAlign: 'center' }}>Received: {formatMoney(transaction.destination_amount_minor, row.destination_currency)}</Text>
        <Text style={{ textAlign: 'center', color: colors.muted }}>{exchangeRateText(row.currency, row.destination_currency, transaction.amount_minor, transaction.destination_amount_minor)}</Text>
        <Text style={{ color: colors.text, textAlign: 'center' }}>Currency exchange between your own accounts. No expense, income, budget or People effect.</Text>
      </> : <Text style={{ color: colors.text, textAlign: 'center' }}>No expense, income, budget or People effect.</Text>}</> : null}
      {transaction?.type === 'ADJUSTMENT' ? <Text style={{ color: colors.text, textAlign: 'center' }}>This account correction is not income, expense, budget spending or People activity.</Text> : null}
      {shared ? <>
        {row.group_name ? <Text style={{ color: colors.text, textAlign: 'center' }}>Group: {row.group_name}</Text> : null}
      </> : null}
      <Text style={{ marginTop: spacing.md, textAlign: 'center', color: colors.text }}>{row.title}</Text>
      {row.note ? <Text style={{ color: colors.text, marginTop: spacing.sm, textAlign: 'center' }}>Note: {row.note}</Text> : null}
      {row.created_at ? <Text style={{ marginTop: spacing.sm, textAlign: 'center', color: colors.muted }}>Recorded {recordedAt(row.created_at)}</Text> : null}
      </View>
      {shared && reason !== legacyReadOnlyMessage ? <SharedBillDetail records={shared} accountName={row.account_name ? accountLabel({ name: row.account_name, currency: row.currency }) : row.account_name} /> : shared?.participants.map((p) => <ListRow key={p.id} card icon={p.is_self ? 'person-circle-outline' : 'person-outline'} title={p.is_self ? 'You' : p.name} right={<MoneyText amount={p.share_minor} />} />)}
      {detail.allocations?.length ? <>
        <Text style={{ color: colors.text, marginTop: spacing.md }}>Applied to shared bills</Text>
        {detail.allocations.map((allocation) => <ListRow key={allocation.id} card icon="people-outline" title={allocation.expense_title} subtitle={`${allocation.group_name} | ${displayFullDate(allocation.occurred_on)}`} right={<MoneyText amount={allocation.amount_minor} />} onPress={allocation.group_id ? () => navigation.navigate('GroupDetail', { groupId: allocation.group_id }) : undefined} />)}
        <Text style={{ color: colors.text }}>These amounts show the debt cleared on each bill. Cash moves only once.</Text>
        {detail.entry ? <Text style={{ color: colors.text }}>Global People label: {detail.entry.type === 'GIVEN' || detail.entry.type === 'PAID_BACK' ? 'Given' : detail.entry.type === 'BORROWED_FROM' || detail.entry.type === 'RECEIVED_BACK' ? 'Received' : 'Adjustment'}</Text> : null}
      </> : null}
    </Card>
    {transaction && (transaction.source==='REFUND'||(transaction.source==='MANUAL'&&transaction.type==='EXPENSE'&&!transaction.group_id)) && <RefundPanel onActive={setRefundActive} key={transaction.id} transaction={transaction} currency={row.currency} back={()=>navigation.goBack()}/>}
    {refundActive?null:reason ? <Text style={{ color: colors.muted }}>{detail.paymentDeletion ? 'Edit future tracking separately. Delete Transaction removes only this recorded payment and its occurrence history.' : reason}</Text> : <>
      <PrimaryButton title={shared ? 'Edit Shared Expense' : 'Edit'} disabled={form.saving} onPress={() => shared ? navigation.navigate('Split', { shared }) : detail.entry && row.kind === 'person' ? navigation.navigate('PersonEntryForm', { personId: detail.entry.person_id, entry: detail.entry }) : navigation.navigate('TransactionForm', { transaction })} />
      {transaction && transaction.source==='MANUAL' && transaction.type!=='ADJUSTMENT' && <SecondaryButton title="Duplicate transaction" disabled={form.saving}
        onPress={()=>navigation.navigate('TransactionForm',{ type:transaction.type,accountId:transaction.account_id,
          copy:{amount:String(transaction.amount_minor/100),title:transaction.title,note:transaction.note,category:transaction.category_id,
            dest:transaction.destination_account_id,received:transaction.destination_amount_minor?String(transaction.destination_amount_minor/100):''} })}/>}
      <SecondaryButton title={shared ? 'Delete Shared Expense' : 'Delete'} disabled={form.saving} onPress={remove} />
    </>}
    {detail.entry && isSettlement(detail.entry) && (!detail.allocations?.length || detail.entry.settlement_cash_minor != null || detail.entry.id.startsWith('settled_')) ?
      <SecondaryButton title="Undo settlement" disabled={form.saving} onPress={() => undo(detail.entry!)} /> : null}
    {detail.paymentDeletion ? <SecondaryButton title="Delete Transaction" disabled={form.saving} onPress={remove} /> : null}
    </CurrencyProvider>
  </FormScreen>;
}
