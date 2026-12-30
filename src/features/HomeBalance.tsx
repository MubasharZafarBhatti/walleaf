import {useDirtyForm} from '../hooks/useDirtyForm';
import { Reveal } from '../components/Motion';
import { useState } from 'react';
import { AdaptiveText as Text } from '../components/AdaptiveText';
import { Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card, ListRow, PrimaryButton, SectionHeader } from '../components/common';
import { FormScreen } from '../components/forms';
import { useAppDialog } from '../components/dialogs/AppDialogProvider';
import { useAppData } from '../hooks/useAppData';
import { colors, spacing } from '../theme';
import { saveOption, usePreferences } from './device';
import { balanceChoice, balanceLabel, individual, namedAccount, encodeAccounts, homeAccounts, type BalanceChoice } from './homeOptions';

export function BalanceLink({ open }: { open: () => void }) {
  const { homeBalance } = usePreferences();
  const { accounts } = useAppData();
  return <ListRow card icon="home-outline" title="Home balance"
    subtitle={balanceLabel(homeAccounts(accounts, homeBalance), homeBalance)} onPress={open} />;
}

function Option({ title, checked, select, multiple = false }: {
  title: string; checked: boolean; select: () => void; multiple?: boolean;
}) {
  return <Pressable accessibilityRole={multiple ? 'checkbox' : 'radio'} accessibilityState={{ checked }}
    onPress={select} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48, gap: spacing.md }}>
    <Ionicons size={22} color={checked ? colors.primary : colors.muted}
      name={multiple ? (checked ? 'checkbox' : 'square-outline') : (checked ? 'radio-button-on' : 'radio-button-off')} />
    <Text style={{ flex: 1, color: colors.text, fontSize: 16 }}>{title}</Text>
  </Pressable>;
}

export function HomeBalanceScreen({ navigation }: any) {
  const { accounts } = useAppData();
  const { homeBalance } = usePreferences();
  const { showDialog } = useAppDialog();
  const initial = balanceChoice(homeBalance);
  const [mode, setMode] = useState<'all' | 'selected' | 'hidden'>(Array.isArray(initial) ? 'selected' : initial);
  const [selected, setSelected] = useState<string[]>(Array.isArray(initial) ? initial : []);
  const [separate, setSeparate] = useState(individual(homeBalance));
  const [named, setNamed] = useState(namedAccount(homeBalance));
  const [saving, setSaving] = useState(false);
  const active = homeAccounts(accounts, 'all');
  const ids = active.filter(a => selected.includes(a.id)).map(a => a.id);
  const choice: BalanceChoice = mode === 'selected' ? ids : mode;
  const encoded = typeof choice === 'string' ? choice : encodeAccounts(choice, separate, named);
  const [baseline]=useState(encoded);
  const guard=useDirtyForm(encoded!==baseline,()=>saving);
  async function save() {
    if (saving || (mode === 'selected' && !ids.length)) return;
    setSaving(true);
    try {
      await saveOption('homeBalance', typeof choice === 'string' ? choice : encodeAccounts(choice, separate, named));
      guard.leave(()=>navigation.goBack());
    } catch {
      setSaving(false);
      showDialog({ title: 'Could not save Home balance', message: 'Please try again in the Android app.' });
    }
  }
  return <FormScreen title="Home balance">
    <Card>
      <Option title="All active accounts" checked={mode === 'all'} select={() => setMode('all')} />
      <Option title="Choose accounts" checked={mode === 'selected'} select={() => setMode('selected')} />
      <Option title="Hide total on Home" checked={mode === 'hidden'} select={() => setMode('hidden')} />
    </Card>
    <Reveal open={mode==='selected'} origin="left">
      <SectionHeader title={ids.length ? ids.length + ' selected' : 'Select one or more accounts'} />
      <Card>{active.map(a => <Option key={a.id} multiple title={a.name + ' · ' + a.currency}
        checked={selected.includes(a.id)} select={() => setSelected(old => old.includes(a.id)
          ? old.filter(id => id !== a.id) : [...old,a.id])} />)}</Card>
      {ids.length === 1 && <Card>
        <Option multiple title="Show account name on Home" checked={named} select={() => setNamed(!named)} />
      </Card>}
      {ids.length > 1 && <Card>
        <Option title="Combined total" checked={!separate} select={() => setSeparate(false)} />
        <Option title="Individual balances" checked={separate} select={() => setSeparate(true)} />
      </Card>}
    </Reveal>
    <Text style={{ color: colors.muted, marginVertical: spacing.md }}>
      Today’s Summary follows your selection. With the total hidden, it uses all active accounts. Monthly spending and budgets cover the whole currency.
    </Text>
    {mode==='selected'&&!ids.length&&<Text style={{color:colors.negative}}>Choose at least one account to save.</Text>}
    <PrimaryButton title="Save" saving={saving} disabled={encoded===baseline || (mode === 'selected' && !ids.length)} onPress={save} />
  </FormScreen>;
}
