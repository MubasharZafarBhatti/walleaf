import { Reveal } from '../components/Motion';
import { useState } from 'react';
import { AdaptiveText as Text } from '../components/AdaptiveText';
import { Pressable, View } from 'react-native';
import { Card, ListRow } from '../components/common';
import { SelectField, FormScreen } from '../components/forms';
import { useAppDialog } from '../components/dialogs/AppDialogProvider';
import { useAppData } from '../hooks/useAppData';
import { localNotificationApi } from '../services/notifications/LocalNotificationApi';
import { applyPalette, spacing } from '../theme';
import { palettes, type ThemeName } from '../theme/palettes';
import {
  homeSections,
  selectedSections,
  selectedShortcuts,
  shortcuts,
} from './homeOptions';
import { device, saveOption, usePreferences, useThemeName } from './device';

export function UpcomingScreen({ navigation }: any) {
  useThemeName();
  return (
    <FormScreen title="Upcoming">
      <ListRow
        card
        icon="calendar-outline"
        title="Planned Payments"
        subtitle="Bills and scheduled income"
        onPress={() => navigation.navigate('Planned')}
      />
      <ListRow
        card
        icon="repeat-outline"
        title="Subscriptions"
        subtitle="Renewals and recurring services"
        onPress={() => navigation.navigate('Subscriptions')}
      />
    </FormScreen>
  );
}

export async function disableBackupReminder() {
  await localNotificationApi.cancelScheduledNotificationAsync(backupId);
  await saveOption('reminder', 'no');
}

const backupId = 'walleaf-weekly-backup';
export function DeviceSettings({
  page,
}: {
  page: 'Home' | 'Appearance' | 'Privacy';
}) {
  const prefs = usePreferences();
  const { db } = useAppData();
  const { showDialog } = useAppDialog();
  const panels = selectedSections(prefs.homeSection);
  const selected = selectedShortcuts(prefs.quick);
  const [busy, setBusy] = useState(false);
  const [choosing, setChoosing] = useState(false);
  async function change(
    key: Exclude<keyof typeof prefs, 'saver'>,
    value: string,
  ) {
    if (busy || value === prefs[key]) return;
    setBusy(true);
    try {
      await saveOption(
        key,
        value,
        key === 'theme' ? () => applyPalette(value) : undefined,
      );
      if ((key === 'lock' || key === 'masked') && db)
        await (
          await import('../services/notifications/NotificationService')
        ).queueAppReminderReconciliation(db);
    } catch (error) {
      showDialog({
        title: 'Preference unavailable',
        message: error instanceof Error ? error.message : 'Try again.',
      });
    } finally {
      setBusy(false);
    }
  }
  if (page === 'Appearance')
    return (
      <>
        <ListRow
          card
          icon="color-palette-outline"
          title="Theme"
          expanded={choosing}
          subtitle={prefs.theme}
          onPress={() => setChoosing(!choosing)}
        />
        <Reveal open={choosing} origin="left">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {(Object.keys(palettes) as ThemeName[]).map((name) => {
              const [background, surface, primary, ink, , border, , bars] = palettes[name];
              const selected = prefs.theme === name;
              return (
                <Pressable
                  key={name}
                  disabled={busy}
                  accessibilityRole="radio"
                  accessibilityLabel={name}
                  accessibilityState={{ checked: prefs.theme === name }}
                  onPress={() => void change('theme', name)}
                  style={{
                    width: '48%',
                    margin: '1%',
                    borderRadius: 16,
                    padding: spacing.md,
                    backgroundColor: background,
                    borderColor: selected ? primary : border,
                    borderWidth: 2,
                  }}
                >
                  <View accessible={false} importantForAccessibility="no-hide-descendants"
                    style={{flexDirection:'row',alignItems:'flex-end',gap:4,padding:8,borderRadius:8,backgroundColor:surface,marginBottom:8}}>
                    {[8,16,12,20,16,8,12].map((height,index)=><View key={index} style={{flex:1,height,borderRadius:3,backgroundColor:index===6?primary:bars}}/>)}
                  </View>
                  <Text style={{ color: ink, fontWeight: '600' }}>
                    {name}
                    {prefs.theme === name ? ' ✓' : ''}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Reveal>
        <ListRow
          card
          title="Touch feedback"
          checked={prefs.haptic === 'yes'}
          onPress={
            busy
              ? undefined
              : () =>
                  void change('haptic', prefs.haptic === 'yes' ? 'no' : 'yes')
          }
          icon="phone-portrait-outline"
        />
        <ListRow
          card
          title="Smooth animations"
          checked={prefs.motion !== 'no'}
          onPress={
            busy
              ? undefined
              : () =>
                  void change('motion', prefs.motion === 'no' ? 'yes' : 'no')
          }
          icon="sparkles-outline"
        />
      </>
    );
  if (page === 'Home')
    return (
      <>
        <SelectField
          label="Home shortcuts"
          value={['Add', 'Split', ...selected.map((s) => s.label)].join(' · ')}
          rows={shortcuts.map((s) => [s.route, s.label, s.icon])}
          multiple={selected.map((s) => s.route)}
          hint="Add and Split stay on Home. Select any extra shortcuts you want."
          onSelect={(v) => void change('quick', 'v2:' + v)}
        />
        <SelectField
          label="Home sections"
          value={panels
            .map((id) => homeSections.find((r) => r[0] === id)?.[1])
            .join(' · ')}
          rows={homeSections}
          multiple={panels}
          maxChoices={3}
          exclusive="none"
          hint="Uncheck to free a slot. Use ↑ to reorder."
          onSelect={(v) => void change('homeSection', v)}
        />
        <ListRow
          card
          icon="bar-chart-outline"
          title="Add This week widget"
          subtitle="Show spending in your main currency on the Android home screen. App lock or Hide amounts hides the chart."
          onPress={async () => {
            if (await device?.pinWeek?.().catch(() => false)) return;
            showDialog({
              title: 'Add This week widget',
              message: 'Long-press an empty space on your Android home screen. Select Widgets, then Walleaf, then This week.',
            });
          }}
        />
      </>
    );
  return (
    <>
      <Card>
        <ListRow
          title="Hide amounts"
          subtitle="Mask financial amounts throughout Walleaf. Files you export still contain amounts."
          checked={prefs.masked === 'yes'}
          onPress={
            busy
              ? undefined
              : () =>
                  void change('masked', prefs.masked === 'yes' ? 'no' : 'yes')
          }
        />
        <ListRow
          checked={prefs.lock === 'yes'}
          title="App lock"
          subtitle={
            prefs.lock === 'yes'
              ? 'On · Android screen lock'
              : 'Off · Use your device PIN or biometrics'
          }
          onPress={
            busy
              ? undefined
              : () => void change('lock', prefs.lock === 'yes' ? 'no' : 'yes')
          }
        />
      </Card>
    </>
  );
}
