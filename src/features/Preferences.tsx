import { Reveal } from '../components/Motion';
import { useEffect, useState } from 'react';
import { ThemePicker } from './ThemePicker';
import { Ionicons } from '@expo/vector-icons';
import { Card, ListRow, SectionHeader } from '../components/common';
import { SelectField, FormScreen } from '../components/forms';
import { useAppDialog } from '../components/dialogs/AppDialogProvider';
import { useAppData } from '../hooks/useAppData';
import { localNotificationApi } from '../services/notifications/LocalNotificationApi';
import { applyPalette, colors } from '../theme';
import {
  homeSections,
  selectedSections,
  selectedShortcuts,
  shortcuts,
} from './homeOptions';
import {
  chooseTheme,
  device,
  saveOption,
  usePreferences,
  useThemeName,
} from './device';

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

const launcherActions = [
  {
    id: 'add',
    title: 'Add',
    icon: 'add-outline',
    subtitle: 'Choose Expense or Income',
  },
  {
    id: 'split',
    title: 'Split',
    icon: 'receipt-outline',
    subtitle: 'Split an expense',
  },
  {
    id: 'people',
    title: 'People',
    icon: 'people-outline',
    subtitle: 'See people and groups',
  },
] as const;

function AndroidShortcuts() {
  const [open, setOpen] = useState(false);
  const { showDialog } = useAppDialog();
  async function pin(id: string) {
    const requested = await device?.pinShortcut?.(id).catch(() => false);
    if (!requested)
      showDialog({
        title: 'Try the Walleaf icon',
        message:
          'Long-press Walleaf on your home screen. If your launcher shows shortcuts, hold one and drag it into place.',
      });
  }
  return (
    <>
      <ListRow
        card
        icon="apps-outline"
        title="App icon shortcuts"
        subtitle={
          open ? 'Tap an action to pin it.' : 'Pin actions to your home screen.'
        }
        expanded={open}
        onPress={() => setOpen(!open)}
      />
      <Reveal open={open}>
        <Card>
          {launcherActions.map(({ id, title, icon, subtitle }) => (
            <ListRow
              key={id}
              icon={icon}
              title={title}
              subtitle={subtitle}
              right={
                <Ionicons name="pin-outline" size={18} color={colors.primary} />
              }
              onPress={() => void pin(id)}
            />
          ))}
        </Card>
      </Reveal>
    </>
  );
}

// Prime the preview grid once after the route transition.
function ThemePanel({
  current,
  children,
}: {
  current: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [prepared, prepare] = useState(false);
  useEffect(() => {
    if (prepared) return;
    if (open) {
      prepare(true);
      return;
    }
    const id = setTimeout(() => prepare(true), 350);
    return () => clearTimeout(id);
  }, [open, prepared]);
  return (
    <>
      <ListRow
        card
        icon="color-palette-outline"
        title="Theme"
        expanded={open}
        subtitle={current}
        onPress={() => setOpen((v) => !v)}
      />
      <Reveal keepMounted open={open}>
        {prepared || open ? children : null}
      </Reveal>
    </>
  );
}

const backupId = 'walleaf-weekly-backup';
export function DeviceSettings({ page }: { page: 'Appearance' | 'Privacy' }) {
  const prefs = usePreferences();
  const { db } = useAppData();
  const { showDialog, confirm } = useAppDialog();
  const panels = selectedSections(prefs.homeSection);
  const selected = selectedShortcuts(prefs.quick);
  const [busy, setBusy] = useState(false);
  async function change(
    key: Exclude<keyof typeof prefs, 'saver'>,
    value: string,
  ) {
    if (busy || value === prefs[key]) return;
    setBusy(true);
    try {
      await saveOption(key, value);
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
  async function addWeekWidget() {
    const manual =
      'Long-press an empty area on your home screen, open Widgets, then drag Walleaf’s This week widget into place.';
    const proceed = await confirm({
      title: 'Add This week widget',
      message:
        'When Android asks, wait for the countdown to finish and tap Add. If no prompt appears, add it manually.\n\n' +
        manual,
      cancelText: 'Cancel',
      confirmText: 'Ask Android',
    });
    if (!proceed) return;
    // Let the confirmation modal close before Android takes focus.
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
    const requested = await device?.pinWeek?.().catch(() => false);
    if (!requested)
      showDialog({ title: 'Add the widget manually', message: manual });
  }
  if (page === 'Appearance')
    return (
      <>
        <ThemePanel current={prefs.theme}>
          <ThemePicker
            current={prefs.theme}
            choose={(name, x, y) =>
              void chooseTheme(name, x, y, applyPalette).catch(() =>
                showDialog({
                  title: 'Could not save theme',
                  message: 'Please choose the theme again.',
                }),
              )
            }
          />
        </ThemePanel>
        <SelectField
          label="Bottom navigation"
          value={
            prefs.navigationStyle === 'glass' ? 'Glass island' : 'Standard'
          }
          selectedId={prefs.navigationStyle}
          rows={[
            ['standard', 'Standard'],
            ['glass', 'Glass island'],
          ]}
          onSelect={(value) => void change('navigationStyle', value)}
        />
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
        <SectionHeader title="Home" />
        <SelectField
          label="In-app shortcuts"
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
        <SectionHeader title="Android home screen" />
        <AndroidShortcuts />
        <ListRow
          card
          icon="bar-chart-outline"
          title="Add This week widget"
          subtitle="Show spending in your main currency on the Android home screen. App lock or Hide amounts hides the chart."
          onPress={addWeekWidget}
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
