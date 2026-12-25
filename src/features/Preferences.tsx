import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Card, ListRow, SectionHeader } from '../components/common';
import { SelectField, FormScreen } from '../components/forms';
import { useAppDialog } from '../components/dialogs/AppDialogProvider';
import { useAppData } from '../hooks/useAppData';
import { localNotificationApi } from '../services/notifications/LocalNotificationApi';
import { applyPalette, colors, spacing } from '../theme';
import { palettes, type ThemeName } from '../theme/palettes';
import { homeSections, selectedSections, selectedShortcuts, shortcuts } from './homeOptions';
import { saveOption, usePreferences } from './device';

export function UpcomingScreen({ navigation }: any) {
  return <FormScreen title="Upcoming">
    <ListRow card icon="calendar-outline" title="Planned Payments" subtitle="Bills and scheduled income" onPress={() => navigation.navigate('Planned')} />
    <ListRow card icon="repeat-outline" title="Subscriptions" subtitle="Renewals and recurring services" onPress={() => navigation.navigate('Subscriptions')} />
  </FormScreen>;
}

export async function disableBackupReminder() {
  await localNotificationApi.cancelScheduledNotificationAsync(backupId);
  await saveOption('reminder', 'no');
}

const backupId = 'walleaf-weekly-backup';
export function DeviceSettings({ dirty,children }: { dirty: boolean; children?:React.ReactNode }) {
  const prefs = usePreferences();
  const { db } = useAppData();
  const { showDialog, confirm } = useAppDialog();
  const panels = selectedSections(prefs.homeSection);
  const selected = selectedShortcuts(prefs.quick);
  const [busy, setBusy] = useState(false);
  const [choosing, setChoosing] = useState(false);
  async function change(key: Exclude<keyof typeof prefs, 'saver'>, value: string) {
    if (busy || value === prefs[key]) return;
    setBusy(true);
    try {
      if (key === 'theme') {
        if (dirty) throw Error('Save or discard your settings changes first.');
        if (!await confirm({ title: 'Apply ' + value + '?', message: 'Walleaf will return to Home. Finish any open forms before switching.', confirmText: 'Apply theme' })) return;
      }
      await saveOption(key, value, key === 'theme' ? () => applyPalette(value) : undefined);
      if(key==='lock' && db) await (await import('../services/notifications/NotificationService')).queueAppReminderReconciliation(db);
    } catch (error) { showDialog({ title: 'Preference unavailable', message: error instanceof Error ? error.message : 'Try again.' }); }
    finally { setBusy(false); }
  }
  return <>
    <ListRow card icon="color-palette-outline" title="Theme" subtitle={prefs.theme} onPress={() => setChoosing(!choosing)} />
    {choosing ? <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
      {(Object.keys(palettes) as ThemeName[]).map(name => {
        const [background,, primary, text] = palettes[name];
        return <Pressable key={name} disabled={busy} accessibilityRole="radio" accessibilityState={{ checked: prefs.theme === name }}
          onPress={() => void change('theme', name)} style={{ width: '48%', margin: '1%', borderRadius: 16, padding: spacing.md,
            backgroundColor: background, borderColor: prefs.theme === name ? primary : colors.border, borderWidth: 2 }}>
          <Text style={{ color: primary, fontSize: 20 }}>●</Text>
          <Text style={{ color: text, fontWeight: '600' }}>{name}{prefs.theme === name ? ' ✓' : ''}</Text>
        </Pressable>;
      })}
    </View> : null}
    <ListRow card title="Touch feedback" checked={prefs.haptic==='yes'} onPress={busy?undefined:()=>void change('haptic',prefs.haptic==='yes'?'no':'yes')} icon="phone-portrait-outline" />
    <ListRow card title="Smooth animations" checked={prefs.motion!=='no'} onPress={busy?undefined:()=>void change('motion',prefs.motion==='no'?'yes':'no')} icon="sparkles-outline" />
    <SelectField label="Home shortcuts" value={['Add', 'Split', ...selected.map(s => s.label)].join(' · ')}
      rows={shortcuts.map(s => [s.route,s.label,s.icon])} multiple={selected.map(s => s.route)}
      hint="Add and Split stay on Home. Uncheck Accounts to use the balance card instead." onSelect={v => void change('quick','v2:' + v)} />
    <SelectField label="Home sections" value={panels.map(id => homeSections.find(r => r[0] === id)?.[1]).join(' · ')}
      rows={homeSections} multiple={panels} maxChoices={3} exclusive="none"
      hint="Uncheck to free a slot. Use ↑ to reorder." onSelect={v => void change('homeSection', v)} />
    {children}
    <SectionHeader title="Privacy and backups" />
    <Card>
      <ListRow checked={prefs.lock==='yes'} title="App lock" subtitle={prefs.lock === 'yes' ? 'On · Android screen lock' : 'Off · Use your device PIN or biometrics'}
        onPress={busy?undefined:() => void change('lock',prefs.lock === 'yes' ? 'no' : 'yes')} />
    </Card>
  </>;
}
