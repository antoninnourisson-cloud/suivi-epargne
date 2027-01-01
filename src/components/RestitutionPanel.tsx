// ================================================
// FILE: src/components/RestitutionPanel.tsx
// Restitution du capital parental : date conseillée (le 1er janvier garde toute l'année
// d'intérêts ; une fois passé, elle est acquise), montants par compte, effet sur le plan de placement, puis enregistrement
// en un clic avec relevé exportable et annulation (confirmée, puis rétablissable).
// ================================================
import React, { useMemo, useState } from 'react';
import { SavingsAccount, ParentalRestitution, AccountType, type FiscalConfig } from '../types';
import {
  computeRestitutionPlan,
  monthsUntilRestitution,
  suggestedRestitutionDate,
  type RestitutionPlan,
} from '../lib/finance';
import type { LoanOutflows } from '../lib/loan';
import { monthsToPlace } from '../lib/projectionEngine';
import { isISODay, parseISODate } from '../lib/dates';
import { approxEUR, columnDecimals, formatEUR, longDay as dayLabel } from '../lib/format';
import { useToday } from '../hooks/useToday';
import { CalendarCheck, Lightbulb, CheckCircle2, FileDown, RotateCcw, Info } from 'lucide-react';
import { Dialog } from './Dialog';
import { KeptParentalMoney } from './KeptParentalMoney';
import { downloadCsv } from '../services/fileDownload';
import { csvAmount } from '../lib/csv';
import { Button, Card, TextField, Notice, WhyDisabled } from './ui';

interface RestitutionPanelProps {
  accounts: SavingsAccount[];
  fiscalConfig: FiscalConfig;
  restitution?: ParentalRestitution;
  monthPlan?: number; // épargne prévue par mois (rappel de paie / capacité)
  /** Vos mensualités de prêt étudiant à venir (lib/loan, loanOutflows) : autant de moins à placer. */
  loanOut?: LoanOutflows;
  hasCustomSplit?: boolean;
  onPlan: (date: string | undefined) => void;
  /** Vrai si la restitution est enregistrée : la confirmation reste ouverte sinon. */
  onRestitute: (date: string) => boolean;
  onUndo: () => void;
  onOpenLoan?: () => void;
}

const fmt = (n: number) => formatEUR(n);

/** Ce que la date choisie change aux intérêts, en une ou deux phrases. */
const adviceOn = (plan: RestitutionPlan, dateISO: string): string => {
  const year = parseISODate(dateISO).getFullYear();
  if (plan.bestDate && plan.totalLost >= 1) {
    return `À cette date, ${fmt(plan.totalLost)} d'intérêts ${year} sont perdus par rapport au ${dayLabel(plan.bestDate)} : les livrets ne rapportent plus rien depuis le dernier 1er ou 16.`;
  }
  const amountOf = (y: number) => plan.interests.find(i => i.year === y)?.amount ?? 0;
  const current = amountOf(year) >= 0.5 ? `environ ${formatEUR(amountOf(year), 0)}` : '';
  if (amountOf(year - 1) > 0) {
    return `Toute l'année ${year - 1} d'intérêts est acquise (créditée au 31 décembre).${current ? ` Ceux de ${year} s'y ajoutent jusqu'au retrait : ${current}.` : ''}`;
  }
  return current
    ? `Les intérêts ${year} comptent jusqu'au retrait : ${current}.`
    : "Leur capital n'a pas encore produit d'intérêts à cette date.";
};

export const RestitutionPanel: React.FC<RestitutionPanelProps> = ({
  accounts,
  fiscalConfig,
  restitution,
  monthPlan,
  loanOut,
  hasCustomSplit,
  onPlan,
  onRestitute,
  onUndo,
  onOpenLoan,
}) => {
  const today = useToday();
  const suggested = suggestedRestitutionDate(parseISODate(today)) ?? today;
  const [date, setDate] = useState(restitution?.plannedDate || suggested);
  const [confirming, setConfirming] = useState(false);
  const [confirmingUndo, setConfirmingUndo] = useState(false);
  // Date du retrait réel : la date prévue si elle est passée (enregistrement après coup),
  // sinon aujourd'hui, recalculée à l'ouverture de la confirmation.
  const defaultWithdrawDate = () => {
    const planned = restitution?.plannedDate;
    return planned && planned <= today ? planned : today;
  };
  const [withdrawDate, setWithdrawDate] = useState(defaultWithdrawDate);

  // Date effacée ou à moitié tapée : le tableau garde la date conseillée, et le bouton dit pourquoi il attend.
  const dateOk = isISODay(date);
  const shownDate = dateOk ? date : suggested;
  const plan = useMemo(
    () => computeRestitutionPlan(accounts, shownDate, fiscalConfig),
    [accounts, shownDate, fiscalConfig],
  );
  const cents = columnDecimals(plan.rows.map(r => r.amount));
  const withdrawError = !isISODay(withdrawDate)
    ? 'Indiquez le jour du retrait.'
    : withdrawDate > today
      ? "Ce jour n'est pas encore arrivé : enregistrez la restitution une fois l'argent rendu."
      : undefined;

  // Place libérée sur les livrets plafonnés : le plan de paie la remplira en priorité.
  const freedRoom = useMemo(
    () =>
      plan.rows
        .filter(r => [AccountType.LEP, AccountType.LIVRET_A, AccountType.LDDS].includes(r.type))
        .map(r => ({
          ...r,
          months:
            monthPlan && monthPlan > 0
              ? monthsToPlace(
                  r.amount,
                  monthPlan,
                  loanOut,
                  monthsUntilRestitution({ plannedDate: shownDate }, parseISODate(today)),
                )
              : null,
        })),
    [plan, monthPlan, loanOut, today, shownDate],
  );

  const done = restitution?.done;
  if (done?.kept) return <KeptParentalMoney done={done} onUndo={onUndo} onOpenLoan={onOpenLoan} />;
  if (done) {
    const total = done.accounts.reduce((s, a) => s + a.amount, 0);
    const restored = done.accounts.filter(a => a.amount > 0);
    // Un seul compte : on le nomme (ex. « … sur le compte « Livret A » »).
    const restoredWhere =
      restored.length > 1
        ? `${restored.length} comptes`
        : restored[0]
          ? `le compte « ${restored[0].name} »`
          : 'le compte';
    // Relevé pour les parents, au format d'Excel en français (voir lib/csv).
    const exportCsv = () =>
      downloadCsv(`restitution-parents-${done.date}.csv`, [
        ['Relevé de restitution du capital de vos parents', done.date],
        [],
        ['Compte', 'Capital rendu (€)'],
        ...done.accounts.map(a => [a.name, csvAmount(a.amount)]),
        ['Total', csvAmount(total)],
        [],
        ['Année', 'Intérêts produits par ce capital et offerts (€)'],
        ...done.interestsOffered.map(i => [i.year, csvAmount(i.amount)]),
      ]);
    return (
      <Card title={`Restitution effectuée le ${dayLabel(done.date)}`} icon={CheckCircle2}>
        <div className="space-y-3">
          <p className="text-sm text-on-surface">{fmt(total)} rendus à vos parents. Votre part n'a pas bougé.</p>
          <ul className="text-sm divide-y divide-outline-variant border-y border-outline-variant">
            {done.accounts.map(a => (
              <li key={a.accountId} className="flex justify-between gap-3 py-2">
                <span className="text-on-surface">{a.name}</span>
                <span className="font-medium tabular-nums whitespace-nowrap text-on-surface">{fmt(a.amount)}</span>
              </li>
            ))}
          </ul>
          {done.interestsOffered.length > 0 && (
            <p className="text-xs text-on-surface-variant">
              Intérêts de leur capital qu'ils vous ont offerts :{' '}
              {done.interestsOffered.map(i => `${i.year} : ${fmt(i.amount)}`).join(' · ')}.
            </p>
          )}
          <div className="pt-1">
            <Button variant="tonal" onClick={exportCsv}>
              <FileDown className="w-4 h-4" aria-hidden="true" /> Exporter le relevé (CSV)
            </Button>
          </div>
          {/* Annulation : à l'écart de l'export, et toujours confirmée (elle remet le capital
              des parents sur les comptes et efface le relevé). */}
          <div className="mt-2 pt-3 border-t border-outline-variant flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-on-surface-variant">Enregistrée par erreur ?</p>
            <Button variant="text" onClick={() => setConfirmingUndo(true)}>
              <RotateCcw className="w-4 h-4" aria-hidden="true" /> Annuler la restitution
            </Button>
          </div>
        </div>
        <Dialog
          state={{
            open: confirmingUndo,
            kind: 'confirm',
            danger: true,
            title: 'Annuler la restitution ?',
            message: `${fmt(total)} de capital de vos parents seront remis sur ${restoredWhere}, et le relevé du ${dayLabel(done.date)} sera effacé. Votre part ne change pas. Vous pourrez rétablir la restitution juste après.`,
            confirmLabel: 'Remettre leur capital',
            cancelLabel: 'Garder la restitution',
            onConfirm: onUndo,
          }}
          onClose={() => setConfirmingUndo(false)}
        />
      </Card>
    );
  }

  if (plan.total <= 0) return null;
  const isPlanned = !!restitution?.plannedDate;
  const plannedHere = isPlanned && restitution?.plannedDate === date;
  const early = !!plan.bestDate && plan.totalLost >= 1;
  // Un seul bouton plein : planifier avant la date, enregistrer à partir du jour prévu.
  const due = isPlanned && restitution!.plannedDate! <= today;
  const interestYears = plan.interests.map(i => i.year);

  return (
    <Card title="Restitution du capital">
      <div className="space-y-5">
        <p className="text-sm text-on-surface-variant -mt-2">
          Votre part ne bouge pas : seul l'argent de vos parents est retiré.
        </p>

        <div className="flex flex-wrap items-end gap-3">
          <TextField
            label="Date de retrait prévue"
            type="date"
            value={date}
            onChange={e => setDate(e.target.value)}
            className="w-full sm:w-56"
            error={dateOk ? undefined : 'Choisissez une date : les rappels partent de ce jour-là.'}
          />
          <WhyDisabled
            reason={!dateOk && 'Choisissez une date pour planifier.'}
            className="order-last basis-full text-sm text-on-surface-variant"
          >
            <Button
              variant={plannedHere || due || confirming ? 'tonal' : 'filled'}
              disabled={!dateOk}
              onClick={() => onPlan(plannedHere ? undefined : date)}
              size="lg"
              className="max-sm:w-full"
            >
              <CalendarCheck className="w-4 h-4" aria-hidden="true" />{' '}
              {plannedHere ? 'Retirer les rappels' : isPlanned ? 'Changer la date' : 'Planifier (rappels)'}
            </Button>
          </WhyDisabled>
          {plan.bestDate && date !== plan.bestDate && (
            <Button variant="text" size="lg" onClick={() => setDate(plan.bestDate!)}>
              Utiliser la date conseillée ({dayLabel(plan.bestDate)})
            </Button>
          )}
        </div>
        {isPlanned && (
          <p className="text-xs text-on-surface-variant -mt-2">
            {due
              ? `Retrait prévu le ${dayLabel(restitution!.plannedDate!)} : enregistrez-le une fois l'argent rendu.`
              : `Rappels prévus : début décembre, puis le ${dayLabel(restitution!.plannedDate!)}.`}
          </p>
        )}

        <Notice tone={early ? 'attention' : 'good'} icon={Lightbulb}>
          {adviceOn(plan, shownDate)}
        </Notice>

        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <caption className="sr-only">Capital à rendre à vos parents, compte par compte</caption>
            <thead>
              <tr className="border-b border-outline-variant text-xs font-medium text-on-surface-variant">
                <th scope="col" className="text-left py-2 pr-3">
                  Compte
                </th>
                <th scope="col" className="text-right py-2 px-3">
                  À rendre
                </th>
                <th scope="col" className="text-right py-2 pl-3">
                  Intérêts {interestYears.length === 1 ? `${interestYears[0]} ` : ''}offerts
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {plan.rows.map(r => (
                <tr key={r.accountId}>
                  <td className="py-2.5 pr-3 font-medium text-on-surface">{r.name}</td>
                  <td className="py-2.5 px-3 text-right font-medium text-parents whitespace-nowrap">
                    {formatEUR(r.amount, cents)}
                  </td>
                  <td className="py-2.5 pl-3 text-right text-on-surface-variant whitespace-nowrap">
                    ≈ {approxEUR(r.interest)}
                  </td>
                </tr>
              ))}
              <tr className="font-medium">
                <td className="py-2.5 pr-3 text-on-surface">Total</td>
                <td className="py-2.5 px-3 text-right text-parents whitespace-nowrap">
                  {formatEUR(plan.total, cents)}
                </td>
                <td className="py-2.5 pl-3 text-right text-on-surface whitespace-nowrap">
                  ≈ {approxEUR(plan.totalInterest)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-xs text-on-surface-variant -mt-2">
          {interestYears.length > 1 && `${plan.interests.map(i => `${i.year} : ${approxEUR(i.amount)}`).join(' · ')}. `}
          Les intérêts produits par leur capital restent à vous, comme convenu : ils sont crédités sur vos livrets au 31
          décembre.
        </p>

        {freedRoom.length > 0 && (
          <div className="p-4 rounded-xl bg-surface-container text-sm text-on-surface space-y-1.5">
            <p className="font-medium">Après la restitution</p>
            {freedRoom.map(r => (
              <p key={r.accountId} className="text-sm text-on-surface-variant">
                {r.name} retrouve {fmt(r.amount)} de place.
                {hasCustomSplit
                  ? " Votre répartition personnalisée s'appliquera : ce livret ne sera rempli que s'il en fait partie."
                  : r.months !== null &&
                    ` Le plan du jour de paie le remplira en priorité : environ ${r.months} mois à ${approxEUR(monthPlan!)} par mois${loanOut ? ', mensualités de prêt déduites' : ''}.`}
              </p>
            ))}
            <p className="text-xs text-on-surface-variant flex items-start gap-1.5 pt-1">
              <Info className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden="true" /> Votre épargne ne change pas : c'était
              leur argent. Leur rendre leur capital n'est pas un don, il n'y a rien à déclarer.
            </p>
          </div>
        )}

        {!confirming ? (
          <Button
            variant={due ? 'filled' : 'tonal'}
            onClick={() => {
              setWithdrawDate(defaultWithdrawDate());
              setConfirming(true);
            }}
            className="w-full"
          >
            J'ai rendu l'argent : enregistrer la restitution
          </Button>
        ) : (
          <div className="p-4 rounded-xl bg-parents-container text-on-parents-container space-y-4">
            <p className="text-sm font-medium">
              La part de vos parents ({fmt(plan.total)}) sera retirée de chaque compte. Votre part ne change pas.
            </p>
            <TextField
              label="Date du retrait réel"
              type="date"
              max={today}
              value={withdrawDate}
              error={withdrawError}
              onChange={e => setWithdrawDate(e.target.value)}
              className="w-full sm:w-56 [&_label]:text-on-parents-container [&_input]:text-on-parents-container [&_input]:border-on-parents-container/60"
            />
            <WhyDisabled reason={withdrawError && 'Corrigez la date pour confirmer.'} className="text-sm">
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  variant="text"
                  onClick={() => setConfirming(false)}
                  className="text-on-parents-container! enabled:hover:bg-on-parents-container/8!"
                >
                  Annuler
                </Button>
                <Button
                  disabled={!!withdrawError}
                  onClick={() => {
                    if (onRestitute(withdrawDate)) setConfirming(false);
                  }}
                >
                  Confirmer la restitution
                </Button>
              </div>
            </WhyDisabled>
          </div>
        )}
      </div>
    </Card>
  );
};
