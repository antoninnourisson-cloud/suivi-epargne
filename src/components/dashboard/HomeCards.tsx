// Cartes simples de l'Accueil : premier lancement, épargne de précaution, prochaines
// échéances, prélèvements des 7 prochains jours. Rendu seul : les calculs viennent de lib.
import React, { useId, useState } from 'react';
import { CheckCircle2, ChevronDown, Sprout } from 'lucide-react';
import { Button, Card, MoneyText, SegmentedButton, Section } from '../ui';
import { approxEUR, formatEUR, frenchDay, progressPct, weekdayShort } from '../../lib/format';

import { survivalLabel, type EmergencyFund } from '../../lib/planning';
import type { AgendaEvent } from '../../lib/agenda';
import { debitsTotal, type UpcomingDebit } from '../../lib/home';
import type { View } from '../../navigation';

const fmtEUR = (v: number) => formatEUR(v, 0);
const progressTrack = 'h-2 rounded-full bg-surface-container-highest overflow-hidden';

const STEPS = [
  'Ajoutez vos comptes (Livret A, LEP, assurance vie…) avec leur solde.',
  'Indiquez votre salaire et vos charges dans le Pilotage.',
  'Choisissez votre jour de paie : Pécule vous dira quoi placer, et où.',
];

/** Premier lancement (aucun compte) : trois étapes. */
export const WelcomeCard: React.FC<{ onAddAccount?: () => void; onNavigate?: (view: View) => void }> = ({
  onAddAccount,
  onNavigate,
}) => (
  <section
    aria-labelledby="welcome-title"
    className="max-w-xl mx-auto mt-6 rounded-3xl bg-surface-container-low border border-outline-variant p-8 text-center text-on-surface"
  >
    <span className="mx-auto mb-4 w-14 h-14 rounded-2xl bg-primary-container text-on-primary-container flex items-center justify-center">
      <Sprout className="w-7 h-7" aria-hidden="true" />
    </span>
    <h2 id="welcome-title" className="text-screen font-normal text-on-surface">
      Bienvenue dans Pécule
    </h2>
    <p className="text-on-surface-variant mt-2">Trois étapes pour faire pousser votre épargne :</p>
    <ol className="text-left mt-6 space-y-3 text-sm text-on-surface">
      {STEPS.map((step, i) => (
        <li key={i} className="flex gap-3">
          <span
            className="w-6 h-6 rounded-full bg-primary text-on-primary text-xs font-medium tabular-nums flex items-center justify-center shrink-0"
            aria-hidden="true"
          >
            {i + 1}
          </span>
          <span className="pt-0.5">{step}</span>
        </li>
      ))}
    </ol>
    <div className="mt-8 flex flex-col sm:flex-row gap-2 justify-center">
      {onAddAccount && <Button onClick={onAddAccount}>Ajouter mon premier compte</Button>}
      {onNavigate && (
        <Button variant="tonal" onClick={() => onNavigate('pilot')}>
          Ouvrir le Pilotage
        </Button>
      )}
    </div>
  </section>
);

export const EmergencyCard: React.FC<{ emergency: EmergencyFund; onSetMonths?: (m: number) => void }> = ({
  emergency,
  onSetMonths,
}) => (
  <Card
    title="Épargne de précaution"
    action={
      <p className="text-base font-medium text-on-surface tabular-nums whitespace-nowrap">
        {fmtEUR(emergency.current)}{' '}
        <span className="text-on-surface-variant font-normal">/ {fmtEUR(emergency.target)}</span>
      </p>
    }
  >
    <div
      className={progressTrack}
      role="progressbar"
      aria-label="Épargne de précaution"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={progressPct(emergency.pct / 100)}
    >
      <div
        className={`h-full rounded-full ${emergency.reached ? 'bg-gain' : 'bg-primary'}`}
        style={{ width: `${emergency.pct}%` }}
      />
    </div>
    <p className="text-sm text-on-surface-variant mt-2">
      {emergency.reached ? 'Atteinte. ' : `Il manque ${approxEUR(emergency.missing)}. `}
      {emergency.months} mois de dépenses ({fmtEUR(emergency.monthlySpending)} par mois), sur vos livrets et comptes
      courants, votre part seulement.
      {emergency.cashBuffer
        ? ` Les ${fmtEUR(emergency.cashBuffer)} gardés sur le compte courant pour les dépenses du mois n'en font pas partie.`
        : ''}
      {emergency.reserved ? ` Les ${fmtEUR(emergency.reserved)} réservés à votre prêt étudiant non plus.` : ''}
    </p>
    {/* Durée de survie (ex-Pilotage, même chiffre) : son épargne (placements compris) et sa base
        (charges fixes seules), dites en toutes lettres : ce n'est pas la base de la jauge. */}
    {emergency.survival && (
      <p className="text-sm text-on-surface mt-2">
        Sans revenu, en ne payant que vos charges fixes ({fmtEUR(emergency.survival.fixedCharges)} par mois), votre
        épargne disponible, placements compris ({fmtEUR(emergency.survival.savings)}), tiendrait{' '}
        <strong className="font-medium">{survivalLabel(emergency.survival.months)}</strong>.
      </p>
    )}
    {onSetMonths && (
      <SegmentedButton
        className="mt-4"
        label="Nombre de mois"
        options={[
          { value: '3', label: '3 mois' },
          { value: '6', label: '6 mois' },
        ]}
        value={String(emergency.months)}
        onChange={v => onSetMonths(Number(v))}
      />
    )}
  </Card>
);

/** Plus rien à faire, et la routine du mois est bouclée : une ligne. */
export const RoutineDone: React.FC<{ label: string }> = ({ label }) => (
  <Card padding="sm" aria-label={label}>
    <p className="flex items-center gap-2 text-sm text-on-surface">
      <CheckCircle2 className="w-5 h-5 shrink-0 text-primary" aria-hidden="true" />
      <span>
        <span className="font-medium">{label}</span>
        <span className="text-on-surface-variant"> · tout est à jour pour cette paie.</span>
      </span>
    </p>
  </Card>
);

/** Ce qui arrive : les prochaines échéances et, repliés en une ligne, les prélèvements de la semaine. */
export const AgendaCard: React.FC<{
  events: AgendaEvent[];
  debits?: UpcomingDebit[];
  onNavigate?: (view: View) => void;
}> = ({ events, debits = [], onNavigate }) => (
  <Section
    title="Bientôt"
    action={
      onNavigate && (
        <Button variant="text" onClick={() => onNavigate('agenda')} className="-my-2">
          Tout voir
        </Button>
      )
    }
  >
    <ul className="divide-y divide-outline-variant -my-2">
      {events.map(e => (
        // Le titre passe à la ligne, jamais coupé ; texte agrandi, la date se range dessous.
        <li
          key={`${e.date}-${e.title}`}
          className="flex flex-wrap items-baseline justify-between gap-x-3 py-2.5 text-sm"
        >
          <span className="grow basis-40 min-w-0 break-words text-on-surface font-medium">{e.title}</span>
          <span className="text-on-surface-variant tabular-nums">{weekdayShort(e.date)}</span>
        </li>
      ))}
    </ul>
    {debits.length > 0 && <UpcomingDebits debits={debits} separated={events.length > 0} />}
  </Section>
);

const UpcomingDebits: React.FC<{ debits: UpcomingDebit[]; separated: boolean }> = ({ debits, separated }) => {
  const [open, setOpen] = useState(false);
  const listId = useId();
  return (
    <div className={separated ? 'mt-2 pt-1 border-t border-outline-variant' : ''}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        aria-controls={listId}
        className="w-full min-h-12 flex items-center justify-between gap-3 text-sm text-left rounded-xl hover:bg-on-surface/8"
      >
        <span className="min-w-0 font-medium text-on-surface">
          {debits.length > 1 ? `${debits.length} prélèvements` : '1 prélèvement'} sous 7 jours
        </span>
        <span className="shrink-0 flex items-center gap-2 font-medium text-on-surface tabular-nums">
          {formatEUR(debitsTotal(debits))}
          <ChevronDown
            className={`w-5 h-5 text-on-surface-variant transition-transform ${open ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </span>
      </button>
      <ul id={listId} hidden={!open} className="divide-y divide-outline-variant">
        {debits.map(({ s, date, inDays }) => (
          <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
            <span className="min-w-0 break-words">
              <span className="font-medium text-on-surface">{s.name}</span>
              {s.debitAccount && <span className="text-on-surface-variant"> · {s.debitAccount}</span>}
            </span>
            <span className="shrink-0 text-right">
              <MoneyText value={s.amount} className="font-medium text-on-surface" />
              <span className="block text-xs text-on-surface-variant">
                {inDays === 0 ? "aujourd'hui" : inDays === 1 ? 'demain' : frenchDay(date, true)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};
