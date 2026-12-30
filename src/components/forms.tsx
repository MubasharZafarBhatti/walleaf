import { SearchField } from './InlineSearch';
import { MotionView, easeLayout } from "./Motion";
import { AdaptiveText as Text } from './AdaptiveText';
import { themedStyles, tones , colors, spacing, typography, radius } from '../theme';
import { Popup, usePopup } from './Popup';
import { useMotion } from '../features/device';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useState, type ReactNode } from 'react';
import { FlatList, Keyboard, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { KeyboardSafeScrollView } from './KeyboardSafeScrollView';
import { Screen, PrimaryButton, SecondaryButton } from './common';
import { LabelWithInfo } from './InfoTip';
import type { IconName } from '../utils/icons';



/**
 * Rows are [id, name] or [id, name, icon]. With icons (e.g. categories) the
 * searchable list is always used so each option can show its icon.
 */
export function SelectField({ onClose, autoOpen, label, value, rows, onSelect, selectedId, showLabel = true, info, multiple, hint, maxChoices, exclusive }: { autoOpen?:boolean; onClose?:()=>void; maxChoices?: number; exclusive?: string; multiple?: string[]; hint?: string; label: string; value?: string; rows: string[][]; onSelect: (value: string) => void; selectedId?: string; showLabel?: boolean; info?: string }) {
  const [draft, setDraft] = useState<string[]>([]);
  const [open, setOpen] = useState(!!autoOpen);
  const [query, setQuery] = useState('');
  const { ref: popupRef, dismiss: dismissPopup } = usePopup();
  function finish(commit?: () => void) {
    Keyboard.dismiss();
    dismissPopup(() => {
      setOpen(false);
      onClose?.();
      commit?.();
    });
  }
  const close = () => finish();
  const hasIcons = rows.some((row) => !!row[2]);
  const selectedRow = rows.find(([id, name]) => (selectedId !== undefined ? selectedId === id : value === name));
  const selectedIcon = selectedRow?.[2] as IconName | undefined;
  const animate = useMotion();
  const searchable = !multiple && (rows.length > 8 || hasIcons);
  const choose = () => {
    Keyboard.dismiss();
    setQuery('');
    setDraft(multiple ?? []);
    setOpen(true);
  };
  return <View style={autoOpen?undefined:styles.selectFieldWrap}>
    {!autoOpen && <>
    {showLabel ? <View style={styles.labelWrap}><LabelWithInfo label={label} info={info} textStyle={styles.labelText} /></View> : null}
    {/* Rounded clipping parent: Android's ripple otherwise fills the square corners. */}
    <View style={styles.selectFieldClip}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Choose ${label}`} accessibilityValue={{ text: value || 'Choose' }} onPress={choose} android_ripple={animate ? { color: tones.pressed } : undefined} style={styles.selectField}>
        <View style={styles.selectValue}>
          {selectedIcon ? <Ionicons name={selectedIcon} size={20} color={colors.primary} /> : null}
          <Text style={styles.selectFieldText}>{value || 'Choose'}</Text>
        </View>
        <Ionicons name="chevron-down" size={14} color={colors.muted} />
      </Pressable>
    </View>
    </>}
    {open ? <Popup ref={popupRef} statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
      <SafeAreaView style={styles.pickerOverlay}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel={`Close ${label} picker`} onPress={close} />
        <MotionView enter effect="pop" pointerEvents="box-none" style={{flex:1,justifyContent:"center"}}>
          <KeyboardAvoidingView enabled={Platform.OS === 'ios'} behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.pickerCard, !searchable && { height: undefined, maxHeight: '85%' }]}>
          {searchable?<SearchField label={"Search "+label} value={query} onChange={setQuery}><Text style={styles.pickerTitle}>{label}</Text></SearchField>:<Text style={styles.pickerTitle}>{label}</Text>}
          {hint && <Text style={styles.label}>{hint}</Text>}
          {!!maxChoices && <Text style={styles.label}>{draft.filter(id=>id!==exclusive).length} of {maxChoices} · {draft.map(id=>rows.find(r=>r[0]===id)?.[1]).join(' → ')}</Text>}
          <FlatList style={!searchable && {flexGrow: 0, flexShrink: 1}} keyboardShouldPersistTaps="handled" data={(maxChoices ? [...rows].sort(([a],[b])=>(draft.includes(a)?draft.indexOf(a):999)-(draft.includes(b)?draft.indexOf(b):999)):rows).filter(([, name]) => name.toLowerCase().includes(query.trim().toLowerCase()))} keyExtractor={([id]) => id}
            ListEmptyComponent={<Text style={styles.label}>{query.trim() ? 'No matching options.' : 'No options available.'}</Text>}
            renderItem={({ item: [id, name, icon] }) => {
              const selected = multiple ? draft.includes(id) : selectedId !== undefined ? selectedId === id : value === name;
              const blocked = !!multiple && !!maxChoices && !selected && id !== exclusive && draft.length >= maxChoices;
              return <Pressable disabled={blocked} accessibilityRole={multiple ? 'checkbox' : 'radio'} accessibilityLabel={name} accessibilityState={{ selected, checked: selected, disabled: blocked }} android_ripple={animate ? { color: tones.pressed } : undefined} style={[styles.pickerRow, blocked && { opacity: 0.45 }, selected && { backgroundColor: tones.pressed }]} onPress={() => {
                if (multiple) {
                  if (maxChoices) easeLayout();
                  setDraft(old => old.includes(id) ? old.filter(k => k !== id) :
                    id === exclusive ? [id] : [...old.filter(k => k !== exclusive), id]);
                } else { finish(() => onSelect(id)); }
               }}>
                <View style={styles.pickerRowContent}>
                  <View style={styles.selectValue}>
                    {icon ? <Ionicons name={icon as IconName} size={20} color={colors.primary} /> : null}
                    <Text style={styles.selectFieldText}>{maxChoices && selected && id!==exclusive ? (draft.indexOf(id)+1)+'. ':''}{name}</Text>
                    {!!maxChoices && selected && draft.indexOf(id)>0 && <Pressable accessibilityRole="button" accessibilityLabel={'Move '+name+' up'} style={{padding:10}} onPress={()=>{easeLayout();setDraft(old=>{const next=[...old];const i=next.indexOf(id);if(i>0){next.splice(i,1);next.splice(i-1,0,id);}return next;});}}><Ionicons name="arrow-up" size={20} color={colors.primary}/></Pressable>}
                  </View>
                  {multiple ? <MotionView trigger={selected} effect="pop"><Ionicons name={selected ? 'checkbox' : 'square-outline'} size={22} color={colors.primary} /></MotionView> : selected ? <Ionicons name="checkmark" size={20} color={colors.primary} /> : null}
                </View>
              </Pressable>;
            }} />
          {multiple && <PrimaryButton disabled={!!maxChoices && !draft.length} title="Save" onPress={() => { finish(() => onSelect(draft.join(','))); }} />}
          <SecondaryButton title="Cancel" onPress={close} />
        </KeyboardAvoidingView>
        </MotionView>
      </SafeAreaView>
    </Popup> : null}
  </View>;
}

export function Picker({ label, value, setValue, rows, info,autoOpen,onClose }: { autoOpen?:boolean; onClose?:()=>void; label: string; value?: string; setValue: (value: any) => void; rows: string[][]; info?: string }) {
  return <SelectField onClose={onClose} autoOpen={autoOpen} label={label} info={info} selectedId={value} value={rows.find(([id]) => id === value)?.[1] ?? (value ? 'Unavailable selection' : label==='Paid from account'?'Select account':'Select '+label.toLowerCase())} rows={rows} onSelect={setValue} />;
}

export function SaveIssues({ issues }: { issues: string[] }) {
  if (!issues.length) return null;
  return <Text accessibilityLiveRegion="polite" style={styles.error}>{issues.join('\n')}</Text>;
}

export function BackHeader({ title, action }: { title: string; action?: ReactNode }) {
  const navigation = useNavigation();
  return <View style={styles.backHeader}>
    <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => navigation.goBack()} style={styles.backButton}>
      <Ionicons name="chevron-back" size={26} color={colors.primary} />
    </Pressable>
    <Text style={styles.backTitle} maxFontSizeMultiplier={1.3} adjustsFontSizeToFit numberOfLines={2} minimumFontScale={0.75} accessibilityLabel={title}>{title}</Text>
    {action}
  </View>;
}

export function FormScreen({ title, children, headerAction }: { title: string; children: ReactNode; headerAction?: ReactNode }) {
  return <KeyboardAvoidingView enabled={Platform.OS === 'ios'} behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.background }}>
    <Screen><KeyboardSafeScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.formContent}>
      <BackHeader title={title} action={headerAction} />{children}
    </KeyboardSafeScrollView></Screen>
  </KeyboardAvoidingView>;
}

const styles = themedStyles(() => StyleSheet.create({
  error: { color: colors.negative, marginVertical: spacing.sm, fontWeight: '600' },
  label: { color: colors.text, marginBottom: spacing.sm, fontWeight: '600' },
  labelWrap: { marginBottom: spacing.sm },
  labelText: { color: colors.text, fontWeight: '600' },
  selectValue: { flexDirection: 'row', alignItems: 'center', columnGap: spacing.md, flexShrink: 1 },
  pickerRowContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  selectFieldWrap: { marginBottom: spacing.md },
  selectFieldClip: { borderRadius: radius.sm, overflow: 'hidden' },
  selectField: { minHeight: 48, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: spacing.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  selectFieldText: { flexShrink: 1, color: colors.text, fontSize: 16, fontWeight: '500' },
  formContent: { paddingBottom: spacing.xl },
  pickerOverlay: { flex: 1, justifyContent: 'center', padding: spacing.lg, backgroundColor: tones.scrim },
  pickerCard: { height:'90%', maxHeight:640, maxWidth:540, width:'100%', alignSelf:'center', padding: spacing.lg, borderRadius: 16, backgroundColor: colors.background },
  pickerTitle: { color: colors.text, fontWeight: '600', fontSize: 20, marginBottom: spacing.md },
  pickerRow: { minHeight: 48, justifyContent: 'center', padding: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  backHeader: { minHeight: 52, flexDirection: 'row', alignItems: 'center', marginBottom: spacing.md },
  backButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginRight: spacing.sm },
  backTitle: { flex: 1, color: colors.text, fontSize: typography.title, lineHeight: 32, fontWeight: '600' },
}));
