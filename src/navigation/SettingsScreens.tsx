import { AdaptiveText as Text } from '../components/AdaptiveText';
import { useThemeName } from '../features/device';
import { DeviceSettings } from '../features/Preferences';
import { BackupActions } from '../components/BackupActions';
import appConfig from '../../app.json';
import { useEffect, useEffectEvent, useState } from 'react';
import {
  AppHeader,
  Card,
  ListRow,
  PrimaryButton,
  Screen,
  SectionHeader,
  TextField,
} from '../components/common';
import { useAppDialog } from '../components/dialogs/AppDialogProvider';
import { BackHeader, FormScreen } from '../components/forms';
import { useAppData } from '../hooks/useAppData';
import { useCurrencyInfo } from '../hooks/useCurrencyInfo';
import { useSubmitGuard } from '../hooks/useSubmitGuard';
import { useDirtyForm } from '../hooks/useDirtyForm';
import { currencyRows } from '../utils/currency';
import { accountHasRecords } from '../services/accounts/AccountService';
import {
  weekStartRows,
  useThemedAlert,
  SettingSelectRow,
  styles,
} from './screenShared';

export function MoreScreen({ navigation }: any) {
  useThemeName();
  return (
    <Screen scroll>
      <AppHeader title="More" />
      <ListRow
        card
        groupPosition="first"
        icon="wallet-outline"
        title="Accounts"
        subtitle="Balances, transfers and reconciliation"
        onPress={() => navigation.navigate('Accounts')}
      />
      <ListRow
        card
        groupPosition="middle"
        icon="pie-chart-outline"
        title="Spending Plan"
        subtitle="Monthly and category limits"
        onPress={() => navigation.navigate('Budget')}
      />
      <ListRow
        card
        groupPosition="last"
        icon="stats-chart-outline"
        title="Insights"
        subtitle="Monthly reports, adjustments and exports"
        onPress={() => navigation.navigate('Insights')}
      />
      <ListRow
        card
        groupPosition="first"
        icon="trash-outline"
        title="Recently deleted"
        subtitle="Undo a manual transaction deletion"
        onPress={() => navigation.navigate('RecentDeletes')}
      />
      <ListRow
        card
        groupPosition="last"
        icon="settings-outline"
        title="Settings"
        subtitle="Appearance, privacy and backups"
        onPress={() => navigation.navigate('Settings')}
      />
    </Screen>
  );
}

export function PlanSettings({ navigation }: any) {
  const { db, settings, repo, refresh } = useAppData();
  const [threshold, setThreshold] = useState(
    settings?.budget_alert_threshold ?? '80',
  );
  const [autoCopyBudget, setAutoCopyBudget] = useState(
    settings?.budget_auto_copy_enabled ?? 'false',
  );
  const form = useSubmitGuard(refresh);
  const changed =
    threshold.trim() !== (settings?.budget_alert_threshold ?? '80') ||
    autoCopyBudget !== (settings?.budget_auto_copy_enabled ?? 'false');
  const dirty = useDirtyForm(changed, form.isSaving);
  const valid = /^([1-9]\d?|100)$/.test(threshold.trim());
  return (
    <FormScreen title="Plan settings">
      <TextField
        label="Budget warning threshold (%)"
        info="This controls the in-app budget warning. Set notification milestones separately below."
        value={threshold}
        onChangeText={setThreshold}
        keyboardType="number-pad"
      />
      <SettingSelectRow
        title="Automatically use last month's Spending Plan"
        value={autoCopyBudget}
        rows={[
          ['false', 'Off'],
          ['true', 'On'],
        ]}
        onSelect={setAutoCopyBudget}
        info="When on, the app copies available plan amounts once on the first load of an empty new month. Existing and removed budgets are never overwritten."
      />

      <PrimaryButton
        title="Save settings"
        disabled={!valid || !changed}
        saving={form.saving}
        onPress={() =>
          form.submit(async () => {
            if (!db || !valid) return;
            await db.withExclusiveTransactionAsync(async (txn) => {
              await repo.setSetting(
                txn,
                'budget_alert_threshold',
                threshold.trim(),
              );
              await repo.setSetting(
                txn,
                'budget_auto_copy_enabled',
                autoCopyBudget,
              );
            });
            await form.saved(
              'Plan settings saved',
              () => dirty.leave(() => navigation.goBack()),
              true,
            );
          })
        }
      />
      <ListRow
        card
        title="Budget notifications"
        onPress={() => navigation.navigate('AlertOptions', { page: 'budget' })}
      />
    </FormScreen>
  );
}
export function SettingsScreen({ navigation }: any) {
  const { db, settings, setSetting, refresh, transactions, repo } =
    useAppData();
  const { currencies } = useCurrencyInfo();
  const multiCurrency = currencies.length > 1;
  const alert = useThemedAlert();

  const [name, setName] = useState(settings?.user_name ?? '');
  const [currency, setCurrency] = useState(settings?.currency ?? 'PKR');
  const [weekStart, setWeekStart] = useState(settings?.week_start ?? 'MONDAY');
  const [savedSettings, setSavedSettings] = useState(
    [name.trim(), currency, weekStart].join('|'),
  );
  const form = useSubmitGuard(refresh);
  const { confirm } = useAppDialog();
  useDirtyForm(
    [name.trim(), currency, weekStart].join('|') !== savedSettings,
    form.isSaving,
  );
  const syncSavedDefaults = useEffectEvent(() => {
    if ([name.trim(), currency, weekStart].join('|') === savedSettings) {
      const next = [
        settings?.user_name ?? '',
        settings?.currency ?? 'PKR',
        settings?.week_start ?? 'MONDAY',
      ];
      setName(next[0]);
      setCurrency(next[1]);
      setWeekStart(next[2]);
      setSavedSettings(next.join('|'));
    }
  });
  useEffect(() => {
    syncSavedDefaults();
  }, [settings]);

  const persistSettings = () =>
    form.submit(async () => {
      if (!db) return;
      const cleanName = name.trim();
      if (!cleanName) return alert('Name required', 'Enter a profile name.');
      const currencyChanged = currency !== settings?.currency;
      if (
        currencyChanged &&
        transactions.length > 0 &&
        !(await confirm(
          multiCurrency
            ? {
                title: 'Change main currency?',
                message:
                  'Your accounts keep their own currency and nothing is converted. The main currency is shown first and is used for new accounts.',
                cancelText: 'Keep Editing',
              }
            : {
                title: 'Currency display will change',
                message:
                  'Changing the currency changes how amounts are displayed. Existing amounts will not be converted using exchange rates.',
                cancelText: 'Keep Editing',
              },
        ))
      )
        return;
      // One currency: everything is relabelled, as before. Several: only the main one changes.
      const relabelled =
        currencyChanged &&
        !multiCurrency &&
        (await repo.relabelOnlyCurrency(db, currency));
      await setSetting(db, 'user_name', cleanName);
      await setSetting(db, 'currency', currency);
      await setSetting(db, 'week_start', weekStart);
      // An unused starting Cash account follows the main currency; once it has records it keeps its own.
      if (
        currencyChanged &&
        !relabelled &&
        !(await accountHasRecords(db, 'account_cash_default'))
      )
        await db.runAsync(
          "UPDATE accounts SET currency = ?, updated_at = ? WHERE id = 'account_cash_default' AND opening_balance_minor = 0;",
          currency,
          new Date().toISOString(),
        );
      await form.saved('Settings saved', () =>
        setSavedSettings([name.trim(), currency, weekStart].join('|')),
      );
    });

  return (
    <FormScreen title="Settings">
      <SectionHeader title="General" />
      <TextField label="Profile name" value={name} onChangeText={setName} />
      <SettingSelectRow
        title={multiCurrency ? 'Main currency' : 'Currency'}
        value={currency}
        rows={currencyRows}
        onSelect={setCurrency}
        info={
          multiCurrency
            ? 'Shown first and used for new accounts. Each account keeps its own currency, and amounts are never converted. For money in another currency, add an account in that currency.'
            : undefined
        }
      />
      <SettingSelectRow
        title="Week starts on"
        value={weekStart}
        rows={weekStartRows}
        onSelect={setWeekStart}
      />
      <PrimaryButton
        title="Save general settings"
        onPress={persistSettings}
        saving={form.saving}
        disabled={
          !name.trim() ||
          [name.trim(), currency, weekStart].join('|') === savedSettings
        }
      />
      <SectionHeader title="Preferences" />
      {['Appearance', 'Home', 'Privacy', 'Backups'].map((page, i) => (
        <ListRow
          card
          key={page}
          title={page}
          subtitle={
            [
              'Theme, motion and touch',
              'Shortcuts and sections',
              'App lock and hidden amounts',
              'Automatic copies, export and restore',
            ][i]
          }
          onPress={() => navigation.navigate('Options', { page })}
        />
      ))}
      <ListRow
        card
        icon="notifications-outline"
        title="Notifications"
        subtitle="Notification centre and reminders"
        onPress={() => navigation.navigate('Notifications')}
      />
      <ListRow
        card
        icon="information-circle-outline"
        title="About"
        onPress={() => navigation.navigate('About')}
      />
    </FormScreen>
  );
}
export function OptionsScreen({ route }: any) {
  useThemeName();
  const page = route.params.page;
  return (
    <FormScreen title={page}>
      {page === 'Backups' ? <BackupActions /> : <DeviceSettings page={page} />}
    </FormScreen>
  );
}
export function AboutScreen() {
  useThemeName();
  return (
    <Screen scroll>
      <BackHeader title="About" />
      <Card>
        <Text style={styles.body}>Walleaf</Text>
        <Text style={styles.muted}>Version {appConfig.expo.version}</Text>
        <Text style={styles.muted}>
          Android build {appConfig.expo.android.versionCode}
        </Text>
        <Text style={styles.sectionSmall}>What’s new</Text>
        <Text style={styles.muted}>
          Find records across Walleaf, plan upcoming payments, split an exact
          amount and recover recent deletions.
        </Text>
        <Text style={styles.muted}>
          Local-first personal finance app. Your data stays on this device
          unless you export a backup.
        </Text>
      </Card>
    </Screen>
  );
}
