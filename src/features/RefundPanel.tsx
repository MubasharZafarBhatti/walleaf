import { useState } from 'react';
import { AdaptiveText as Text } from '../components/AdaptiveText';
import {
  Card,
  PrimaryButton,
  SecondaryButton,
  TextField,
} from '../components/common';
import { Reveal } from '../components/Motion';
import { useAppDialog } from '../components/dialogs/AppDialogProvider';
import { useAppData } from '../hooks/useAppData';
import { useDirtyForm } from '../hooks/useDirtyForm';
import { useSubmitGuard } from '../hooks/useSubmitGuard';
import {
  recordRefund,
  refundBalance,
  undoRefund,
} from '../services/finance/RefundService';
import type { Transaction } from '../types/models';
import { colors } from '../theme';
import {
  dateKeyToInputDate,
  displayFullDate,
  inputDateToDateKey,
  todayLocal,
} from '../utils/date';
import {
  formatMoney,
  minorUnitsToMoney,
  moneyToMinorUnits,
} from '../utils/money';

export function RefundPanel({
  transaction: tx,
  currency,
  back,
  onActive,
}: {
  onActive: (active: boolean) => void;
  transaction: Transaction;
  currency: string;
  back: () => void;
}) {
  const { db, transactions, refresh } = useAppData();
  const { confirm, showDialog } = useAppDialog();
  const form = useSubmitGuard(refresh);
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [today] = useState(() => dateKeyToInputDate());
  const [date, setDate] = useState(today);
  const guard = useDirtyForm(
    open && (!!amount || date !== today),
    form.isSaving,
  );
  const fmt = (v: number) => formatMoney(v, currency);
  const { remaining, refunds, returned } = refundBalance(tx, transactions);
  const minor = moneyToMinorUnits(amount);
  const day = inputDateToDateKey(date);
  const issue =
    !Number.isSafeInteger(minor) || minor <= 0
      ? 'Enter a positive refund amount.'
      : minor > remaining
        ? 'Refund exceeds the remaining purchase amount.'
        : !day || day < tx.occurred_on || day > todayLocal()
          ? 'Choose a date from the purchase through today.'
          : '';
  function reset() {
    setOpen(false);
    onActive(false);
    setAmount('');
    setDate(today);
  }
  const undo = (r: Transaction) =>
    form.submit(async () => {
      if (
        !db ||
        !(await confirm({
          title: 'Undo refund?',
          message:
            'Deduct ' +
            fmt(-r.amount_minor) +
            ' from the account and restore that amount to spending?',
          confirmText: 'Undo refund',
          destructive: true,
        }))
      )
        return;
      await undoRefund(db, r);
      await form.saved(
        'Refund reversed',
        () => {
          reset();
          if (tx.source === 'REFUND') guard.leave(back);
        },
        tx.source === 'REFUND',
      );
    });
  if (tx.source === 'REFUND')
    return (
      <SecondaryButton
        title="Undo refund"
        disabled={form.saving}
        onPress={() => undo(tx)}
      />
    );
  return (
    <>
      {returned > 0 && (
        <Card>
          <Text style={{ color: colors.text }}>
            Refunded {fmt(returned)} · Net expense {fmt(remaining)}
          </Text>
          {refunds.map((r) => (
            <SecondaryButton
              key={r.id}
              disabled={form.saving || open}
              title={
                'Undo ' +
                fmt(-r.amount_minor) +
                ' · ' +
                displayFullDate(r.occurred_on)
              }
              onPress={() => undo(r)}
            />
          ))}
        </Card>
      )}
      {remaining > 0 && (
        <SecondaryButton
          expanded={open}
          title={open ? 'Cancel refund' : 'Record refund'}
          disabled={form.saving}
          onPress={() => {
            if (open) return guard.discard(reset);
            setOpen(true);
            onActive(true);
          }}
        />
      )}
      <Reveal open={open}>
        <Card>
          <Text style={{ color: colors.muted }}>
            Returns money to this account and reduces spending on the refund
            date.
          </Text>
          <TextField
            label="Refund amount"
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            placeholder="0.00"
          />
          <SecondaryButton
            title={'Full remaining amount · ' + fmt(remaining)}
            onPress={() => setAmount(minorUnitsToMoney(remaining))}
          />
          <TextField
            label="Refund date"
            placeholder="DD-MM-YYYY"
            value={date}
            onChangeText={setDate}
          />
          <Text style={{ color: issue ? colors.negative : colors.text }}>
            {issue || 'Net expense after refund ' + fmt(remaining - minor)}
          </Text>
          <PrimaryButton
            title="Save refund"
            saving={form.saving}
            disabled={!!issue}
            onPress={() =>
              form.submit(async () => {
                if (!db || !day || issue) return;
                try {
                  await recordRefund(db, tx, remaining, minor, day);
                } catch (e) {
                  showDialog({
                    title: 'Refund not saved',
                    message:
                      e instanceof Error ? e.message : 'Check this purchase.',
                  });
                  return;
                }
                await form.saved('Refund recorded', reset);
              })
            }
          />
        </Card>
      </Reveal>
    </>
  );
}
