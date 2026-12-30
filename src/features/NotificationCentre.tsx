import { Reveal } from '../components/Motion';
import { Segments } from '../components/Segments';
import {useDirtyForm} from '../hooks/useDirtyForm';
import { useEffect,useState } from 'react';
import { AdaptiveText as Text } from '../components/AdaptiveText';
import { AppState,View, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppData } from '../hooks/useAppData';
import { useAppDialog } from '../components/dialogs/AppDialogProvider';
import { FormScreen, Picker, SelectField } from '../components/forms';
import {
  DateField,
  ListRow,
  PrimaryButton,
  SecondaryButton,
  SectionHeader,
  TextField,
  EmptyState,
} from '../components/common';
import { ReminderPreferences } from '../components/ReminderControls';
import { queueAppReminderReconciliation } from '../services/notifications/NotificationService';
import { colors, spacing } from '../theme';
import { saveOption, usePreferences } from './device';
import { readOptions, type AlertOptions } from './alertOptions';
import { journal, useJournal, writeJournal, type LogRow } from './alertJournal';
import { addDays, dateKeyToInputDate, inputDateToDateKey, todayLocal } from '../utils/date';
import { validMoneyInput } from '../utils/formValidation';
import { disableBackupReminder } from './Preferences';

const pages = {
  smart: 'Smart delivery',
  bills: 'Payments and subscriptions',
  people: 'People and settlements',
  budget: 'Budget warnings',
  accounts: 'Account balances',
  expenses: 'Expense check-in',
  backups: 'Backup reminders',
  weekly: 'Weekly summary',
  safety: 'Privacy and payment actions',
};
type Page = keyof typeof pages;
const week = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((v, i) => [
  String(i),
  v,
]);
const times = Array.from({ length: 48 }, (_, i) => {
  const t = String(Math.floor(i / 2)).padStart(2, '0') + (i % 2 ? ':30' : ':00');
  return [t, t];
});
const frequency = [
  ['0', 'Once'],
  ['1', 'Daily'],
  ['7', 'Weekly'],
  ['14', 'Every two weeks'],
  ['30', 'Every 30 days'],
];

function useJournalClock(log:LogRow[]){
  const [tick,setTick]=useState(0);
  useEffect(()=>{
    const refresh=()=>setTick(t=>t+1);
    const now=Date.now();
    const next=log.reduce((min,row)=>row.at>now?Math.min(min,row.at):min,Infinity);
    if(!Number.isFinite(next))return;
    const timer=setTimeout(refresh,Math.min(2147483647,next-now+10));
    const sub=AppState.addEventListener('change',state=>{if(state==='active')refresh();});
    return ()=>{clearTimeout(timer);sub?.remove();};
  },[log,tick]);
  return new Date().getTime();
}
export function AlertBell({ open }: { open: () => void }) {
  const { log, read } = useJournal();
  const now=useJournalClock(log);
  const { settings } = useAppData();
  const { alerts } = usePreferences();
  const unread =
    settings?.notifications_enabled === 'true' &&
    readOptions(alerts).history &&
    log.some((r) => r.at > read && r.at <= now && !r.status);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={unread ? 'Notifications, unread' : 'Notifications'}
      onPress={() => {
        if (unread) writeJournal({ read: Date.now() });
        open();
      }}
      style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
    >
      <Ionicons allowFontScaling={false} name="notifications-outline" size={21} color={colors.primary} />
      {unread && (
        <View
          style={{
            position: 'absolute',
            top: 9,
            right: 10,
            height: 8,
            width: 8,
            borderRadius: 4,
            backgroundColor: colors.negative,
          }}
        />
      )}
    </Pressable>
  );
}

export function NotificationCentre({ navigation }: any) {
  const prefs = usePreferences();
  const cfg = readOptions(prefs.alerts);
  const { settings } = useAppData();
  const enabled = settings?.notifications_enabled === 'true';
  const states: Record<Page, boolean> = {
    smart: true,
    bills: cfg.planned || cfg.subscriptions || cfg.cancellation,
    people: cfg.owe || cfg.owed,
    budget: cfg.budget || cfg.categories || cfg.pace,
    accounts: cfg.low || cfg.shortfall,
    expenses: cfg.expense !== 'off',
    backups: prefs.reminder === 'yes' || cfg.backup !== 'off',
    weekly: cfg.weekly,
    safety: true,
  };
  const link = (page: Page) => (
    <ListRow
      card
      key={page}
      title={pages[page]}
      subtitle={
        page === 'smart'
          ? cfg.time + ' · ' + (cfg.quiet ? 'Quiet hours' : 'All hours')
          : page === 'safety'
            ? prefs.lock === 'yes'
              ? 'App lock required'
              : cfg.actions === 'quick'
                ? 'Quick actions'
                : 'Review before recording'
            : states[page]
              ? enabled
                ? 'On'
                : 'Paused'
              : 'Off'
      }
      right={<Ionicons name="chevron-forward" size={18} color={colors.muted} />}
      onPress={() => navigation.push('AlertOptions', { page })}
    />
  );
  return (
    <FormScreen title="Notification centre">
      <ReminderPreferences />
      <ListRow
        card
        icon="time-outline"
        title="History and schedule"
        onPress={() => navigation.navigate('AlertHistory')}
      />
      <SectionHeader title="Delivery" />
      {link('smart')}
      {link('safety')}
      <SectionHeader title="Reminders" />
      {link('bills')}
      {link('people')}
      {link('expenses')}
      {link('backups')}
      <SectionHeader title="Financial alerts" />
      {link('budget')}
      {link('accounts')}
      {link('weekly')}
    </FormScreen>
  );
}

export function AlertOptionsScreen({ navigation, route }: any) {
  const page: Page = route.params.page;
  const prefs = usePreferences();
  const { accounts, people, db, settings } = useAppData();
  const { showDialog, showSuccess } = useAppDialog();
  const [cfg, set] = useState(() => readOptions(prefs.alerts));
  const [busy, setBusy] = useState(false);
  const [person, setPerson] = useState('');
  const [chosen, setChosen] = useState(accounts[0]?.id ?? '');
  const [date, setDate] = useState(dateKeyToInputDate(cfg.peopleStart || addDays(todayLocal(), 1)));
  const [custom, setCustom] = useState('');
  const [repeat, setRepeat] = useState('7');
  const [legacy, setLegacy] = useState(prefs.reminder === 'yes');
  const draft=JSON.stringify([cfg,legacy,date,custom,custom?repeat:null]);
  const [baseline]=useState(draft);
  const guard=useDirtyForm(draft!==baseline,()=>busy);
  const patch = (change: Partial<AlertOptions>) => set((old) => ({ ...old, ...change }));
  const toggle = (key: keyof AlertOptions, title: string, subtitle?: string) => (
    <ListRow
      card
      title={title}
      subtitle={subtitle}
      checked={!!cfg[key]}
      onPress={busy?undefined:() => patch({ [key]: !cfg[key] })}
    />
  );
  const pick = (key: keyof AlertOptions, label: string, rows: string[][] = times) => (
    <Picker label={label} rows={rows} value={String(cfg[key])} setValue={(v) => patch({ [key]: v })} />
  );
  const note = (s: string) => <Text style={{ color: colors.muted, marginBottom: spacing.md }}>{s}</Text>;
  const personRows = people.map((p) => [p.id, p.name]);
  function customRule() {
    if (!person) return;
    const day = inputDateToDateKey(custom);
    if (!day) return showDialog({ title: 'Choose a valid date' });
    patch({ followups: { ...cfg.followups, [person]: { date: day, every: repeat } } });
    setPerson('');
    setCustom('');
  }
  async function save() {
    if (busy || !db) return;
    const next = { ...cfg };
    if (page === 'smart' && cfg.quiet && cfg.from === cfg.until)
      return showDialog({ title: 'Choose different quiet hours' });
    if (page === 'people') {
      if (!validMoneyInput(cfg.peopleMinimum, { optional: true, allowZero: true }))
        return showDialog({ title: 'Check minimum amount' });
      const key = inputDateToDateKey(date);
      if (!key) return showDialog({ title: 'Choose a valid start date' });
      next.peopleStart = key;
      if (person && custom) {
        const day = inputDateToDateKey(custom);
        if (!day) return showDialog({ title: 'Check follow-up date' });
        next.followups = { ...cfg.followups, [person]: { date: day, every: repeat } };
      }
    }
    if (
      page === 'accounts' &&
      cfg.low &&
      (!Object.values(cfg.floors).some((v) => v.trim()) ||
        Object.values(cfg.floors).some((v) => !validMoneyInput(v, { optional: true })))
    )
      return showDialog({ title: 'Set a positive minimum for at least one account' });
    if (page === 'budget' && (cfg.budget || cfg.categories) && !cfg.thresholds.length)
      return showDialog({ title: 'Choose at least one threshold' });
    if (page === 'expenses' && cfg.expense !== 'off' && !cfg.days.length)
      return showDialog({ title: 'Choose at least one day' });
    if (page === 'backups' && cfg.backup !== 'off' && !next.backupStart)
      next.backupStart = new Date().toISOString();
    if (page === 'safety' && cfg.actions === 'secure' && prefs.lock !== 'yes')
      return showDialog({
        title: 'Turn on App lock first',
        message: 'Enable App lock in Settings to use your Android PIN or biometrics.',
      });
    setBusy(true);
    try {
      await saveOption('alerts', JSON.stringify(next));
      if (page === 'backups' && prefs.reminder === 'yes' && (!legacy || next.backup !== 'off'))
        await disableBackupReminder();
      if (!next.history)
        writeJournal({ cleared: Date.now(), log: journal().log.filter((r) => r.at > Date.now()) });
      const result = await queueAppReminderReconciliation(db);
      guard.leave(()=>navigation.goBack());
      showSuccess(
        result.failed.length
          ? 'Saved. Scheduling needs a retry.'
          : settings?.notifications_enabled === 'true'
            ? 'Notification preferences saved'
            : 'Saved. Turn on Notifications to start delivery.',
      );
    } catch {
      showDialog({
        title: 'Check notification settings',
        message: 'Could not finish applying these settings. Please retry.',
      });
    } finally {
      setBusy(false);
    }
  }
  return (
    <FormScreen title={pages[page]}>
      {page === 'smart' && (
        <>
          {note(
            'Applies to saved reminders. Quiet hours move alerts to the next allowed time. Grouped alerts open a list for review.',
          )}
          {pick('time', 'Default reminder time')}
          {pick('snooze', 'Snooze duration', [
            ['30', '30 minutes'],
            ['60', '1 hour'],
            ['180', '3 hours'],
            ['evening', 'Evening'],
            ['tomorrow', 'Tomorrow'],
            ['360', '6 hours'],
            ['custom', 'Custom time'],
          ])}
          <Reveal open={cfg.snooze==='custom'}>{pick('snoozeTime', 'Remind again at')}</Reveal>
          <Reveal open={cfg.snooze==='evening'}>{pick('evening', 'Evening time')}</Reveal>
          {toggle('quiet', 'Quiet hours')}
          <Reveal open={cfg.quiet} origin="left">
              {pick('from', 'Start')}
              {pick('until', 'End')}
          </Reveal>
          {toggle('combine', 'Group simultaneous reminders')}
          {toggle('history', 'Keep notification history', 'Up to 100 past reminders on this device')}
        </>
      )}
      {page === 'bills' && (
        <>
          {note('These switches respect the reminder dates and choices saved on individual payments.')}
          {toggle('planned', 'Planned expenses and income')}
          {toggle('subscriptions', 'Subscription renewals')}
          {toggle('cancellation', 'Cancellation deadlines')}
          {toggle('overdue', 'Follow up on unpaid expenses', 'After 1, 3, 7, 14, 21 and 28 days')}
          <SecondaryButton title="Manage upcoming items" onPress={() => navigation.navigate('Upcoming')} />
        </>
      )}
      {page === 'people' && (
        <>
          {note(
            'Only you receive these alerts. Full settlement removes pending reminders. Partial settlement updates the amount.',
          )}
          {toggle('owed', 'They owe me')}
          {toggle('owe', 'I owe them')}
          <TextField
            label="Minimum balance per currency (optional)"
            keyboardType="decimal-pad"
            value={cfg.peopleMinimum}
            onChangeText={(v) => patch({ peopleMinimum: v })}
          />
          <DateField label="Start date" allowPast allowFuture value={date} onChangeText={setDate} />
          {pick('peopleFrequency', 'Repeat', frequency)}
          <SelectField
            label="Include people"
            rows={personRows}
            multiple={cfg.peopleIds}
            hint="Leave empty for everyone."
            value={cfg.peopleIds.length ? cfg.peopleIds.length + ' selected' : 'Everyone'}
            onSelect={(v) => patch({ peopleIds: v ? v.split(',') : [] })}
          />
          <SectionHeader title="Individual dates" />
          {Object.entries(cfg.followups).map(([id, rule]) => (
            <ListRow
              key={id}
              title={people.find((p) => p.id === id)?.name ?? 'Unavailable person'}
              subtitle={rule.date + ' · ' + frequency.find((r) => r[0] === rule.every)?.[1]}
              right={<Text style={{ color: colors.primary }}>Reset</Text>}
              onPress={() => {
                const copy = { ...cfg.followups };
                delete copy[id];
                patch({ followups: copy });
              }}
            />
          ))}
          <Picker
            label="Personalise a follow-up"
            rows={personRows.filter(([id]) => !cfg.peopleIds.length || cfg.peopleIds.includes(id))}
            value={person}
            setValue={(v) => {
              setPerson(v);
              setCustom(dateKeyToInputDate(cfg.followups[v]?.date || addDays(todayLocal(), 1)));
              setRepeat(cfg.followups[v]?.every ?? '7');
            }}
          />
          <Reveal open={!!person} origin="left">
              <DateField label="Follow-up date" allowFuture allowPast value={custom} onChangeText={setCustom} />
              <Picker label="Repeat for this person" rows={frequency} value={repeat} setValue={setRepeat} />
              <SecondaryButton title="Apply date" onPress={customRule} />
          </Reveal>
        </>
      )}
      {page === 'budget' && (
        <>
          {toggle('budget', 'Monthly budget')}
          {toggle('categories', 'Category limits')}
          {toggle('pace', 'Spending pace', 'Warn when usage exceeds the month elapsed by 10 percentage points.')}
          <SelectField
            label="Milestones"
            multiple={cfg.thresholds}
            rows={['50', '75', '80', '90', '100'].map((n) => [n, n + '%'])}
            value={cfg.thresholds.map((v) => v + '%').join(' · ')}
            onSelect={(v) => patch({ thresholds: v ? v.split(',') : [] })}
          />
          {note('Each milestone alerts once per budget per month. The in-app warning threshold is separate.')}
        </>
      )}
      {page === 'accounts' && (
        <>
          {toggle('low', 'Low balance')}
          {toggle(
            'shortfall',
            'Upcoming shortfall',
            'Compare each account with unpaid expenses through the next seven days.',
          )}
          <Reveal open={cfg.low} origin="left">
              {accounts
                .filter((a) => cfg.floors[a.id])
                .map((a) => (
                  <ListRow
                    key={a.id}
                    title={a.name}
                    subtitle={a.currency + ' ' + cfg.floors[a.id]}
                    onPress={() => setChosen(a.id)}
                  />
                ))}
              <Picker
                label="Account"
                value={chosen}
                rows={accounts.map((a) => [a.id, a.name + ' · ' + a.currency])}
                setValue={setChosen}
              />
              {!!chosen && (
                <TextField
                  label="Minimum balance (clear to disable)"
                  value={cfg.floors[chosen] ?? ''}
                  keyboardType="decimal-pad"
                  onChangeText={(v) => patch({ floors: { ...cfg.floors, [chosen]: v } })}
                />
              )}
          </Reveal>
        </>
      )}
      {page === 'expenses' && (
        <>
          {pick('expense', 'Check-in', [
            ['off', 'Off'],
            ['daily', 'Every selected day'],
            ['empty', 'Only if no expenses recorded'],
          ])}
          {pick('evening', 'Check-in time')}
          <SelectField
            label="Days"
            rows={week}
            multiple={cfg.days}
            value={cfg.days.map((d) => week[Number(d)][1].slice(0, 3)).join(' · ')}
            onSelect={(v) => patch({ days: v ? v.split(',') : [] })}
          />
        </>
      )}
      {page === 'backups' && (
        <>
          {legacy && (
            <ListRow
              card
              title="Existing Sunday reminder"
              subtitle="Tap to disable. A new interval replaces it."
              onPress={() => setLegacy(false)}
            />
          )}
          {pick('backup', 'Backup interval', [
            ['off', 'Off'],
            ['7', '7 days'],
            ['15', '15 days'],
            ['30', '30 days'],
          ])}
          {toggle('backupChanged', 'Only after new or edited entries')}
          {pick('backupChanges', 'Also remind after', [
            ['0', 'Interval only'],
            ['50', '50 entries'],
            ['100', '100 entries'],
          ])}
          {note(
            prefs.lastBackup
              ? 'Last confirmed backup · ' + new Date(prefs.lastBackup).toLocaleString()
              : 'Confirm that you saved a copy after exporting. Opening the share sheet never counts as a backup.',
          )}
        </>
      )}
      {page === 'weekly' && (
        <>
          {toggle('weekly', 'Weekly summary', 'Income and spending in your primary currency.')}
          {pick('weekday', 'Day', week)}
          {pick('weeklyTime', 'Delivery time')}
        </>
      )}
      {page === 'safety' && (
        <>
          {prefs.lock === 'yes' ? (
            note(
              'App lock requires Android authentication when reopening Walleaf. Payment actions open the protected record. Notification details stay private.',
            )
          ) : (
            <>
              {toggle('privacy', 'Hide notification details', 'Show a generic message outside Walleaf.')}
              {pick('actions', 'Payment actions', [
                ['review', 'Review before recording'],
                ['quick', 'Quick actions'],
                ['secure', 'Secure with App lock'],
              ])}
              {note(
                'Quick actions can record money without opening Walleaf. Review opens the item for confirmation. Enable App lock in Settings for secure actions.',
              )}
            </>
          )}
        </>
      )}
      <PrimaryButton title="Save" disabled={JSON.stringify(cfg)===JSON.stringify(readOptions(prefs.alerts)) && legacy===(prefs.reminder==='yes') && !(page==='people' && (custom || date!==dateKeyToInputDate(cfg.peopleStart || addDays(todayLocal(),1))))} saving={busy} onPress={save} />
    </FormScreen>
  );
}

export function AlertHistory({ navigation }: any) {
  const { log } = useJournal();
  const { alerts } = usePreferences();
  const cfg = readOptions(alerts);
  const [future, choose] = useState(false);
  const now = useJournalClock(log);
  const rows = log
    .filter((row) => (future ? row.at > now : row.at <= now))
    .sort((a, b) => (future ? a.at - b.at : b.at - a.at));
  const { db } = useAppData();
  const { confirm, showDialog } = useAppDialog();
  const open = (r: LogRow) => {
    if (r.at <= now)
      writeJournal({
        log: journal().log.map((item) =>
          item.at === r.at && item.key === r.key ? { ...item, status: item.status ?? 'Opened' } : item,
        ),
      });
    if (r.panel === 'person') navigation.navigate('PersonDetail', { personId: r.sourceId });
    else if (r.panel === 'planned') navigation.navigate('PlannedPaymentDetail', { plannedPaymentId: r.sourceId });
    else if (r.panel === 'subscription') navigation.navigate('SubscriptionDetail', { subscriptionId: r.sourceId });
    else if (r.panel === 'expense') navigation.navigate('TransactionForm', { type: 'EXPENSE' });
    else
      navigation.navigate(
        (
          {
            budget: 'Budget',
            accounts: 'Accounts',
            report: 'Report',
            backup: 'Settings',
            upcoming: 'Upcoming',
          } as Record<string, string>
        )[r.panel] ?? 'Notifications',
      );
  };
  return (
    <FormScreen title="Notifications" headerAction={
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Notification settings"
        onPress={() => navigation.navigate('Notifications')}
        style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
      >
        <Ionicons allowFontScaling={false} name="notifications-outline" size={25} color={colors.primary} />
        <View style={{ position: 'absolute', bottom: 6, right: 5, borderRadius: 10, padding: 1, backgroundColor: colors.background }}>
          <Ionicons allowFontScaling={false} name="settings" size={15} color={colors.primary} />
        </View>
      </Pressable>
    }>
      <Segments options={['Received','Scheduled']} selected={future?'Scheduled':'Received'} onChange={v=>choose(v==='Scheduled')} />
      <Text style={{ color: colors.muted }}>
        Times are scheduled times. Android may delay or suppress delivery.
      </Text>
      {!rows.length && (
        <EmptyState
          title={future ? 'No scheduled reminders' : cfg.history ? 'No past reminders' : 'History is off'}
        />
      )}
      {rows.map((r) => (
        <View key={r.key + ':' + r.at}>
          <ListRow
            card
            title={r.title}
            titleLines={2}
            subtitle={new Date(r.at).toLocaleString() + (r.status ? ' · ' + r.status : '') + ' · ' + r.body}
            onPress={() => open(r)}
          />
          {future && r.key.startsWith('wl19_') && (
            <SecondaryButton
              title={r.key.startsWith('wl19_late:')?'Stop follow-ups for this bill':'Dismiss reminder'}
              onPress={async () => {
                try {
                  await saveOption(
                    'alerts',
                    JSON.stringify({ ...cfg, dismissed: [...cfg.dismissed, r.key.startsWith('wl19_late:') ? r.key.slice(5,r.key.lastIndexOf(':')) : r.key.slice(5)].slice(-150) }),
                  );
                  if (db && (await queueAppReminderReconciliation(db)).failed.length) throw Error();
                } catch {
                  showDialog({ title: 'Could not dismiss reminder', message: 'Please refresh reminder status.' });
                }
              }}
            />
          )}
        </View>
      ))}
      {!future && !!rows.length && (
        <>
          <SecondaryButton title="Mark all as read" onPress={() => writeJournal({ read: Date.now() })} />
          <SecondaryButton
            title="Clear history"
            onPress={async () => {
              if (
                await confirm({
                  title: 'Clear reminder history?',
                  message: 'Scheduled alerts and financial records stay intact.',
                  confirmText: 'Clear',
                })
              )
                writeJournal({
                  log: journal().log.filter((r) => r.at > Date.now()),
                  cleared: Date.now(),
                  read: Date.now(),
                });
            }}
          />
        </>
      )}
    </FormScreen>
  );
}
