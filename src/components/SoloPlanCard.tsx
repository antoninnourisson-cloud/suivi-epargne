// Plan « solo » : à quoi ressemble votre épargne, année par année, après la restitution
// du capital de vos parents, avec les étapes (précaution atteinte, livrets pleins).
import { useTodayDate } from '../hooks/useToday';
import React, { useMemo, useState } from 'react';
import { ChevronDown, Sprout, Flag, Info } from 'lucide-react';
import { FiscalConfig, SavingsAccount, StudentLoan } from '../types';
import { buildSoloPlan, type SoloPlanYear } from '../lib/planning';
import { withAssumedRates, type ProjectionHypotheses } from '../lib/performance';
import { ProjectionAssumptionsNote } from './ProjectionAssumptionsNote';
import { SavingsSplit } from '../lib/finance';
import { closedPeaText } from '../lib/projectionEngine';
import { must } from '../lib/must';
import { parseFrenchNumber } from '../lib/numbers';
import { formatEUR } from '../lib/format';
import { loanOutText, loanReserveAhead, type LoanOutflows } from '../lib/loan';
import { parseISODate } from '../lib/dates';
import { accountColor, themedSeriesColor, useIsDark } from '../lib/chartTheme';
import { ChartFrame } from './charts/ChartFrame';
import { ChartLegend } from './charts/ChartParts';
import { DataTable, TextField, type Column } from './ui';

interface Props {
  accounts: SavingsAccount[];
  fiscalConfig: FiscalConfig;
  monthPlan?: number;
  restitutionISO: string;
  split?: SavingsSplit;
  emergencyTarget?: number;
  /** Gardé sur le compte courant pour les dépenses du mois : hors épargne de précaution (EmergencyFund.cashBuffer). */
  cashBuffer?: number;
  /** Rendement supposé des placements sans taux saisi (useDerivedData) ; calculé ici s'il manque. */
  hypotheses?: ProjectionHypotheses;
  /** Vos mensualités de prêt à venir (lib/loan, loanOutflows). */
  loanOut?: LoanOutflows;
  /** Ce qu'il reste à placer ce mois-ci, sa paie déclarée (useDerivedData, depositLeftThisMonth). */
  depositLeft?: number;
  /** Prêt étudiant et somme qui lui est réservée aujourd'hui : hors épargne de précaution. */
  loan?: StudentLoan;
  loanReserve?: number;
}

export const SoloPlanCard: React.FC<Props> = ({
  accounts,
  fiscalConfig,
  monthPlan,
  restitutionISO,
  split,
  emergencyTarget,
  cashBuffer,
  hypotheses,
  loanOut,
  depositLeft,
  loan,
  loanReserve = 0,
}) => {
  // Tant que le champ n'a pas été touché, il suit votre plan du mois.
  const [typed, setTyped] = useState<string | null>(null);
  const raw = typed ?? String(Math.round(monthPlan && monthPlan > 0 ? monthPlan : 500));
  const parsed = parseFrenchNumber(raw);
  const monthly = Math.max(0, parsed ?? 0);
  const error =
    raw.trim() !== '' && parsed === null
      ? 'Montant non reconnu (exemple : 500 ou 450,50) : le plan est calculé avec 0 €.'
      : parsed !== null && parsed < 0
        ? 'Un versement ne peut pas être négatif : le plan est calculé avec 0 €.'
        : undefined;
  // Même hypothèse de rendement qu'au Rendement et dans « Et si… » pour un placement sans taux saisi.
  const projection = useMemo(() => hypotheses ?? withAssumedRates(accounts), [hypotheses, accounts]);
  const today = useTodayDate();
  const plan = useMemo(
    () =>
      buildSoloPlan(accounts, fiscalConfig, monthly, restitutionISO, {
        years: 4,
        split,
        emergencyTarget,
        cashBuffer,
        assumedRates: projection.rates,
        loanOut,
        depositLeft,
        reservedAt: loanReserveAhead(loan, today, loanReserve),
      }),
    [
      accounts,
      fiscalConfig,
      monthly,
      restitutionISO,
      split,
      emergencyTarget,
      cashBuffer,
      projection.rates,
      loanOut,
      depositLeft,
      loan,
      loanReserve,
      today,
    ],
  );
  const dark = useIsDark();
  const first = must(plan.years[0], 'première année du plan');
  const last = must(plan.years.at(-1), 'dernière année du plan');
  // Comptes qui portent quelque chose au moins une année, dans l'ordre de vos comptes : une couleur chacun.
  const names = new Map(plan.years.flatMap(y => y.byAccount.map(b => [b.accountId, b.name] as const)));
  const ids = [
    ...accounts.map(a => a.id).filter(id => names.has(id)),
    ...[...names.keys()].filter(id => !accounts.some(a => a.id === id)),
  ];
  const colorOf = (id: string) => themedSeriesColor(accountColor(ids, id), dark);
  const amountOf = (y: SoloPlanYear, id: string) => y.byAccount.find(b => b.accountId === id)?.amount ?? 0;
  const highest = Math.max(1, ...plan.years.map(y => y.total));

  return (
    <details className="group rounded-2xl border border-outline-variant bg-surface-container-lowest dark:bg-surface-container-low text-on-surface">
      <summary className="list-none cursor-pointer min-h-12 p-5 sm:p-6 flex items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <h3 className="text-base font-medium flex items-center gap-2">
            <Sprout className="w-5 h-5 shrink-0 text-primary" aria-hidden="true" /> Votre plan solo {first.year}-
            {last.year}
          </h3>
          <span className="block mt-1 text-sm text-on-surface-variant">
            Environ {formatEUR(first.total, 0)} à vous fin {first.year}, {formatEUR(last.total, 0)} fin {last.year}.
          </span>
        </span>
        <ChevronDown
          className="w-5 h-5 shrink-0 text-on-surface-variant transition-transform group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div className="px-5 pb-5 sm:px-6 sm:pb-6 space-y-5">
        <p className="text-sm text-on-surface-variant">
          Après la restitution, vous repartez d'environ {formatEUR(plan.startTotal, 0)} : votre part seulement, avec les
          intérêts et les versements d'ici là. Les livrets retrouvent de la place sous leurs plafonds.
        </p>
        <TextField
          label="Épargne par mois"
          suffix="€"
          inputMode="decimal"
          value={raw}
          onChange={e => setTyped(e.target.value)}
          error={error}
          className="max-w-xs"
        />

        <ChartFrame
          chartClassName=""
          summary="Votre épargne au 31 décembre de chaque année, compte par compte."
          legend={
            <ChartLegend
              label="Comptes"
              items={ids.map(id => ({ key: id, label: names.get(id) ?? '', color: colorOf(id) }))}
            />
          }
          table={
            <DataTable
              caption="Épargne au 31 décembre de chaque année"
              rows={plan.years}
              rowKey={y => String(y.year)}
              columns={[
                { key: 'year', header: 'Fin', cell: y => y.year },
                { key: 'total', header: 'Total', numeric: true, cell: y => formatEUR(y.total, 0) },
                ...ids.map((id): Column<SoloPlanYear> => ({
                  key: id,
                  header: names.get(id),
                  numeric: true,
                  cell: y => formatEUR(amountOf(y, id), 0),
                })),
              ]}
            />
          }
        >
          <ul className="space-y-3">
            {plan.years.map(y => (
              <li key={y.year}>
                <div className="flex justify-between gap-3 text-sm tabular-nums">
                  <span className="text-on-surface-variant">{y.year}</span>
                  <span className="font-medium">{formatEUR(y.total, 0)}</span>
                </div>
                <div
                  className="mt-1 h-5 flex gap-0.5 rounded-sm overflow-hidden"
                  style={{ width: `${(y.total / highest) * 100}%` }}
                >
                  {ids
                    .filter(id => amountOf(y, id) > 0)
                    .map(id => (
                      <div
                        key={id}
                        className="h-full"
                        style={{ backgroundColor: colorOf(id), flexGrow: amountOf(y, id) }}
                      />
                    ))}
                </div>
              </li>
            ))}
          </ul>
        </ChartFrame>

        {plan.milestones.length > 0 && (
          <ul className="space-y-1.5">
            {plan.milestones.map(m => (
              <li key={`${m.date}-${m.label}`} className="text-sm text-on-surface flex items-start gap-2">
                <Flag className="w-4 h-4 shrink-0 mt-0.5 text-tertiary" aria-hidden="true" />
                <span>
                  <span className="font-medium">
                    {parseISODate(m.date).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}
                  </span>{' '}
                  : {m.label}
                </span>
              </li>
            ))}
          </ul>
        )}
        {plan.closedPeas.length > 0 && (
          <p className="text-sm rounded-xl p-3 bg-tertiary-container text-on-tertiary-container">
            {closedPeaText(plan.closedPeas)}
          </p>
        )}
        {plan.unplaced >= 1 && (
          <p className="text-sm rounded-xl p-3 bg-tertiary-container text-on-tertiary-container">
            {formatEUR(plan.unplaced, 0)} versés ne trouvent pas de place (livrets pleins, ni assurance vie ni PEA) :
            ils restent sur le compte courant, sans intérêts, et sont comptés dans les totaux.
          </p>
        )}
        <ProjectionAssumptionsNote assumptions={projection.assumptions} />
        <p className="text-xs text-on-surface-variant flex items-start gap-1.5">
          <Info className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden="true" />
          <span>
            Taux d'aujourd'hui supposés constants, intérêts nets d'impôt et de prélèvements sociaux en cas de retrait.
            Votre répartition personnalisée est utilisée si vous en avez une, sinon le plan « meilleur taux d'abord ».
            {loanOut && <> Dans ces chiffres, {loanOutText(loanOut)}.</>}
          </span>
        </p>
      </div>
    </details>
  );
};
