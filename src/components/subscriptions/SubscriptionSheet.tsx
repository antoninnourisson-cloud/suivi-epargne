// Feuille « Modifier Netflix » : ouverte par le crayon, sous les yeux, le focus sur son titre (AUDIT-UX-22, A11Y-02).
import React, { useState } from 'react';
import type { Subscription } from '../../types';
import { formatISODay } from '../../lib/dates';
import { Modal } from '../Modal';
import { useChanged, useCloseGuard } from '../useCloseGuard';
import { Button, SheetFooter, SheetHeader } from '../ui';
import { SubscriptionFields } from './SubscriptionFields';
import { formOf, readForm, withEntry, type SubscriptionError } from './subscriptionForm';

interface SubscriptionSheetProps {
  subscription: Subscription;
  today: Date;
  knownAccounts: string[];
  onSave: (next: Subscription) => void;
  onClose: () => void;
}

export const SubscriptionSheet: React.FC<SubscriptionSheetProps> = ({
  subscription,
  today,
  knownAccounts,
  onSave,
  onClose,
}) => {
  const [form, setForm] = useState(() => formOf(subscription));
  const [error, setError] = useState<SubscriptionError | null>(null);
  const guard = useCloseGuard({ dirty: useChanged([form]), onClose });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const todayISO = formatISODay(today);
    const read = readForm(form, todayISO);
    if ('error' in read) setError(read.error);
    else onSave(withEntry(subscription, read.entry, todayISO));
  };
  const title = `Modifier ${subscription.name}`;
  return (
    <>
      <Modal
        open
        onClose={guard.close}
        label={title}
        variant="sheet"
        closeOnScrim={false}
        className="sm:max-w-lg p-4 sm:p-6"
      >
        <SheetHeader title={title} onClose={guard.close} />
        <form onSubmit={submit} className="space-y-4" noValidate>
          <SubscriptionFields
            form={form}
            onChange={patch => {
              setForm(f => ({ ...f, ...patch }));
              setError(null);
            }}
            error={error}
            today={today}
            knownAccounts={knownAccounts}
          />
          <SheetFooter>
            <Button variant="text" onClick={guard.close}>
              Annuler
            </Button>
            <Button type="submit">Enregistrer</Button>
          </SheetFooter>
        </form>
      </Modal>
      {guard.question}
    </>
  );
};
