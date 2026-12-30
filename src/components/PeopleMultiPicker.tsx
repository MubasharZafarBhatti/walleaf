import { SearchField } from './InlineSearch';
import { MotionView } from "./Motion";
import { AdaptiveText as Text } from './AdaptiveText';
import { themedStyles, tones , colors, spacing } from '../theme';
import { Popup, usePopup } from './Popup';
import { useState } from 'react';
import { FlatList, Keyboard, KeyboardAvoidingView, Platform, Pressable, StyleSheet, } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PrimaryButton, SecondaryButton } from './common';
import { FormFocusContext } from './KeyboardSafeScrollView';

const modalFocus = () => {};

/** Searchable, staged stable-ID selection. Cancel/Back never changes the form. */
export function PeopleMultiPicker({ kind, rows, selected, onChange, disabled }: {
  kind: 'participants' | 'payers'; rows: { id: string; name: string }[]; selected: string[];
  onChange: (ids: string[]) => void; disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<string[]>([]);
  const singular = kind === 'participants' ? 'participant' : 'payer';
  const { ref: popupRef, dismiss: dismissPopup } = usePopup();
  function finish(commit?: () => void) {
    Keyboard.dismiss();
    dismissPopup(() => {
      setOpen(false);
      commit?.();
    });
  }
  const close = () => finish();
  return <>
    <SecondaryButton title={`Select ${kind}`} disabled={disabled} onPress={() => { Keyboard.dismiss(); setDraft(selected); setQuery(''); setOpen(true); }} />
    {open ? <Popup ref={popupRef} statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
      <SafeAreaView style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel={`Close ${singular} picker`} onPress={close} />
        <FormFocusContext.Provider value={modalFocus}>
          <MotionView enter effect="pop" pointerEvents="box-none" style={{flex:1,justifyContent:"center"}}>
          <KeyboardAvoidingView enabled={Platform.OS === 'ios'} behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.card,rows.length<=5 && {height:undefined,maxHeight:'92%'}]} accessibilityLabel={`${kind === 'participants' ? 'Participant' : 'Payer'} picker`}>
            {rows.length>5?<SearchField label={"Search "+kind} value={query} onChange={setQuery}><Text style={styles.heading}>{kind === 'participants' ? 'Who is included?' : 'Paid by'}</Text></SearchField>:<Text style={styles.heading}>{kind === 'participants' ? 'Who is included?' : 'Paid by'}</Text>}
            <Text style={styles.muted}>You (me) means your own share or payment.</Text>
            <FlatList style={rows.length<=5?{flexGrow:0,flexShrink:1}:undefined} keyboardShouldPersistTaps="handled" data={rows.filter(row => row.name.toLowerCase().includes(query.trim().toLowerCase()))} keyExtractor={row => row.id}
              ListEmptyComponent={<Text style={styles.muted}>No matching people.</Text>}
              renderItem={({ item }) => <Pressable accessibilityRole="checkbox" accessibilityLabel={item.name} accessibilityState={{ checked: draft.includes(item.id), disabled }} disabled={disabled}
                onPress={() => setDraft(ids => ids.includes(item.id) ? ids.filter(id => id !== item.id) : [...ids, item.id])} style={[styles.row, draft.includes(item.id) && styles.selected]}>
                <MotionView style={{flexShrink:1}} trigger={draft.includes(item.id)} effect="pop"><Text style={styles.text}>{draft.includes(item.id) ? '✓ ' : ''}{item.name}</Text></MotionView>
              </Pressable>} />
            <PrimaryButton title="Done" disabled={disabled || (kind==='payers' && !draft.length)} onPress={() => { finish(() => onChange(draft)); }} />
            <SecondaryButton title="Cancel" onPress={close} />
          </KeyboardAvoidingView>
        </MotionView>
        </FormFocusContext.Provider>
      </SafeAreaView>
    </Popup> : null}
  </>;
}

const styles = themedStyles(() => StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', padding: spacing.lg, backgroundColor: tones.scrim },
  card: { height: '92%', maxHeight:620, maxWidth:540, width:'100%', alignSelf:'center', padding: spacing.lg, borderRadius: 16, backgroundColor: colors.background, gap: spacing.sm },
  heading: { fontSize: 22, fontWeight: '600', color: colors.text },
  muted: { color: colors.muted },
  row: { minHeight: 48, justifyContent: 'center', padding: spacing.md, borderRadius: 12 },
  selected: { backgroundColor: tones.pressed },
  text: { color: colors.primary, fontWeight: '600' },
}));
