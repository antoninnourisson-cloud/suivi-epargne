// Analyses : rendement, projection et évolution.
import { Yield, Simulator, Lazy, JobOffersCard, History, YearClosingCard } from '../screens';
import { lepStillEligible } from '../../lib/idleCash';
import type { RouteProps } from './context';

export const YieldRoute = ({ ctx }: RouteProps) => {
  const { data, derived, confirmBalance } = ctx;
  const { doc } = data;
  const c = doc.config;
  return (
    <Yield
      yearClosings={c.yearClosings}
      loanOut={derived.loanOut}
      accounts={doc.accounts}
      closedAccounts={doc.closedAccounts}
      hypotheses={derived.projectionHypotheses}
      fiscalConfig={doc.fiscalConfig}
      monthPlan={derived.monthPlan}
      savingsSplit={c.savingsSplit}
      restitutionInMonths={derived.restitutionInMonths}
      taxableIncome={derived.taxEstimate?.taxableIncome}
      retirementCeiling={c.retirementCeiling}
      monthlySpending={derived.emergency?.monthlySpending}
      lepEligible={lepStillEligible(derived.lepTimeline)}
      onSaveRetirementCeiling={retirementCeiling => data.patchConfig({ retirementCeiling })}
      onConfirmBalance={confirmBalance}
    />
  );
};

export const SimulatorRoute = ({ ctx }: RouteProps) => {
  const { data, derived } = ctx;
  const { doc } = data;
  const c = doc.config;
  return (
    <>
      <Simulator
        onAddAccount={ctx.openNewAccount}
        loan={doc.loan}
        loanOut={derived.loanOut}
        pays={doc.pays}
        fixedSavings={derived.fixedSavings}
        accounts={doc.accounts}
        closedAccounts={doc.closedAccounts}
        hypotheses={derived.projectionHypotheses}
        fiscalConfig={doc.fiscalConfig}
        monthPlan={derived.monthPlan}
        savingsSplit={c.savingsSplit}
        paydayDay={c.paydayDay}
        payslips={doc.payslips}
        trackingStartDate={c.trackingStartDate}
        parentalRestitution={doc.parentalRestitution}
      />
      <div className="mt-6">
        <Lazy>
          <JobOffersCard grossAnnual={c.grossAnnual} workBenefits={doc.workBenefits} fiscalConfig={doc.fiscalConfig} />
        </Lazy>
      </div>
    </>
  );
};

export const EvolutionRoute = ({ ctx }: RouteProps) => {
  const { data, derived, openClosing } = ctx;
  const { doc } = data;
  return (
    <History
      history={doc.history}
      expensesHistory={doc.expensesHistory}
      reviewData={derived.fullData}
      closingSlot={
        doc.accounts.length > 0 ? (
          <Lazy>
            <YearClosingCard data={derived.fullData} onOpen={openClosing} />
          </Lazy>
        ) : undefined
      }
    />
  );
};
