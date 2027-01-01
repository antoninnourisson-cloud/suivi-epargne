// « Corriger un mouvement » : libellé, montant, date. Ce que la correction change (solde, autre moitié d'un
// virement) est écrit avant d'enregistrer ; un refus est expliqué dans la feuille (lib/commands/editMovement).
import React, { useRef, useState } from 'react';
import { editLock, editMovement, type CommandState, type MovementEdit } from '../../lib/commands';
import { toCents } from '../../lib/cents';
import { isISODay, parseISODate } from '../../lib/dates';
import { formatEUR, frenchDay } from '../../lib/format';
import type { AccountMovement, SavingsAccount } from '../../types';
import { Modal } from '../Modal';
import { NumberInput } from '../NumberInput';
import { Button, Notice, SheetFooter, SheetHeader, TextField } from '../ui';
import { useCloseGuard } from '../useCloseGuard';

interface EditMovementSheetProps {
  state: CommandState;
  account: SavingsAccount;
  movement: AccountMovement;
  onClose: () => void;
  /** Renvoie le refus à afficher, `null` si la correction est enregistrée. */
  onSave: (edit: MovementEdit) => string | null;
}

export const EditMovementSheet: React.FC<EditMovementSheetProps> = ({ state, account, movement, onClose, onSave }) => {
  const [label, setLabel] = useState(movement.label);
  const [amount, setAmount] = useState(movement.amount);
  const [date, setDate] = useState(movement.date);
  const [unreadable, setUnreadable] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const labelRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const lock = editLock(state, account.id, movement.id);

  const edit: MovementEdit = { accountId: account.id, movementId: movement.id, amount, date, label };
  const dirty = label.trim() !== movement.label || amount !== movement.amount || date !== movement.date || unreadable;
  const readable = !unreadable && amount > 0 && isISODay(date) && label.trim() !== '';
  const planned = dirty && readable ? editMovement(state, edit) : null;
  const after = planned?.ok ? (planned.next.accounts ?? []) : [];
  const moved = after.filter(a => {
    const before = state.accounts.find(b => b.id === a.id);
    return !!before && toCents(before.totalAmount) !== toCents(a.totalAmount);
  });
  const checkedOn = account.balanceCheckedAt;
  const guard = useCloseGuard({ dirty, onClose });

  const why = unreadable
    ? 'Corrigez le montant pour pouvoir enregistrer.'
    : !(amount > 0)
      ? 'Indiquez un montant pour pouvoir enregistrer.'
      : label.trim() === ''
        ? 'Donnez un libellé pour pouvoir enregistrer.'
        : !isISODay(date)
          ? 'Choisissez une date pour pouvoir enregistrer.'
          : !dirty
            ? 'Rien n’a changé.'
            : null;
  const error = refused ?? (planned && !planned.ok ? planned.error : null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (why || error) return;
    const no = onSave(edit);
    if (no) setRefused(no);
    else onClose();
  };
  const change =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      setRefused(null);
      set(v);
    };

  return (
    <>
      <Modal
        open
        onClose={guard.close}
        label="Corriger un mouvement"
        variant="sheet"
        className="max-w-md p-4 sm:p-6"
        initialFocusRef={lock ? labelRef : amountRef}
        closeOnScrim={!dirty}
      >
        <form onSubmit={submit} noValidate>
          <SheetHeader
            title="Corriger un mouvement"
            subtitle={`${movement.label} · ${account.name}`}
            onClose={guard.close}
          />
          <div className="mt-4 space-y-5">
            {lock ? (
              <Notice>{lock}</Notice>
            ) : (
              <>
                <TextField
                  label="Montant"
                  render={p => (
                    <NumberInput
                      id={p.id}
                      inputRef={amountRef}
                      value={amount}
                      onChange={change(setAmount)}
                      onUnreadableChange={setUnreadable}
                      suffix="€"
                      min={0}
                      describedBy={p.describedBy}
                      invalid={p.invalid}
                      className={`${p.className} text-2xl tabular-nums`}
                    />
                  )}
                />
                <TextField
                  label="Date"
                  type="date"
                  value={date}
                  onChange={e => change(setDate)(e.target.value)}
                  error={!isISODay(date) ? 'Choisissez une date.' : undefined}
                />
              </>
            )}
            <TextField
              label="Libellé"
              render={p => (
                <input
                  id={p.id}
                  ref={labelRef}
                  className={p.className}
                  value={label}
                  onChange={e => change(setLabel)(e.target.value)}
                  autoComplete="off"
                />
              )}
            />
            <div aria-live="polite" className="space-y-3">
              {error && <Notice tone="error">{error}</Notice>}
              {!error && moved.length > 0 && (
                <Notice>
                  <ul className="space-y-1">
                    {moved.map(a => (
                      <li key={a.id}>
                        {a.name} : {formatEUR(state.accounts.find(b => b.id === a.id)?.totalAmount ?? 0)} →{' '}
                        <b className="font-medium">{formatEUR(a.totalAmount)}</b>
                      </li>
                    ))}
                  </ul>
                  {checkedOn && checkedOn >= movement.date && (
                    <p className="mt-1">
                      Ce solde a été vérifié à la banque le {frenchDay(parseISODate(checkedOn))} : vérifiez-le de
                      nouveau après cette correction.
                    </p>
                  )}
                </Notice>
              )}
            </div>
          </div>
          <SheetFooter
            note={
              why && (
                <p id="edit-movement-why" className="mb-2 text-sm text-on-surface-variant text-center">
                  {why}
                </p>
              )
            }
          >
            <Button
              type="submit"
              disabled={!!why || !!error}
              aria-describedby={why ? 'edit-movement-why' : undefined}
              className="w-full"
            >
              Enregistrer
            </Button>
          </SheetFooter>
        </form>
      </Modal>
      {guard.question}
    </>
  );
};
