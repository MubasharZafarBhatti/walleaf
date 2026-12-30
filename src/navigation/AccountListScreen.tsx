import { Reveal } from '../components/Motion';
import {SaveIssues, FormScreen,Picker } from '../components/forms';
import { AdaptiveText as Text } from '../components/AdaptiveText';
import { colors,spacing } from '../theme';
import { BalanceLink } from '../features/HomeBalance';
import { saveOption,usePreferences } from '../features/device';
import { validMoneyInput } from '../utils/formValidation';
import { accountIcon } from '../utils/icons';
import {
Pressable,View
} from 'react-native';
import { useState } from 'react';
import {
ListRow,PrimaryButton,SecondaryButton,
SectionHeader,
TextField
} from '../components/common';
import { useAppData } from '../hooks/useAppData';
import { useCurrencyInfo } from '../hooks/useCurrencyInfo';
import { useAccountLabel,useMoneyLabel } from '../components/CurrencyView';
import { orderCurrencies } from '../services/currency/CurrencyScope';
import { useSubmitGuard } from '../hooks/useSubmitGuard';
import { useDirtyForm } from '../hooks/useDirtyForm';
import { ArchivedAccountsPanel } from './AccountScreens';
import { formatMoney,moneyToMinorUnits } from '../utils/money';
import { currencyRows } from '../utils/currency';
import { calculateAccountBalance } from '../services/finance/FinanceService';
import {
accountTypeRows,
accountTotalsByCurrency,
defaultAccountId,
defaultAccountNameForType,
formatAccountType,
hasActiveAccountNamed
} from '../services/accounts/AccountService';
import type {
AccountType
} from '../types/models';
import { useThemedAlert,styles } from './screenShared';

export function AccountsScreen({ navigation }: any) {
  const { db, repo, accounts, transactions, entries, refresh, settings } =
    useAppData();
  const { mainCurrency, currencies } = useCurrencyInfo();
  const alert = useThemedAlert();
  const accountLabel = useAccountLabel();
  const moneyLabel = useMoneyLabel();
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('BANK');
  const [currency, setCurrency] = useState(mainCurrency);
  // With one currency the screen stays as it always was; "Another currency?" opens the choice.
  const multiCurrency = currencies.length > 1;
  const [choosingCurrency, setChoosingCurrency] = useState(false);
  const showCurrency = multiCurrency || choosingCurrency || currency !== mainCurrency;
  const [opening, setOpening] = useState('');
  const {accountOrder=''}=usePreferences();
  const sortedIds=accountOrder.split(',').filter(id=>accounts.some(a=>a.id===id));
  const ids=[...sortedIds,...accounts.map(a=>a.id).filter(id=>!sortedIds.includes(id))];
  const [adding,setAdding] = useState(false);
  const [managing,setManaging] = useState(false);
  const form = useSubmitGuard(refresh);
  const accountDirty=useDirtyForm(adding && !!(name.trim() && name.trim()!==defaultAccountNameForType(type) || opening.trim() || currency !== mainCurrency),form.isSaving);
  const save = () => form.submit(async () => {
    if (!db) return alert('Accounts unavailable', 'Please try again.');
    const cleanName = name.trim();
    if (!cleanName)
      return alert('Name required', 'Enter an account name.');
    // The same name is fine in another currency: "Cash" in Rs. and "Cash" in $.
    if (hasActiveAccountNamed(accounts.filter((a) => a.currency === currency), cleanName))
      return alert(
        'Duplicate account',
        multiCurrency ? `An account with this name already exists in ${currency}.` : 'An account with this name already exists.',
      );
    const minor = opening.trim() ? moneyToMinorUnits(opening) : 0;
    if (!Number.isSafeInteger(minor) || minor < 0)
      return alert('Invalid opening balance', 'Enter a valid opening balance.');
      await repo.createAccount(db, {
        name: cleanName,
        type,
        opening_balance_minor: minor,
        currency,
      });
    await form.saved('Account saved', () => { setName(''); setOpening(''); setType('BANK'); setCurrency(mainCurrency); setChoosingCurrency(false); setAdding(false); });
  });
  // One section per currency: its accounts and their total. Currencies are never added together.
  const accountTotals = accountTotalsByCurrency(accounts, transactions, entries);
  const sections = orderCurrencies(accounts.map((a) => a.currency), mainCurrency)
    .map((code) => ({ code, accounts: accounts.filter((a) => a.currency === code).sort((a,b)=>ids.indexOf(a.id)-ids.indexOf(b.id)), totalMinor: accountTotals.find((total) => total.currency === code)?.amountMinor ?? 0 }));
  const defaultId = defaultAccountId(accounts, settings);
  const chooseDefault = (id: string) => {
    if (!db || id === defaultId) return;
    void repo.setSetting(db, 'default_account_id', id).then(refresh).catch(() => alert('Default not saved', 'Please try again.'));
  };
  return (
    <FormScreen title="Accounts">
      <View style={{flexDirection:'row',gap:8}}>
        <View style={{flex:1}}><SecondaryButton expanded={managing} title="Account settings" compact onPress={()=>setManaging(!managing)}/></View>
        <View style={{flex:1}}><PrimaryButton compact title="+ Add account" onPress={()=>{setManaging(false);setAdding(true)}}/></View>
      </View>
      <Reveal lateral open={managing} origin="left">
        <BalanceLink open={() => navigation.navigate('HomeBalance')} />
        <Picker label="Default account" value={defaultId ?? 'ASK'} setValue={chooseDefault}
          rows={[['ASK','None · Ask every time'],...accounts.map(a=>[a.id,accountLabel(a),accountIcon(a.type)])]}/>
        <ListRow card title="Balance alerts" onPress={()=>navigation.navigate('AlertOptions',{page:'accounts'})}/>
        {accounts.length>1&&<Picker label="Move account to first position" value={ids[0]} rows={ids.map(id=>[id,accountLabel(accounts.find(a=>a.id===id)!)])} setValue={id=>void saveOption('accountOrder',[id,...ids.filter(i=>i!==id)].join(',')).catch(()=>alert('Order unavailable','Try again.'))}/>}
        <ArchivedAccountsPanel navigation={navigation} />
      </Reveal>
      <Reveal open={adding} origin="right">
        <SectionHeader title="Add Account" />
              <Picker
        label="Account type"
        value={type}
        setValue={(value) => {
          const nextType = value as AccountType;
          setType(nextType);
          if (!name.trim() || name===defaultAccountNameForType(type)) setName(defaultAccountNameForType(nextType));
        }}
        rows={accountTypeRows.filter(([id])=>id!=='EWALLET')}
      />
      <TextField
        label="Account name"
        placeholder={type === 'CASH' ? 'Cash' : type === 'BANK' ? 'Enter Bank Name' : type === 'EWALLET' ? 'Enter Wallet Name' : 'Account name'}
        value={name}
        onChangeText={setName}
      />
      {showCurrency ? <Picker
        label="Currency"
        info="The money this account holds. Its records always show in this currency; nothing is converted. An account's currency can be changed only while it has no records."
        value={currency}
        setValue={setCurrency}
        rows={currencyRows}
      /> : <Pressable accessibilityRole="button" accessibilityLabel="Add an account in another currency" onPress={() => setChoosingCurrency(true)} style={styles.currencyLink}>
        <Text style={styles.homeActivityLinkText}>Another currency?</Text>
      </Pressable>}
      <Text style={styles.muted}>
        How much money is currently in this account?
      </Text>
      <TextField
        label={moneyLabel('Current balance', currency)}
        placeholder="e.g. 75,000"
        value={opening}
        onChangeText={setOpening}
        keyboardType="decimal-pad"
      />
      <SaveIssues issues={[!name.trim() && 'Enter an account name.',!validMoneyInput(opening,{optional:true,allowZero:true}) && 'Check the opening balance.'].filter(Boolean) as string[]}/>
      <PrimaryButton title="Add Account" onPress={save} saving={form.saving} disabled={!name.trim() || !validMoneyInput(opening, { optional: true, allowZero: true })} />
<SecondaryButton title="Cancel" onPress={()=>accountDirty.discard(()=>{setName("");setOpening("");setCurrency(mainCurrency);setType("BANK");setAdding(false)})}/>
      </Reveal>
      {sections.map((section) => (
        <View key={section.code}>
          {sections.length > 1 ? <SectionHeader title={currencyRows.find(([code]) => code === section.code)?.[1] ?? section.code} /> : null}
          {section.accounts.map((a, index) => (
            <ListRow
              key={a.id}
              card
              groupPosition={section.accounts.length === 1 ? 'only' : index === 0 ? 'first' : index === section.accounts.length - 1 ? 'last' : 'middle'}
              icon={accountIcon(a.type)}
              title={a.name}
              subtitle={[a.name.toLowerCase()===formatAccountType(a.type).toLowerCase()?'':formatAccountType(a.type),accounts.length>1&&a.id===defaultId?'Default':''].filter(Boolean).join(' · ')}
              onPress={() => navigation.navigate('AccountDetail', { accountId: a.id })}
              right={
                <Text style={{ color: colors.text, fontWeight: '600' }}>{formatMoney(calculateAccountBalance(a, transactions, entries), a.currency)}</Text>
              }
            />
          ))}
          <View style={[styles.rowBetween, { paddingVertical: spacing.md, borderTopWidth: 1, borderTopColor: colors.border }]}><Text style={styles.sectionSmall}>{sections.length > 1 ? `Total ${section.code}` : 'Total'}</Text><Text style={styles.sectionSmall}>{formatMoney(section.totalMinor, section.code)}</Text></View>
        </View>
      ))}
    </FormScreen>
  );
}
