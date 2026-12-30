// Fiche du prêt étudiant (feuille du bas) : ce que dit la banque, puis qui paie. Ce que ces chiffres
// donnent s'affiche avant d'enregistrer. Un champ illisible ou vide bloque avec sa raison.
import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { StudentLoan } from '../../types';
import { loanStatus, MAX_PAYMENTS, relayText, reserveText } from '../../lib/loan';
import { formatEUR, longDay } from '../../lib/format';
import { isISODay } from '../../lib/statementDates';
import { Modal } from '../Modal';
import { NumberInput } from '../NumberInput';
import { Button, IconButton, SheetFooter, TextField } from '../ui';

interface LoanSheetProps {
  /** Prêt à modifier, dit à partir d'aujourd'hui (`loanFromToday`) ; absent : nouveau prêt. */
  loan?: StudentLoan;
  suggestedReserve?: number;
  /** Votre épargne qu'on peut réserver (lib/loan, reservableOf). */
  owned: number;
  today: string;
  onSave: (loan: StudentLoan) => void;
  onRemove?: () => void;
  onClose: () => void;
}

type NumberField = 'monthly' | 'count' | 'parents' | 'reserve';
type Errors = Partial<Record<NumberField | 'nextOn', string>>;

export const LoanSheet: React.FC<LoanSheetProps> = ({ loan, suggestedReserve, owned, today, onSave, onRemove, onClose }) => {
  const [values, setValues] = useState<Record<NumberField, number>>({
    monthly: loan?.monthly ?? Number.NaN,
    count: loan?.count ?? Number.NaN,
    parents: loan?.parents ?? (loan ? 0 : Number.NaN),
    reserve: loan ? loan.reserve ?? 0 : suggestedReserve ?? Number.NaN,
  });
  const [unreadable, setUnreadable] = useState<Partial<Record<NumberField, boolean>>>({});
  const [nextOn, setNextOn] = useState(loan?.nextOn ?? '');
  const [submitted, setSubmitted] = useState(false);

  const { monthly, count } = values;
  // Champs facultatifs : laissés vides, ils valent « aucun ».
  const parents = Number.isNaN(values.parents) ? 0 : values.parents;
  const reserve = Number.isNaN(values.reserve) ? 0 : values.reserve;
  const errors: Errors = {};
  if (unreadable.monthly) errors.monthly = 'Corrigez ce montant pour enregistrer.';
  else if (!(monthly >= 0.01)) errors.monthly = 'Indiquez la mensualité prélevée.';
  if (!isISODay(nextOn)) errors.nextOn = 'Indiquez le jour du prochain prélèvement.';
  else if (nextOn < today) errors.nextOn = 'Ce jour est passé : indiquez le prélèvement suivant.';
  const whole = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
  if (unreadable.count || !whole(count, 1, MAX_PAYMENTS)) errors.count = `Un nombre entier, de 1 à ${MAX_PAYMENTS}.`;
  if (unreadable.parents || !whole(parents, 0, MAX_PAYMENTS)) errors.parents = 'Un nombre entier, ou rien.';
  else if (!errors.count && parents > count) errors.parents = `Il ne reste que ${count} mensualité${count > 1 ? 's' : ''}.`;
  if (unreadable.reserve) errors.reserve = 'Corrigez ce montant pour enregistrer.';
  else if (reserve < 0) errors.reserve = 'La somme ne peut pas être négative.';
  else if (reserve > owned + 0.005) errors.reserve = `C'est plus que votre épargne (${formatEUR(owned)}).`;

  const ready = Object.keys(errors).length === 0;
  const draft = (): StudentLoan => {
    const { parents: _parents, reserve: _reserve, day, ...kept } = loan ?? { monthly, nextOn, count };
    return {
      ...kept, monthly, nextOn, count,
      ...(day !== undefined && nextOn === loan?.nextOn ? { day } : {}),
      ...(parents > 0 ? { parents } : {}), ...(reserve > 0 ? { reserve } : {}),
    };
  };
  const preview = ready ? loanStatus(draft(), today) : undefined;
  const shown = (key: keyof Errors) => (submitted ? errors[key] : undefined);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (ready) onSave(draft());
  };
  const number = (key: NumberField, label: string, supporting?: string, placeholder?: string) => (
    <TextField label={label} supporting={supporting} error={unreadable[key] ? errors[key] : shown(key)} render={p => (
      <NumberInput id={p.id} describedBy={p.describedBy} invalid={p.invalid} value={values[key]} placeholder={placeholder}
        onChange={n => setValues(v => ({ ...v, [key]: n }))} onUnreadableChange={bad => setUnreadable(u => ({ ...u, [key]: bad }))} className={p.className} />
    )} />
  );

  const title = loan ? 'Modifier le prêt' : 'Votre prêt étudiant';
  return (
    <Modal open onClose={onClose} label={title} variant="sheet" closeOnScrim={false} className="sm:max-w-lg p-4 sm:p-6">
      <div className="flex items-start justify-between gap-2 mb-4">
        <h2 className="text-xl font-normal text-on-surface">{title}</h2>
        <IconButton icon={X} label="Fermer" onClick={onClose} className="-mr-3 -mt-2" />
      </div>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {number('monthly', 'Mensualité (€)', 'Le montant prélevé, assurance comprise.')}
        <TextField label="Prochain prélèvement" type="date" min={today} value={nextOn} onChange={e => setNextOn(e.target.value)} error={shown('nextOn')} />
        {number('count', 'Mensualités restantes', 'Celle du prochain prélèvement comprise.')}
        {number('parents', 'Dont payées par vos parents', 'Les premières. Vide s\'ils n\'en paient aucune.')}
        {number('reserve', 'Réservé au prêt (€)', 'Une part de votre épargne, gardée pour vos mensualités. Elle reste sur vos comptes.')}
        {preview && (
          <div className="rounded-xl bg-surface-container p-4 text-sm text-on-surface space-y-1.5" aria-live="polite">
            <p className="font-medium">{formatEUR(preview.toPay)} à prélever, jusqu'au {longDay(preview.endsOn)}.</p>
            {[relayText(preview), reserveText(preview)].map(text => text && <p key={text} className="text-on-surface-variant">{text}</p>)}
          </div>
        )}
        <SheetFooter>
          {onRemove && <Button variant="text" onClick={onRemove} className="mr-auto max-sm:h-12">Retirer</Button>}
          <Button variant="text" onClick={onClose} className="max-sm:h-12">Annuler</Button>
          <Button type="submit" className="max-sm:h-12">{loan ? 'Enregistrer' : 'Ajouter le prêt'}</Button>
        </SheetFooter>
      </form>
    </Modal>
  );
};
