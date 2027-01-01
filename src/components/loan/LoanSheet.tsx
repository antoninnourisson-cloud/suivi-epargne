// Fiche du prêt étudiant (feuille du bas) : ce que dit la banque, puis qui paie. Ce que ces chiffres
// donnent s'affiche avant d'enregistrer. Un champ illisible ou vide bloque avec sa raison.
import React, { useState } from 'react';
import { ChevronDown, FileSearch } from 'lucide-react';
import type { StudentLoan } from '../../types';
import { loanStatus, MAX_PAYMENTS, relayText, reserveText } from '../../lib/loan';
import { formatEUR, longDay } from '../../lib/format';
import { readLoanTable, type LoanTable } from '../../lib/loanTable';
import { loanMonthlyCosts, MAX_LOAN_RATE } from '../../lib/loanTerms';
import { isISODay } from '../../lib/dates';
import { readLoanDocument } from '../../services/captureReader';
import { CaptureReader } from '../capture/CaptureReader';
import { Modal } from '../Modal';
import { useChanged, useCloseGuard } from '../useCloseGuard';
import { NumberInput } from '../NumberInput';
import { Button, SheetFooter, TextField, SheetHeader, Notice } from '../ui';

interface LoanSheetProps {
  /** Prêt à modifier, dit à partir d'aujourd'hui (`loanFromToday`) ; absent : nouveau prêt. */
  loan?: StudentLoan;
  suggestedReserve?: number;
  /** Votre épargne qu'on peut réserver (lib/loan, reservableOf). */
  owned: number;
  today: string;
  /** Lecture du tableau d'amortissement par Gemini. */
  geminiApiKey?: string;
  onOpenKeys?: () => void;
  onSave: (loan: StudentLoan) => void;
  onRemove?: () => void;
  onClose: () => void;
}

type NumberField = 'monthly' | 'count' | 'parents' | 'reserve' | 'capital' | 'rate';
type Errors = Partial<Record<NumberField | 'nextOn', string>>;

export const LoanSheet: React.FC<LoanSheetProps> = ({
  loan,
  suggestedReserve,
  owned,
  today,
  geminiApiKey = '',
  onOpenKeys,
  onSave,
  onRemove,
  onClose,
}) => {
  const [values, setValues] = useState<Record<NumberField, number>>({
    monthly: loan?.monthly ?? Number.NaN,
    count: loan?.count ?? Number.NaN,
    parents: loan?.parents ?? (loan ? 0 : Number.NaN),
    reserve: loan ? (loan.reserve ?? 0) : (suggestedReserve ?? Number.NaN),
    capital: loan?.capital ?? Number.NaN,
    rate: loan?.rate ?? Number.NaN,
  });
  const [reading, setReading] = useState(false);
  /** Tableau lu : ce qu'il faut vérifier avant d'enregistrer. */
  const [readNotes, setReadNotes] = useState<string[] | null>(null);
  const [termsOpen, setTermsOpen] = useState(loan?.capital !== undefined);
  const [unreadable, setUnreadable] = useState<Partial<Record<NumberField, boolean>>>({});
  const [nextOn, setNextOn] = useState(loan?.nextOn ?? '');
  const [submitted, setSubmitted] = useState(false);

  const changed = useChanged([values, nextOn]);
  const guard = useCloseGuard({
    dirty: changed || readNotes !== null || Object.values(unreadable).some(Boolean),
    onClose,
  });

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
  else if (!errors.count && parents > count)
    errors.parents = `Il ne reste que ${count} mensualité${count > 1 ? 's' : ''}.`;
  if (unreadable.reserve) errors.reserve = 'Corrigez ce montant pour enregistrer.';
  else if (reserve < 0) errors.reserve = 'La somme ne peut pas être négative.';
  else if (reserve > owned + 0.005) errors.reserve = `C'est plus que votre épargne (${formatEUR(owned)}).`;

  // Capital et taux : facultatifs, mais l'un ne sert à rien sans l'autre, et ils doivent expliquer la mensualité.
  const { capital, rate } = values;
  const [noCapital, noRate] = [Number.isNaN(capital), Number.isNaN(rate)];
  if (unreadable.capital) errors.capital = 'Corrigez ce montant pour enregistrer.';
  else if (!noCapital && !(capital >= 0.01)) errors.capital = 'Le capital restant est un montant positif.';
  else if (noCapital && !noRate) errors.capital = 'Indiquez aussi le capital restant, ou videz le taux.';
  if (unreadable.rate) errors.rate = 'Corrigez ce taux pour enregistrer.';
  else if (!noRate && !(rate >= 0 && rate <= MAX_LOAN_RATE)) errors.rate = `Un taux entre 0 et ${MAX_LOAN_RATE} %.`;
  else if (noRate && !noCapital) errors.rate = 'Indiquez aussi le taux, ou videz le capital.';
  // Relus tels que Pécule les a recalculés, ils ne se refusent pas : un taux arrondi s'écarte un peu plus à chaque mensualité.
  const asShown =
    loan !== undefined &&
    capital === loan.capital &&
    rate === loan.rate &&
    monthly === loan.monthly &&
    count === loan.count;
  const terms =
    !asShown && !noCapital && !noRate && !errors.capital && !errors.rate && !errors.monthly && !errors.count
      ? loanMonthlyCosts({ monthly, count, capital, rate })
      : undefined;
  if (terms && !terms.ok) errors.capital = terms.error;

  const ready = Object.keys(errors).length === 0;
  const draft = (): StudentLoan => {
    const {
      parents: _parents,
      reserve: _reserve,
      capital: _capital,
      rate: _rate,
      day,
      ...kept
    } = loan ?? { monthly, nextOn, count };
    return {
      ...kept,
      monthly,
      nextOn,
      count,
      ...(day !== undefined && nextOn === loan?.nextOn ? { day } : {}),
      ...(parents > 0 ? { parents } : {}),
      ...(reserve > 0 ? { reserve } : {}),
      ...(noCapital || noRate ? {} : { capital, rate }),
    };
  };
  const preview = ready ? loanStatus(draft(), today) : undefined;
  const shown = (key: keyof Errors) => (submitted ? errors[key] : undefined);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (errors.capital || errors.rate) setTermsOpen(true);
    if (ready) onSave(draft());
  };
  const number = (key: NumberField, label: string, supporting?: string, optional = false) => (
    <TextField
      label={label}
      supporting={supporting}
      error={unreadable[key] ? errors[key] : shown(key)}
      render={p => (
        <NumberInput
          id={p.id}
          describedBy={p.describedBy}
          invalid={p.invalid}
          value={values[key]}
          emptyBehavior={optional ? 'none' : 'zero'}
          decimals={key === 'rate' ? 3 : 2}
          onChange={n => setValues(v => ({ ...v, [key]: n }))}
          onUnreadableChange={bad => setUnreadable(u => ({ ...u, [key]: bad }))}
          className={p.className}
        />
      )}
    />
  );

  const onRead = (table: LoanTable): string | null => {
    const read = readLoanTable(table, today);
    if (!read.ok) return read.error;
    const { reading: r } = read;
    setValues(v => ({
      ...v,
      monthly: r.monthly,
      count: r.count,
      ...(r.capital !== undefined && r.rate !== undefined ? { capital: r.capital, rate: r.rate } : {}),
    }));
    setNextOn(r.nextOn);
    setUnreadable({});
    if (r.capital !== undefined) setTermsOpen(true);
    setReadNotes(r.warnings);
    setReading(false);
    return null;
  };
  if (reading) {
    return (
      <CaptureReader
        title="Lire le tableau d'amortissement"
        accept="image/*,application/pdf"
        geminiApiKey={geminiApiKey}
        read={readLoanDocument}
        intro="Pécule lit la mensualité, le prochain prélèvement, le nombre de mensualités, le capital restant et le taux, puis remplit la fiche. Vous relisez avant d'enregistrer."
        privacy="Le document part chez Google Gemini avec votre clé : votre nom, votre adresse et votre numéro de prêt peuvent y figurer. Sur une image, coupez-les avant l'envoi."
        onRead={onRead}
        onClose={() => setReading(false)}
        onOpenKeys={
          onOpenKeys &&
          (() => {
            onClose();
            onOpenKeys();
          })
        }
      />
    );
  }

  const title = loan ? 'Modifier le prêt' : 'Votre prêt étudiant';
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
          <Button variant="tonal" onClick={() => setReading(true)}>
            <FileSearch className="w-4 h-4" aria-hidden="true" /> Lire le tableau d'amortissement
          </Button>
          {readNotes && (
            <Notice role="status" tone="good">
              <p>Fiche remplie d'après le document : vérifiez avant d'enregistrer.</p>
              {readNotes.map(n => (
                <p key={n} className="font-medium">
                  {n}
                </p>
              ))}
            </Notice>
          )}
          {number('monthly', 'Mensualité (€)', 'Le montant prélevé, assurance comprise.')}
          <TextField
            label="Prochain prélèvement"
            type="date"
            min={today}
            value={nextOn}
            onChange={e => setNextOn(e.target.value)}
            error={shown('nextOn')}
          />
          {number('count', 'Mensualités restantes', 'Celle du prochain prélèvement comprise.')}
          {number('parents', 'Dont payées par vos parents', "Les premières. Vide s'ils n'en paient aucune.")}
          {number(
            'reserve',
            'Réservé au prêt (€)',
            'Une part de votre épargne, gardée pour vos mensualités. Elle reste sur vos comptes.',
          )}
          <details open={termsOpen} onToggle={e => setTermsOpen(e.currentTarget.open)} className="group">
            <summary className="list-none cursor-pointer min-h-12 flex items-center justify-between gap-3 text-sm font-medium text-on-surface [&::-webkit-details-marker]:hidden">
              Pour simuler un remboursement d'avance (facultatif)
              <ChevronDown
                className="w-5 h-5 shrink-0 text-on-surface-variant transition-transform group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <div className="space-y-4 pt-2">
              {number(
                'capital',
                'Capital restant dû (€)',
                "Avant le prochain prélèvement, écrit sur le tableau d'amortissement.",
                true,
              )}
              {number(
                'rate',
                'Taux du prêt (%)',
                terms?.ok
                  ? `Assurance et frais : environ ${formatEUR(terms.costs)} par mois.`
                  : 'Le taux annuel, hors assurance.',
                true,
              )}
            </div>
          </details>
          {preview && (
            <div className="rounded-xl bg-surface-container p-4 text-sm text-on-surface space-y-1.5" aria-live="polite">
              <p className="font-medium">
                {formatEUR(preview.toPay)} à prélever, jusqu'au {longDay(preview.endsOn)}.
              </p>
              {[relayText(preview), reserveText(preview)].map(
                text =>
                  text && (
                    <p key={text} className="text-on-surface-variant">
                      {text}
                    </p>
                  ),
              )}
            </div>
          )}
          <SheetFooter>
            {onRemove && (
              <Button variant="text" onClick={onRemove} className="mr-auto">
                Retirer
              </Button>
            )}
            <Button variant="text" onClick={guard.close}>
              Annuler
            </Button>
            <Button type="submit">{loan ? 'Enregistrer' : 'Ajouter le prêt'}</Button>
          </SheetFooter>
        </form>
      </Modal>
      {guard.question}
    </>
  );
};
