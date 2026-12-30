import { Reveal } from '../components/Motion';
import {
  localCopies,
  createCopy,
  pauseCopies,
  copyFailed,
} from '../services/backup/LocalCopies';
import { Picker } from './forms';
import { usePreferences, saveOption, device } from '../features/device';
import { themedStyles, colors } from '../theme';
import { useRef, useState } from 'react';
import { AdaptiveText as Text } from './AdaptiveText';
import { StyleSheet, View } from 'react-native';
import { Card, PrimaryButton, SecondaryButton, TextField } from './common';
import { useAppDialog } from './dialogs/AppDialogProvider';
import { useAppData } from '../hooks/useAppData';
import { backupService } from '../services/backup/BackupService';
import * as files from '../services/backup/BackupFiles';
import { LabelWithInfo } from './InfoTip';

export function BackupActions() {
  const { copies } = usePreferences();
  const [local, setLocal] = useState<ReturnType<typeof localCopies>>([]);
  const [expanded, expand] = useState(false);
  const { db, restoreBackup } = useAppData();
  const dialog = useAppDialog();
  const locked = useRef(false);
  const [protectedMode, setProtected] = useState(false);
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [encrypted, setEncrypted] = useState('');
  function resetPassword() {
    setProtected(false);
    setEncrypted('');
    setPassword('');
    setRepeat('');
  }
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<{
    text: string;
    preview: Awaited<ReturnType<typeof backupService.preview>>;
  } | null>(null);
  const run = async (work: () => Promise<void>) => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    try {
      await work();
    } catch (error) {
      dialog.showDialog({
        title: 'Backup action could not finish',
        message:
          error instanceof Error
            ? error.message
            : 'Please try again. Your existing data has not been replaced.',
      });
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };
  const confirmCopy = async (start: string) => {
    if (
      device &&
      (await dialog.confirm({
        title: 'Did you save a copy?',
        message:
          'Confirm only after checking the file was saved. This resets your backup reminder.',
        cancelText: 'Unconfirmed',
        confirmText: 'Saved',
      }))
    ) {
      await saveOption('lastBackup', start);
      if (db)
        await (
          await import('../services/notifications/NotificationService')
        ).queueAppReminderReconciliation(db);
    }
  };
  const exportBackup = () =>
    run(async () => {
      const start = new Date().toISOString();
      if (!protectedMode) {
        await files.shareBackup(await backupService.export());
        return confirmCopy(start);
      }
      if (!device) throw Error('Use the Android build for encrypted backups.');
      if (password.length < 12 || password !== repeat)
        throw Error(
          'Use at least 12 characters and enter the same password twice.',
        );
      const wrapped = await device.protect(
        await backupService.export(),
        password,
        false,
      );
      resetPassword();
      await files.shareBackup(wrapped, true);
      await confirmCopy(start);
    });
  const importBackup = () =>
    run(async () => {
      let text = encrypted || (await files.selectBackup());
      if (text === null) return;
      if (/^\s*\{\s*"encrypted"\s*:/.test(text)) {
        if (!encrypted) {
          resetPassword();
          setSelected(null);
          setEncrypted(text);
          return;
        }
        if (!device)
          throw Error('Use the Android build for encrypted backups.');
        text = await device.protect(text, password, true);
        resetPassword();
      }
      const preview = await backupService.preview(text);
      setSelected({ text, preview });
    });
  const restore = () =>
    run(async () => {
      if (!selected) return;
      if (
        !(await dialog.confirm({
          title: 'Replace current local data?',
          message:
            'This restores the selected backup and replaces all current local financial data on this device. It does not merge records. Export your current data first if you want to keep a copy.',
          confirmText: 'Replace and Restore',
          cancelText: 'Cancel',
          destructive: true,
        }))
      )
        return;
      const result = await restoreBackup(selected.text);
      if (result.refreshFailed || result.notificationsFailed) {
        dialog.showDialog({
          title: 'Backup restored',
          message: [
            'Your restored financial data is saved.',
            result.refreshFailed
              ? 'Use Retry on the loading screen to reload it. This will not repeat the restore.'
              : '',
            result.notificationsFailed
              ? 'Some reminders could not be reconciled. The app will retry on its next refresh or foreground visit.'
              : '',
          ]
            .filter(Boolean)
            .join('\n\n'),
        });
      } else dialog.showSuccess('Backup restored');
    });
  return (
    <Card>
      <View style={styles.content}>
        <LabelWithInfo
          label="Local backup"
          info="Standard exports are readable JSON. A password protects only the file you export. Store them safely. Nothing is uploaded automatically. Restore replaces the data on this phone; choosing a file first only reads and previews it."
          textStyle={styles.heading}
        />
        {protectedMode || encrypted ? (
          <>
            <Text style={styles.helper}>
              {encrypted
                ? 'Enter the backup password to preview the file.'
                : 'Keep this password safe. It cannot be recovered. Only this export is encrypted.'}
            </Text>
            <TextField
              label="Backup password"
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              value={password}
              onChangeText={setPassword}
            />
            {protectedMode ? (
              <TextField
                label="Confirm password"
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                value={repeat}
                onChangeText={setRepeat}
              />
            ) : null}
            <PrimaryButton
              title={encrypted ? 'Unlock preview' : 'Save encrypted backup'}
              onPress={encrypted ? importBackup : exportBackup}
              disabled={busy || !password}
            />
            <SecondaryButton
              title="Cancel"
              onPress={resetPassword}
              disabled={busy}
            />
          </>
        ) : (
          <>
            <SecondaryButton
              title="Export Backup"
              onPress={exportBackup}
              disabled={busy}
            />
            <SecondaryButton
              title="Password-protected export"
              onPress={() => {
                setSelected(null);
                setProtected(true);
              }}
              disabled={busy}
            />
            <SecondaryButton
              title="Import / Restore Backup"
              onPress={importBackup}
              disabled={busy}
            />
          </>
        )}
        <Picker
          label="Automatic local copies"
          value={copies}
          rows={[
            ['0', 'Off'],
            ['3', 'Keep 3 days'],
            ['7', 'Keep 7 days'],
            ['14', 'Keep 14 days'],
          ]}
          setValue={(value) =>
            void run(async () => {
              await pauseCopies();
              await saveOption('copies', value);
              if (value !== '0') await createCopy();
              setLocal(localCopies());
            })
          }
        />
        <Text style={styles.helper}>
          After changes, Walleaf keeps the latest copy for each day used. These
          unencrypted copies stay in private app storage. Uninstalling removes
          them. Export a separate backup before uninstalling.
        </Text>
        {copyFailed() && (
          <Text style={{ color: colors.negative }}>
            Automatic backup failed. Check free space and try again.
          </Text>
        )}
        {copies !== '0' && (
          <SecondaryButton
            title="Back up now"
            disabled={busy}
            onPress={() =>
              void run(async () => {
                await createCopy();
                setLocal(localCopies());
                dialog.showSuccess('Local copy saved');
              })
            }
          />
        )}
        <SecondaryButton
          expanded={expanded}
          title={expanded ? 'Hide local copies' : 'View local copies'}
          disabled={busy}
          onPress={() =>
            void run(async () => {
              setLocal(localCopies());
              expand(!expanded);
            })
          }
        />
        <Reveal open={expanded}>
          {!local.length && (
            <Text style={styles.helper}>No local copies yet.</Text>
          )}
          {local.map((file) => (
            <SecondaryButton
              key={file.name}
              disabled={busy}
              title={
                'Preview ' +
                new Date(Number(file.name.slice(19, -5))).toLocaleString()
              }
              onPress={() =>
                void run(async () => {
                  const text = await file.text();
                  const preview = await backupService.preview(text);
                  resetPassword();
                  setSelected({ text, preview });
                })
              }
            />
          ))}
        </Reveal>
        {busy && (
          <Text accessibilityLiveRegion="polite" style={styles.helper}>
            Working…
          </Text>
        )}
        {selected && (
          <View style={styles.content}>
            <Text style={styles.heading}>Restore preview</Text>
            <Text style={styles.helper}>
              {new Date(selected.preview.createdAt).toLocaleString()}
            </Text>
            <Text style={styles.helper}>
              Backup format {selected.preview.backupVersion} ·{' '}
              {selected.preview.compatibility}
            </Text>
            {(
              [
                ['accounts', 'Accounts'],
                ['transactions', 'Transactions'],
                ['people', 'People'],
                ['groups', 'Groups'],
                ['budgets', 'Spending Plans'],
                ['goals', 'Goals'],
                ['planned_payments', 'Planned Payments'],
                ['subscriptions', 'Subscriptions'],
              ] as const
            ).map(([key, label]) => (
              <Text key={key} style={styles.helper}>
                {label}: {selected.preview.counts[key]}
              </Text>
            ))}
            <Text style={styles.helper}>
              Includes archived records and linked history. Current data will be
              replaced.
            </Text>
            <PrimaryButton
              title="Restore This Backup"
              onPress={restore}
              disabled={busy}
            />
            <SecondaryButton
              title="Cancel Preview"
              onPress={() => setSelected(null)}
              disabled={busy}
            />
          </View>
        )}
      </View>
    </Card>
  );
}
const styles = themedStyles(() =>
  StyleSheet.create({
    content: { gap: 12 },
    heading: { color: colors.text, fontSize: 18, fontWeight: '600' },
    helper: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  }),
);
