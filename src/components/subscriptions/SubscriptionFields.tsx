// Champs d'un abonnement, dans la carte « Nouvel abonnement » et dans la feuille « Modifier … ».
import React, { useEffect, useId } from 'react';
import type { SubscriptionFrequency } from '../../types';
import { formatISODay } from '../../lib/dates';
import { isMonthlyCharge, nextSubscriptionDate } from '../../lib/finance';
import { slashDay } from '../../lib/format';
import { parseFrenchNumber } from '../../lib/numbers';
import { TextField } from '../ui';
import { FREQUENCY_LABEL, type SubscriptionError, type SubscriptionForm } from './subscriptionForm';

interface SubscriptionFieldsProps {
  form: SubscriptionForm;
  onChange: (patch: Partial<SubscriptionForm>) => void;
  /** Écrite sous son champ, qui reçoit le focus : un nouvel objet à chaque essai. */
  error: SubscriptionError | null;
  today: Date;
  /** Comptes déjà saisis, proposés pour éviter « BP » / « Banque Pop » / « bp ». */
  knownAccounts: string[];
  nameId?: string;
}

export const SubscriptionFields: React.FC<SubscriptionFieldsProps> = ({
  form,
  onChange: set,
  error,
  today,
  knownAccounts,
  nameId,
}) => {
  const id = useId();
  const accountsId = `${id}-accounts`;
  const field = (name: keyof SubscriptionForm) => ({
    id: name === 'name' && nameId ? nameId : `${id}-${name}`,
    error: error?.field === name ? error.message : undefined,
  });
  const wrongId = error && field(error.field).id;
  useEffect(() => {
    if (error && wrongId) document.getElementById(wrongId)?.focus();
  }, [error, wrongId]);
  const anchorDate = form.anchorDate ?? formatISODay(today);
  const next = nextSubscriptionDate({ frequency: form.frequency, anchorDate }, today);
  return (
    <>
      <TextField
        {...field('name')}
        label="Nom de l'abonnement"
        value={form.name}
        onChange={e => set({ name: e.target.value })}
        placeholder="Netflix, assurance auto…"
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <TextField
          {...field('amount')}
          label="Montant"
          suffix="€"
          inputMode="decimal"
          value={form.amount}
          onChange={e => set({ amount: e.target.value })}
          placeholder="0,00"
        />
        <TextField
          label="Régularité"
          render={p => (
            <select
              id={p.id}
              className={p.className}
              value={form.frequency}
              onChange={e => set({ frequency: e.target.value as SubscriptionFrequency })}
            >
              {(Object.keys(FREQUENCY_LABEL) as SubscriptionFrequency[]).map(f => (
                <option key={f} value={f}>
                  {FREQUENCY_LABEL[f]}
                </option>
              ))}
            </select>
          )}
        />
        <TextField
          {...field('anchorDate')}
          label={form.payments.trim() ? 'Date du premier prélèvement' : "Date d'un prélèvement"}
          type="date"
          value={anchorDate}
          onChange={e => set({ anchorDate: e.target.value })}
          supporting={
            next && parseFrenchNumber(form.amount) !== null
              ? `Prochain prélèvement : ${slashDay(formatISODay(next))}`
              : undefined
          }
        />
        <TextField
          label="Compte prélevé"
          list={accountsId}
          value={form.debitAccount}
          onChange={e => set({ debitAccount: e.target.value })}
          placeholder="Ex : compte courant BP"
        />
        <datalist id={accountsId}>
          {knownAccounts.map(a => (
            <option key={a} value={a} />
          ))}
        </datalist>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <TextField
          {...field('share')}
          label="Votre part, si c'est partagé (facultatif)"
          suffix="€"
          inputMode="decimal"
          value={form.share}
          onChange={e => set({ share: e.target.value })}
          placeholder="0,00"
          supporting="Le budget compte votre part, le rappel annonce le prélèvement entier."
        />
        <TextField
          {...field('payments')}
          label="Payé en plusieurs fois (facultatif)"
          suffix="fois"
          inputMode="numeric"
          value={form.payments}
          onChange={e => set({ payments: e.target.value })}
          placeholder="4"
          supporting="La charge sort du budget toute seule après la dernière."
        />
      </div>
      {!isMonthlyCharge({ frequency: form.frequency }) && (
        <TextField
          {...field('noticeDays')}
          label="Préavis de résiliation (jours, facultatif)"
          inputMode="numeric"
          value={form.noticeDays}
          onChange={e => set({ noticeDays: e.target.value })}
          placeholder="30"
        />
      )}
    </>
  );
};
