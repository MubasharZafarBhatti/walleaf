import {SaveIssues, Picker,SelectField } from '../components/forms';
import { AdaptiveText as Text } from '../components/AdaptiveText';
import { KeyboardSafeScrollView } from '../components/KeyboardSafeScrollView';
import {
KeyboardAvoidingView,Platform,View
} from 'react-native';
import { useRef,useState,type ReactNode } from 'react';
import {
AppHeader,PrimaryButton,Screen,SecondaryButton,TextField
} from '../components/common';
import { useAppData } from '../hooks/useAppData';
import { currencyRows } from '../utils/currency';
import {
accountTypeRows
} from '../services/accounts/AccountService';
import { validateSetupInput } from '../services/onboarding/OnboardingService';
import { useThemedAlert,styles } from './screenShared';

export function OnboardingScreen() {
  const { db, repo, refresh } = useAppData();
  const alert = useThemedAlert();
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('');
  const [step,setStep]=useState(1);
  const [extra,setExtra]=useState(false);
  const [cashEnabled,setCashEnabled]=useState(true);
  const [accountName,setAccountName]=useState('');
  const [opening,setOpening]=useState('');
  const [kind,setKind]=useState<'BANK'|'CASH'|'OTHER'>('BANK');
  const [choice,setChoice]=useState('CASH');
  const extraAccount=extra?{name:accountName,type:kind,opening}:undefined;
  const setup=()=>({name,currency,startingCash:cashEnabled?cash:'',monthlyPlan:budget,extraAccount,cashEnabled,choice});
  const [cash, setCash] = useState('');
  const [budget, setBudget] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  async function start() {
    if (savingRef.current) return;
    if (!db) return alert('Setup unavailable', 'Please try again.');
    const validation = validateSetupInput(setup());
    if (!validation.ok) return alert('Check setup', validation.message);
    savingRef.current = true;
    setSaving(true);
    try {
      await repo.completeSetup(db, setup());
      await refresh();
    } catch {
      alert('Setup could not finish', 'Please try again.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }
  return (
    <KeyboardAvoidingView
      enabled={Platform.OS === 'ios'}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1 }}
    >
      <Screen>
        <KeyboardSafeScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.formContent}
        >
          <AppHeader title={step===1?'Welcome to Walleaf':step===2?'Your accounts':'Spending Plan'} />
          <Text style={styles.muted}>Step {step} of 3</Text>
          {step===1 && <>
          <SetupSection title="Your name" helper="Used to personalize the app.">
            <TextField
              placeholder="Your name"
              value={name}
              onChangeText={setName}
            />
          </SetupSection>
          <SetupSection title="Currency" helper="Choose how money is displayed.">
            <SelectField
              label="Currency"
              showLabel={false}
              value={currencyRows.find(([id]) => id === currency)?.[1] ?? 'Select currency'}
              rows={currencyRows}
              onSelect={setCurrency}
            />
          </SetupSection>
          <PrimaryButton title="Continue" disabled={!name.trim()||!currency} onPress={()=>setStep(2)}/>
          </>}
          {step===2 && <>
          <Picker label="Accounts" value={!extra?'cash':cashEnabled?'both':'other'} rows={[['cash','Cash'],['both','Cash and another account'],['other','Add an account without Cash']]} setValue={id=>{setExtra(id!=='cash');setCashEnabled(id!=='other');setChoice(id==='other'?'EXTRA':'CASH')}}/>
          {cashEnabled && <SetupSection title="Starting cash balance" helper="Cash you have now.">
            <TextField
              placeholder="e.g. 15,000"
              value={cash}
              onChangeText={setCash}
              keyboardType="decimal-pad"
            />
          </SetupSection>}
          {extra && <>
            <Picker label="Account type" value={kind} setValue={setKind} rows={accountTypeRows.filter(([id])=>id!=='EWALLET')}/>
            <TextField label="Account name" value={accountName} onChangeText={setAccountName}/>
            <TextField label="Opening balance" keyboardType="decimal-pad" value={opening} onChangeText={setOpening}/>
          </>}
          <Picker label="Default account" value={choice} setValue={setChoice} rows={[['ASK','None · Ask every time'],...(cashEnabled?[['CASH','Cash']]:[]),...(extra?[['EXTRA',accountName.trim()||'New account']]:[])]}/>
          </>}
          {step===3 && <>
          <SetupSection title="Monthly spending plan" helper="How much do you want to spend this month? You can change this later.">
            <TextField
              placeholder="e.g. 50,000"
              value={budget}
              onChangeText={setBudget}
              keyboardType="decimal-pad"
            />
          </SetupSection>
          <SaveIssues issues={[!validateSetupInput(setup()).ok && 'Enter a positive monthly limit or leave it empty.'].filter(Boolean) as string[]}/>
      <PrimaryButton title={budget.trim()?'Start':'Skip for now'} onPress={start} disabled={saving || !validateSetupInput(setup()).ok}/>
          </>}
        </KeyboardSafeScrollView>
        {step===2 && <PrimaryButton title="Continue" onPress={()=>{const result=validateSetupInput({...setup(),monthlyPlan:''});if(!result.ok)return alert('Check accounts',result.message);setStep(3)}}/>}
        {step>1 && <SecondaryButton compact title="Back" disabled={saving} onPress={()=>setStep(step-1)}/>}
      </Screen>
    </KeyboardAvoidingView>
  );
}

function SetupSection({ title, helper, children }: { title: string; helper: string; children: ReactNode }) {
  return <View style={styles.setupSection}>
    <Text style={styles.setupTitle}>{title}</Text>
    <Text style={styles.setupHelper}>{helper}</Text>
    {children}
  </View>;
}
