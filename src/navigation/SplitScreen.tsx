import { Reveal, MotionView } from "../components/Motion";
import { AdaptiveText as Text, useDisplayScale } from '../components/AdaptiveText';
import { themedStyles, elevation, tones , colors, radius, spacing } from '../theme';
import { useState } from 'react';
import { PressableScale } from "../components/PressableScale";
import { useWindowDimensions, StyleSheet, View } from 'react-native';
import { Card, PrimaryButton, SecondaryButton, SectionHeader, TextField } from '../components/common';
import { FormScreen, Picker, SaveIssues } from '../components/forms';
import { PeopleMultiPicker } from '../components/PeopleMultiPicker';
import { SharedBillSummary, type SharedBillResult } from '../components/SharedBillSummary';
import { useAppDialog } from '../components/dialogs/AppDialogProvider';
import { useAppData } from '../hooks/useAppData';
import { useCurrencyInfo } from '../hooks/useCurrencyInfo';
import { useAccountLabel, useMoneyLabel } from '../components/CurrencyView';
import { currencyRows } from '../utils/currency';
import { useSubmitGuard } from '../hooks/useSubmitGuard';
import { useDirtyForm } from '../hooks/useDirtyForm';
import { useConfirmActivityChange, useConfirmOutflow } from '../hooks/useConfirmOutflow';
import { previewSharedExpensePosting, reopenSharedExpenseInput, saveSharedExpensePosting, updateSharedExpense, type SharedExpensePostingInput } from '../services/sharedExpense/SharedExpenseService';
import { calculateSplit, distributeRemainder, type SplitMethod, type SplitParticipantInput } from '../services/split/SplitService';
import { calculateSharedBill, exactSum, personIdentity, type Contribution } from '../services/split/SharedBillCalculation';
import type { SharedEventRecords } from '../services/activity/ActivityService';
import type { PersonEntry, Transaction } from '../types/models';
import { dateKeyToInputDate, inputDateToDateKey } from '../utils/date';
import { formatMoney, minorUnitsToMoney, moneyToMinorUnits } from '../utils/money';
import { makeId } from '../utils/id';
import type { AppDb } from '../database/database';
import { categoryIcon } from '../utils/icons';
import { defaultAccountId } from '../services/accounts/AccountService';

function participantLabel(participant: Pick<SplitParticipantInput, 'name' | 'isSelf'>) {
  return participant.isSelf ? 'You' : /^(?:me|you)$/i.test(participant.name.trim()) ? `${participant.name} (person)` : participant.name;
}

export function SplitScreen({ navigation, route }: any) {
  const { db, repo, accounts, categories, refresh, groups, groupMembers, people, allPeople, settings } = useAppData();
  const { showDialog, confirm } = useAppDialog();
  const original = route.params?.shared as SharedEventRecords | undefined;
  const [source] = useState(() => original ? reopenSharedExpenseInput(original) : undefined);
  const groupId = (original?.split.group_id ?? route.params?.groupId) as string | undefined;
  const group = groups.find(item => item.id === groupId);
  const members = groupMembers.filter(member => member.group_id === groupId);
  const groupPeople = people.filter(person => members.some(member => !member.is_self && member.person_id === person.id));
  const availablePeople = group ? groupPeople : people;
  const selfIsCurrentMember = !group || members.some(member => member.is_self);
  const expenseCategories = categories.filter(category => category.type === 'EXPENSE' && !category.is_archived);
  const categoryChoices = original?.split.category_id && !expenseCategories.some(category => category.id === original.split.category_id)
    ? [...expenseCategories, ...categories.filter(category => category.id === original.split.category_id)] : expenseCategories;
  const [amount, setAmount] = useState(original ? minorUnitsToMoney(original.split.total_amount_minor) : '');
  const [title, setTitle] = useState(original?.split.title ?? '');
  // Start on today, as the date field would: an untouched new split is not an unsaved change.
  const [date, setDate] = useState(original ? dateKeyToInputDate(original.split.occurred_on) : dateKeyToInputDate());
  const [accountId, setAccountId] = useState(original?.split.account_id ?? defaultAccountId(accounts, settings));
  const { currencies, mainCurrency, accountCurrency } = useCurrencyInfo();
  const accountLabel = useAccountLabel();
  const moneyLabel = useMoneyLabel();
  // A bill is in one currency: the account you paid from, or (when someone else
  // paid) the currency chosen for it. Every share and balance uses that currency.
  const [billCurrency, setBillCurrency] = useState(() => accountCurrency.get(original?.split.account_id ?? accountId ?? '') ?? mainCurrency);
  const [categoryId, setCategoryId] = useState<string | undefined>(original?.split.category_id ?? undefined);
  const [payerId, setPayerId] = useState(source?.payers?.[0]?.identity ?? (original && !original.split.payer_is_self ? personIdentity(original.split.payer_person_id!) : 'SELF'));
  const [payerMode, setPayerMode] = useState<'one' | 'multiple'>(() => source?.payers && source.payers.length > 1 ? 'multiple' : 'one');
  const [payerIds, setPayerIds] = useState<string[]>(source?.payers?.map(row => row.identity) ?? [payerId]);
  const [paidValues, setPaidValues] = useState<Record<string, string>>(Object.fromEntries(source?.payers?.map(row => [row.identity, minorUnitsToMoney(row.paidMinor)]) ?? []));
  const { width } = useWindowDimensions();
  const fontScale = useDisplayScale();
  const twoColumns = width / Math.max(1, fontScale) < 384;
  const [method, setMethod] = useState<SplitMethod>(source?.editor?.method ?? (original ? 'Exact' : 'Equal'));
  const [common, setCommon] = useState(source?.editor?.commonCostMinor ? minorUnitsToMoney(source.editor.commonCostMinor) : '');
  const [participants, setParticipants] = useState<SplitParticipantInput[]>(() => source?.shares.map(share => ({ key: share.isSelf ? 'SELF' : personIdentity(share.personId!), name: share.isSelf ? 'You' : allPeople.find(person => person.id === share.personId)?.name ?? share.name, isSelf: share.isSelf, personId: share.personId ?? undefined })) ?? (selfIsCurrentMember ? [{ key: 'SELF', name: 'You', isSelf: true }] : groupPeople.map(person => ({ key: personIdentity(person.id), name: person.name, personId: person.id, isSelf: false }))));
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(participants.map((participant, index) => [participant.key, source?.editor?.values[index] ?? (original ? minorUnitsToMoney(source!.shares[index].shareMinor) : '')])));
  const [customizing, setCustomizing] = useState(!!source?.customUserSettlement);
  // Everyone settles through this person: a saved bill's own, or the group's for a new bill.
  const [collector, setCollector] = useState<string>(source?.collector ?? (original ? '' : route.params?.collector ?? ''));
  const [customValues, setCustomValues] = useState<Record<string, string>>(Object.fromEntries(source?.customUserSettlement?.map(row => [row.identity, minorUnitsToMoney(row.amountMinor)]) ?? []));
  const [newPersonName, setNewPersonName] = useState('');
  const [stagedIds, setStagedIds] = useState(new Set<string>());
  const form = useSubmitGuard(refresh);
  const confirmOutflow = useConfirmOutflow();
  const confirmChange = useConfirmActivityChange();
  // Someone else paid: the bill is kept with your preferred account in its currency.
  const recordAccountFor = (code: string) => {
    const preferred = defaultAccountId(accounts, settings);
    return (accounts.find(account => account.id === preferred && account.currency === code) ?? accounts.find(account => account.currency === code && !account.is_archived))?.id;
  };
  const payerUsesAccount = () => payerMode === 'one' ? payerId === 'SELF' : payerIds.includes('SELF') && (moneyToMinorUnits(paidValues.SELF ?? '') ?? 0) > 0;
  const paidFromCurrency = accountCurrency.get(accountId ?? '');
  const lockedCurrency = original ? accountCurrency.get(original.split.account_id) : undefined;
  const currency = lockedCurrency ?? (payerUsesAccount() ? paidFromCurrency : undefined) ?? billCurrency;
  const fmt = (value: number) => formatMoney(value, currency);
  const snapshot = JSON.stringify([amount, title, date, accountId, billCurrency, categoryId, payerMode === "one" ? payerId : payerIds.map(id=>[id,paidValues[id]]), method, common, participants.map(p=>[p.key,method==="Equal"?"":values[p.key]??""]), customizing, customizing ? customValues : null, collector]);
  const [baseline] = useState(snapshot);
  const dirty = useDirtyForm(snapshot !== baseline || !!newPersonName.trim(), form.isSaving);
  const totalMinor = moneyToMinorUnits(amount);
  const commonMinor = method === 'Exact' && common.trim() ? moneyToMinorUnits(common) : 0;
  const displayedCommon = Number.isSafeInteger(commonMinor) && commonMinor >= 0 ? commonMinor : 0;
  const result = calculateSplit({ totalMinor, method, participants, values, commonCostMinor: commonMinor, minimumParticipants: 1 });
  const unfinished = participants.filter(p=>!(values[p.key]??'').trim());
  const canAssign = method==='Exact' && unfinished.length>0 && Number.isSafeInteger(totalMinor) && totalMinor>0 &&
    Number.isSafeInteger(commonMinor) && commonMinor>=0 && Number.isSafeInteger(result.remainingMinor) && result.remainingMinor>=0 &&
    participants.every(p=>!(values[p.key]??'').trim() || Number.isSafeInteger(moneyToMinorUnits(values[p.key])));
  function assignRemaining(){
    if(!canAssign)return;
    const amounts=distributeRemainder(result.remainingMinor,unfinished.length);
    setValues(old=>({...old,...Object.fromEntries(unfinished.map((p,i)=>[p.key,minorUnitsToMoney(amounts[i])]))}));
    resetCustom();
  }
  const payerChoices = [{ id: 'SELF', name: 'You (me)' }, ...availablePeople.map(person => ({ id: personIdentity(person.id), name: person.name }))];
  for (const p of participants) if(p.personId && stagedIds.has(p.personId)) payerChoices.push({id:p.key,name:p.name});
  for (const id of source?.payers?.map(row => row.identity) ?? (original?.split.payer_person_id ? [personIdentity(original.split.payer_person_id)] : [])) {
    if (!payerChoices.some(row => row.id === id)) payerChoices.push({ id, name: allPeople.find(person => personIdentity(person.id) === id)?.name ?? original?.split.payer_name ?? 'Historical person' });
  }
  const label = (id: string) => id === 'SELF' ? 'You' : participants.find(row => row.key === id)?.name ?? payerChoices.find(row => row.id === id)?.name ?? allPeople.find(person => personIdentity(person.id) === id)?.name ?? 'Unavailable person';
  const payers: Contribution[] = payerMode === 'one' ? [{ identity: payerId, paidMinor: totalMinor }] : payerIds.map(identity => ({ identity, paidMinor: moneyToMinorUnits(paidValues[identity] ?? '') }));
  let paidTotal = 0;
  try { paidTotal = exactSum(payers.filter(row => Number.isSafeInteger(row.paidMinor) && row.paidMinor >= 0).map(row => row.paidMinor)); } catch { paidTotal = NaN; }
  const userPaid = payers.find(row => row.identity === 'SELF')?.paidMinor ?? 0;
  let suggested: SharedBillResult | undefined;
  let calculationError = '';
  try { suggested = calculateSharedBill({ totalMinor, method, participants, values, commonCostMinor: commonMinor, payers, ...(collector ? { collector } : {}) }); }
  catch (error) { calculationError = error instanceof Error ? error.message : 'Check the bill amounts.'; }
  // Opposite canonical positions expose the service's valid counterpart amounts.
  const counterparties = suggested?.positions.filter(row => row.identity !== 'SELF' && row.netMinor && suggested!.userNetMinor && Math.sign(row.netMinor) !== Math.sign(suggested!.userNetMinor)) ?? [];
  const customRows = Object.entries(customValues).map(([identity, value]) => ({ identity, amountMinor: moneyToMinorUnits(value) }));
  let preview = suggested;
  if (customizing && suggested) {
    try { preview = calculateSharedBill({ totalMinor, method, participants, values, commonCostMinor: commonMinor, payers, customUserSettlement: customRows }); }
    catch { preview = undefined; calculationError = `Assign exactly ${fmt(Math.abs(suggested.userNetMinor))} without going above the amount shown for each person. Choose suggested settlement to recalculate.`; }
  }
  let assigned = 0;
  try { assigned = exactSum(customRows.map(row => row.amountMinor)); } catch { assigned = NaN; }
  const activeAccount = accounts.some(account => account.id === accountId && !account.is_archived);
  const saveIssues: string[] = [];
  if (!result.ok && result.error) saveIssues.push(result.error);
  if (payerMode === 'multiple' && Number.isSafeInteger(totalMinor) && totalMinor > 0) {
    if (payers.some(payer => !Number.isSafeInteger(payer.paidMinor) || payer.paidMinor < 0))
      saveIssues.push('Enter a valid payment of zero or more for each selected payer.');
    else if (Number.isSafeInteger(paidTotal) && paidTotal !== totalMinor)
      saveIssues.push(paidTotal < totalMinor
        ? `Assign another ${fmt(totalMinor - paidTotal)} to the payers.`
        : `Reduce payer amounts by ${fmt(paidTotal - totalMinor)}.`);
  }
  if (!preview && !saveIssues.length) saveIssues.push(calculationError || 'Check the bill amounts.');
  if (!expenseCategories.some(category => category.id === categoryId)) saveIssues.push('Choose an expense category.');
  if (!inputDateToDateKey(date)) saveIssues.push('Choose a valid bill date.');
  if (userPaid > 0 && !activeAccount) saveIssues.push('Choose an active account to pay from.');
  if (payers.length < (payerMode === 'one' ? 1 : 2) || payers.some(payer => !payerChoices.some(row => row.id === payer.identity)))
    saveIssues.push('Choose who paid this bill.');
  if (!db) saveIssues.push('Wait for your accounts to finish loading.');
  if (original && snapshot === baseline && !saveIssues.length) saveIssues.push('Make a change before saving.');
  const canSave = saveIssues.length === 0;
  const warn = (titleText: string, message: string) => showDialog({ title: titleText, message });
  const resetCustom = () => { setCustomizing(false); setCustomValues({}); };
  const collectorChoices: string[][] = [['', 'No collector']];
  const addCollectorChoice = (id: string) => { if (id && !collectorChoices.some(([existing]) => existing === id)) collectorChoices.push([id, id === 'SELF' ? 'You' : label(id)]); };
  for (const id of payerIds) addCollectorChoice(id);
  for (const row of participants) addCollectorChoice(row.key);
  addCollectorChoice(collector);
  const [outside,setOutside]=useState(false);
  const others=[{id:'SELF',name:'You'},...people.map(p=>({id:personIdentity(p.id),name:p.name}))];
  const remainingCollectors=others.filter(p=>!collectorChoices.some(([id])=>id===p.id));
  if(remainingCollectors.length)collectorChoices.push(['MORE','Someone else…']);
  function chooseCollector(id:string) {
    if(id==='MORE'){setOutside(true);return;}
    setOutside(false);
    if(collector!==id){setCollector(id);resetCustom();}
  }
  function chooseMethod(next: SplitMethod) {
    if (form.isSaving() || next === method) return;
    setMethod(next); setCommon(''); resetCustom();
    const amounts = distributeRemainder(Number.isSafeInteger(totalMinor) && totalMinor > 0 ? totalMinor : 0, participants.length);
    const percentages = distributeRemainder(10000, participants.length);
    setValues(Object.fromEntries(participants.map((participant, index) => [participant.key, next === 'Equal' ? '' : next === 'Exact' ? minorUnitsToMoney(amounts[index] ?? 0) : next === 'Percentage' ? minorUnitsToMoney(percentages[index] ?? 0) : '1'])));
  }
  function choosePayers(ids:string[]) {
    if(!ids.length || form.isSaving() || (ids.length===payerIds.length && ids.every(id=>payerIds.includes(id))))return;
    setPayerMode(ids.length===1?'one':'multiple');
    setPayerId(ids[0]);setPayerIds(ids);
    setPaidValues(current=>Object.fromEntries(ids.map(id=>[id,current[id]??''])));
    resetCustom();
  }
  function addPerson() {
    if (form.isSaving()) return;
    const name = newPersonName.trim();
    if (!name) return warn('Person name required', 'Enter a name to add.');
    const existing = allPeople.find(person => person.name.trim().toLowerCase() === name.toLowerCase());
    if (existing?.is_archived) return warn('Person is archived', 'An archived person already uses this name.');
    if (participants.some(row => row.name.toLowerCase() === name.toLowerCase())) return warn('Already selected', `${name} is already a participant.`);
    const id = existing?.id ?? makeId('person');
    if (!existing) setStagedIds(ids => new Set([...ids, id]));
    setParticipants([...participants, { key: personIdentity(id), name: existing?.name ?? name, personId: id, isSelf: false }]); setNewPersonName(''); resetCustom();
  }
  const save = () => form.submit(async () => {
    if (!db || !preview || !canSave) return;
    try {
      const occurredOn = inputDateToDateKey(date)!;
      const modern = payerMode === 'multiple' || commonMinor > 0 || customizing || !!collector || !!source?.payers;
      const input: SharedExpensePostingInput = { splitGroupId: original?.split.id, title: title.trim() || 'Split expense', totalAmountMinor: totalMinor, categoryId: categoryId!, accountId: userPaid > 0 ? accountId! : original?.split.account_id ?? recordAccountFor(currency) ?? '', occurredOn, groupId: groupId ?? null,
        payerPersonId: payerId === 'SELF' ? null : payerId.slice(7), payerName: label(payerId), payerIsSelf: payerId === 'SELF', shares: preview.shares,
        editor: { method, values: participants.map(row => method === 'Equal' ? '' : values[row.key] ?? ''), commonCostMinor: commonMinor },
        ...(modern ? { payers, customUserSettlement: customizing ? customRows : undefined, ...(collector ? { collector } : {}) } : {}) };
      const plan = await previewSharedExpensePosting(db, input);
      const crossingConfirmations: Record<string, number> = {};
      for (const crossing of plan.crossings ?? []) {
        const name = label(personIdentity(crossing.personId));
        if (!await confirm({ title: 'Balance will cross zero', message: `${name}: ${crossing.nextBalanceMinor > 0 ? `${name} will owe you` : `You will owe ${name}`} ${fmt(Math.abs(crossing.nextBalanceMinor))} after this bill. Continue?`, confirmText: 'Continue', cancelText: 'Go Back' })) return;
        crossingConfirmations[crossing.personId] = crossing.balanceBeforeMinor;
      }
      input.crossingConfirmations = crossingConfirmations;
      if (original) {
        if (!await confirmChange(original.transactions, original.entries, plan.personalExpenseTransaction ? [plan.personalExpenseTransaction as Transaction] : [], plan.personEntries as PersonEntry[])) return;
        await updateSharedExpense(db, original.split.id, original.split.updated_at, input);
      } else {
        if (userPaid > 0 && !await confirmOutflow(accountId!, userPaid)) return;
        // Resolve staged Person identities in the same outer transaction as the
        // authoritative shared save. The facade reuses that transaction only.
        await db.withExclusiveTransactionAsync(async txn => {
          const transactionalDb = new Proxy(txn, { get(target, property) { if (property === 'withExclusiveTransactionAsync') return async (work: (db: AppDb) => Promise<void>) => work(txn); const value = Reflect.get(target, property); return typeof value === 'function' ? value.bind(target) : value; } });
          for (const participant of participants) if (participant.personId && stagedIds.has(participant.personId)) {
            const actualId = await repo.savePerson(transactionalDb, participant.name);
            input.shares = input.shares.map(share => share.personId === participant.personId ? { ...share, personId: actualId } : share);
            if (input.customUserSettlement) input.customUserSettlement = input.customUserSettlement.map(row => row.identity === participant.key ? { ...row, identity: personIdentity(actualId) } : row);
            if (input.payerPersonId===participant.personId) input.payerPersonId=actualId;
            if (input.payers) input.payers=input.payers.map(row=>row.identity===participant.key?{...row,identity:personIdentity(actualId)}:row);
            if (input.collector === participant.key) input.collector = personIdentity(actualId);
          }
          await saveSharedExpensePosting(transactionalDb, input);
        });
      }
      await form.saved(original ? 'Shared expense updated' : 'Split saved', () => dirty.leave(() => navigation.goBack()), true);
    } catch (error) { warn('Could not save shared expense', error instanceof Error ? error.message : 'Your input has been kept. Please try again.'); }
  });
  const participantChoices = [...(selfIsCurrentMember || source?.shares.some(row => row.isSelf) ? [{ id: 'SELF', name: 'You' }] : []), ...availablePeople.map(person => ({ id: personIdentity(person.id), name: person.name })), ...participants.filter(row => row.personId && stagedIds.has(row.personId)).map(row => ({ id: row.key, name: row.name }))];
  return <FormScreen title={original ? 'Edit Shared Expense' : group ? `${group.name} Expense` : 'Split Expense'}>
    {original && !source?.editor ? <Text style={styles.muted}>Legacy saved shares open as Exact because the original method was not stored.</Text> : null}
    <TextField label={moneyLabel('Total Amount', currency)} placeholder="10000" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
    <TextField label="Description" placeholder="Dinner" value={title} onChangeText={setTitle} />
    <Picker label="Category" value={categoryId} setValue={setCategoryId} rows={categoryChoices.map(category => [category.id, category.is_archived ? `${category.name} (archived)` : category.name, categoryIcon(category)])} />
    <SectionHeader title="Who is included?" />
    <View style={styles.chips}>{participants.map(participant => <View key={participant.key} accessibilityLabel={`Selected participant ${participantLabel(participant)}`} style={styles.chip}><Text style={styles.participantText}>{participantLabel(participant)}{participant.personId && stagedIds.has(participant.personId) ? ' (new)' : ''}</Text></View>)}</View>
    <PeopleMultiPicker kind="participants" rows={participantChoices} selected={participants.map(row => row.key)} disabled={form.saving} onChange={ids => { if(ids.length===participants.length && participants.every(p=>ids.includes(p.key)))return; setParticipants(ids.map(id => participants.find(row => row.key === id) ?? { key: id, name: id === 'SELF' ? 'You' : label(id), isSelf: id === 'SELF', personId: id === 'SELF' ? undefined : id.slice(7) })); resetCustom(); }} />
    {!group && !original ? <><TextField label="New person name" placeholder="Add someone without leaving" value={newPersonName} onChangeText={setNewPersonName} /><SecondaryButton title="Add new person" disabled={form.saving} onPress={addPerson} /></> : null}
    <SectionHeader title={'Paid by · '+payerIds.map(label).join(', ')} />
    <PeopleMultiPicker kind="payers" rows={payerChoices} selected={payerIds} disabled={form.saving} onChange={choosePayers} />

    <Reveal open={payerMode==='multiple'}>
      {payerIds.map(id => <TextField key={id} money label={`${label(id)} paid`} value={paidValues[id] ?? ''} placeholder="0.00" keyboardType="decimal-pad" onChangeText={value => setPaidValues(current => ({ ...current, [id]: value }))} />)}
      {Number.isSafeInteger(paidTotal) && Number.isSafeInteger(totalMinor) && totalMinor>0 && <View style={{marginBottom:12}}>
        <Text style={{color:colors.text}}>Total paid: {fmt(paidTotal)}</Text>
        <Text style={{color:paidTotal>totalMinor?colors.negative:colors.text}}>{paidTotal>totalMinor?'Overpaid':'Remaining to assign'}: {fmt(Math.abs(totalMinor-paidTotal))}</Text>
      </View>}
    </Reveal>
    {userPaid > 0 ? <Picker label="Paid from account" value={accountId} setValue={setAccountId} rows={accounts.filter(account => !account.is_archived && (!lockedCurrency || account.currency === lockedCurrency)).map(account => [account.id, accountLabel(account)])} />
      : !original && currencies.length > 1 && !payerUsesAccount() ? <Picker label="Bill currency" info="Someone else paid, so choose the currency of the bill. Shares and balances use it; nothing is converted." value={billCurrency} setValue={setBillCurrency} rows={currencyRows.filter(([code]) => currencies.includes(code))} /> : null}
    <TextField label="Date" placeholder="DD-MM-YYYY" value={date} onChangeText={setDate} />
    {(payerMode==='multiple'||!!collector||!!group) && <Picker label="Collector" value={collector} setValue={chooseCollector} rows={collectorChoices}/>}
    {outside && <Picker autoOpen onClose={()=>setOutside(false)} label="Choose collector" value={undefined} setValue={chooseCollector} rows={remainingCollectors.map(p=>[p.id,p.name])}/>}
    <View key={twoColumns ? "grid" : "row"} style={[styles.methods, {flexWrap: twoColumns ? "wrap" : "nowrap"}]}>
      {(['Equal', 'Exact', 'Percentage', 'Shares'] as SplitMethod[]).map(item => {
        const selected = method === item;
        return <PressableScale key={item} accessibilityRole="radio" accessibilityLabel={item + ' split'}
          accessibilityState={{ selected, checked: selected }} disabled={form.saving} onPress={() => chooseMethod(item)}
          containerStyle={[styles.methodOuter, twoColumns ? {flexBasis: '45%'} : {flex: 1}, selected ? elevation.level3 : elevation.level1]}
          style={[styles.method, selected && styles.selected]}>
          <Text adjustsFontSizeToFit numberOfLines={1} style={[styles.methodText, {fontSize: twoColumns ? 16 : Math.min(16, Math.floor(width / 28))}, selected && styles.selectedText]}>{item}</Text>
        </PressableScale>;
      })}
    </View>
    <Reveal open={method!=='Equal'}>
    <MotionView trigger={method} effect="rise">
    {method === 'Exact' ? <SectionHeader title="Individual amounts" /> : null}
    {method !== 'Equal' ? participants.map(participant => <TextField key={`${method}:${participant.key}`} money={method === 'Exact'} label={`${participantLabel(participant)} ${method === 'Exact' ? 'amount' : method === 'Percentage' ? 'percentage' : 'shares'}`} placeholder={method === 'Exact' ? '0.00' : method === 'Percentage' ? '0%' : '1'} keyboardType="decimal-pad" value={values[participant.key] ?? ''} onChangeText={value => setValues(current => ({ ...current, [participant.key]: value }))} />) : null}
    {method === 'Exact' ? <>
      <TextField money label="Combined / common cost" info="Use this for shared delivery, tip, drinks, or another cost everyone shares." value={common} onChangeText={setCommon} placeholder="0.00" keyboardType="decimal-pad" />
      <Text style={{ color: colors.text }}>Individual subtotal: {fmt(Math.max(0, result.allocatedMinor - displayedCommon))}</Text>
      <Text style={{ color: colors.text }}>Combined cost: {fmt(displayedCommon)}</Text>
      <Text style={{ color: colors.text }}>Total allocated: {fmt(result.allocatedMinor)} / {fmt(Number.isSafeInteger(totalMinor) ? totalMinor : 0)}</Text>
      <Text style={{ color: result.remainingMinor<0?colors.negative:colors.text }}>Remaining: {fmt(Number.isSafeInteger(result.remainingMinor) ? result.remainingMinor : 0)}</Text>
      {canAssign&&<SecondaryButton disabled={form.saving} title={unfinished.length===1?'Assign '+fmt(result.remainingMinor)+' to '+participantLabel(unfinished[0]):'Divide '+fmt(result.remainingMinor)+' among '+unfinished.length+' empty amounts'} onPress={assignRemaining}/>}
    </> : <Text style={styles.muted}>{method === 'Percentage' ? `Total: ${Math.round(Number(result.enteredTotal) * 100) / 100}% | Remaining: ${Math.round((100 - Number(result.enteredTotal)) * 100) / 100}%` : method === 'Shares' ? `Total shares: ${result.enteredTotal}` : ''}</Text>}
    </MotionView></Reveal>
    {suggested && !collector && (counterparties.length > 1 || customizing) ? <>
      {customizing && <SecondaryButton title="Use suggested settlement" disabled={form.saving} onPress={resetCustom} />}
      {!customizing ? <SecondaryButton expanded={customizing} title="Customize my settlement" disabled={form.saving} onPress={() => { setCustomizing(true); setCustomValues(Object.fromEntries(counterparties.map(row => [row.identity, minorUnitsToMoney(suggested!.routes.filter(route => suggested!.userNetMinor < 0 ? route.from === 'SELF' && route.to === row.identity : route.to === 'SELF' && route.from === row.identity).reduce((sum, route) => sum + route.amountMinor, 0))]))); }} /> : null}
      <Reveal open={customizing}>
        <SectionHeader title="Customize my settlement" /><Text style={{ color: colors.text }}>{suggested.userNetMinor < 0 ? 'You still need to pay' : 'You should receive'} {fmt(Math.abs(suggested.userNetMinor))}.</Text>
        {counterparties.map(row => <View key={row.identity}><TextField money label={suggested!.userNetMinor < 0 ? `Pay ${label(row.identity)}` : `${label(row.identity)} owes you`} value={customValues[row.identity] ?? ''} placeholder="0.00" keyboardType="decimal-pad" onChangeText={value => setCustomValues(current => ({ ...current, [row.identity]: value }))} /><Text style={styles.muted}>Up to {fmt(Math.abs(row.netMinor))}</Text></View>)}
        <Text style={{ color: colors.text }}>Assigned: {fmt(Number.isSafeInteger(assigned) ? assigned : 0)} / {fmt(Math.abs(suggested.userNetMinor))}</Text><Text style={{ color: colors.text }}>Remaining: {fmt(Number.isSafeInteger(assigned) ? Math.abs(suggested.userNetMinor) - assigned : Math.abs(suggested.userNetMinor))}</Text>
      </Reveal>
    </> : null}
    {preview ? <MotionView trigger={JSON.stringify([totalMinor, method, values, paidValues, common, collector])}><Card><SharedBillSummary result={preview} totalMinor={totalMinor} payers={payers} participants={participants} method={method} values={values} label={label} fmt={fmt} collector={collector || undefined} accountName={(() => { const paidFrom = accounts.find(account => account.id === accountId); return paidFrom ? accountLabel(paidFrom) : undefined; })()} /></Card></MotionView> : null}
    <SaveIssues issues={saveIssues} />
    <PrimaryButton title="Confirm & Save" onPress={save} disabled={!canSave} saving={form.saving} />
  </FormScreen>;
}

const styles = themedStyles(() => StyleSheet.create({
  muted: { color: colors.muted, marginBottom: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.sm },
  chip: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.pill, backgroundColor: tones.pressed },
  methods: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginVertical: spacing.md },
  methodOuter: { flexGrow: 1, borderRadius: radius.md, backgroundColor: colors.background },
  method: { height: 48, justifyContent: 'center', alignItems:'center', paddingHorizontal: 3, borderRadius: radius.md, backgroundColor: tones.primaryContainer },
  selected: { backgroundColor: colors.primary },
  participantText: { color: colors.text, fontWeight: '600' },
  methodText: { color: tones.onPrimaryContainer, fontWeight: '600' },
  selectedText: { color: colors.surface },
}));
