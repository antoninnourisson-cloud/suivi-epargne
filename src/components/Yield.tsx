// ================================================
// FILE: src/components/Yield.tsx
// Écran « Rendement » (Material 3) : intérêts de l'année, taux brut, net (frais, impôt et
// prélèvements sociaux) et après inflation (INSEE), performance des placements (gain et
// rendement annuel mesuré), avantage fiscal du PER, projection, plus-values latentes et net
// si l'on retirait ses gains. Les calculs viennent de lib (finance, projection, performance,
// inflation, retirement, freshness).
// Ici la seule mise en page : le modèle est dans yield/useYieldModel, une carte par fichier.
// ================================================
import React from 'react';
import type { SavingsAccount, FiscalConfig, GlobalAppData } from '../types';
import type { LoanOutflows } from '../lib/loan';
import type { ProjectionHypotheses } from '../lib/performance';
import { SplitProjectionCard } from './SplitProjectionCard';
import { ProjectionAssumptionsNote } from './ProjectionAssumptionsNote';
import { PageHeader } from './ui';
import { useYieldModel } from './yield/useYieldModel';
import { InterestSummary } from './yield/InterestSummary';
import { LastYearInterestCard } from './yield/LastYearInterestCard';
import { IdleCashNotice } from './yield/IdleCashNotice';
import { RateTableCard } from './yield/RateTableCard';
import { PerformanceCard } from './yield/PerformanceCard';
import { PerCard } from './yield/PerCard';
import { LatentGainsCard } from './yield/LatentGainsCard';
import { WithdrawalTaxCard } from './yield/WithdrawalTaxCard';

interface YieldProps {
  accounts: SavingsAccount[];
  fiscalConfig: FiscalConfig;
  monthPlan?: number;
  savingsSplit?: { accountId: string; pct: number }[];
  restitutionInMonths?: number;
  loanOut?: LoanOutflows;
  /** Revenu imposable estimé (salaires après l'abattement de 10 %), pour l'économie d'impôt du PER. */
  taxableIncome?: number;
  /** « Plafond épargne retraite » lu sur l'avis d'impôt. */
  retirementCeiling?: { year: number; amount: number };
  onSaveRetirementCeiling?: (ceiling: { year: number; amount: number } | undefined) => void;
  /** Dépenses du mois (charges fixes + argent plaisir) : coussin gardé sur le compte courant. */
  monthlySpending?: number;
  /** false : le LEP va fermer, il n'est plus proposé pour l'argent qui dort. */
  lepEligible?: boolean;
  /** « Confirmer le solde » : le solde affiché du compte est confirmé aujourd'hui (annulable). */
  onConfirmBalance?: (account: SavingsAccount) => void;
  /** Hypothèses de rendement (useDerivedData) ; calculées ici si absentes. */
  hypotheses?: ProjectionHypotheses;
  /** Clôtures d'année : intérêts notés, ou « rien crédité ». */
  yearClosings?: GlobalAppData['config']['yearClosings'];
  /** Comptes supprimés (lib/closedAccounts) : dans les intérêts de l'année passée, comme « Votre année ». */
  closedAccounts?: SavingsAccount[];
}

export const Yield: React.FC<YieldProps> = ({
  accounts,
  closedAccounts,
  fiscalConfig,
  monthPlan,
  savingsSplit,
  restitutionInMonths,
  loanOut,
  taxableIncome,
  retirementCeiling,
  onSaveRetirementCeiling,
  monthlySpending,
  lepEligible,
  onConfirmBalance,
  hypotheses,
  yearClosings,
}) => {
  const model = useYieldModel({
    accounts,
    closedAccounts,
    fiscalConfig,
    taxableIncome,
    retirementCeiling,
    monthlySpending,
    lepEligible,
    hypotheses,
    yearClosings,
  });
  const { today, currentYear, lastYearRows, performance, per, projection, latentRows, missingDeposits } = model;

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader title="Rendement" subtitle="Ce que vos comptes vous rapportent." />

      {/* Grand écran : ce que l'argent rapporte à gauche, ce qui peut changer à droite. */}
      <div className="grid grid-cols-1 wide:grid-cols-2 gap-6 items-start">
        <div className="min-w-0 space-y-6">
          <InterestSummary
            currentYear={currentYear}
            expected={model.expected}
            accruedTotal={model.accruedTotal}
            closedTotal={model.closedTotal}
            taxedAtCredit={model.taxedAtCredit}
            beforeCharges={model.beforeCharges}
            totalAnnual={model.totalAnnual}
            showParental={model.showParental}
          />

          {lastYearRows.length > 0 && (
            <LastYearInterestCard lastYear={model.lastYear} rows={lastYearRows} total={model.lastYearTotal} />
          )}

          <IdleCashNotice
            staleCurrent={model.staleCurrent}
            hasCash={model.hasCash}
            idle={model.idle}
            onConfirmBalance={onConfirmBalance}
          />

          <RateTableCard rows={model.rows} today={today} currentYear={currentYear} inflation={model.inflation} />

          {performance.length > 0 && <PerformanceCard performance={performance} />}
        </div>

        <div className="min-w-0 space-y-6">
          {per && (
            <PerCard
              per={per}
              currentYear={currentYear}
              retirementCeiling={retirementCeiling}
              onSaveRetirementCeiling={onSaveRetirementCeiling}
            />
          )}

          <ProjectionAssumptionsNote assumptions={projection.assumptions} />
          <SplitProjectionCard
            loanOut={loanOut}
            accounts={accounts}
            assumedRates={projection.rates}
            fiscalConfig={fiscalConfig}
            monthPlan={monthPlan}
            savingsSplit={savingsSplit}
            restitutionInMonths={restitutionInMonths}
          />

          {(latentRows.length > 0 || missingDeposits.length > 0) && (
            <LatentGainsCard latentRows={latentRows} missingDeposits={missingDeposits} fiscalConfig={fiscalConfig} />
          )}

          {model.taxableRows.length > 0 && (
            <WithdrawalTaxCard
              today={today}
              currentYear={currentYear}
              fiscalConfig={fiscalConfig}
              taxableRows={model.taxableRows}
              netRows={model.netRows}
              totals={model.totals}
              progressiveOption={model.progressiveOption}
            />
          )}
        </div>
      </div>
    </div>
  );
};
