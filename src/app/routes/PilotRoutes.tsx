// Pilotage : ce mois, abonnements, envies, fiches de paie.
import { useMemo } from 'react';
import { payChecklistOf } from '../../lib/payRecords';
import type { PayRitualProps } from '../../components/pilot/PayReceivedSheet';
import { withSavedPayslip } from '../../components/payslips/usePayslipImport';
import {
  AssistantPilot,
  Lazy,
  LowPointCard,
  LoanCard,
  Subscriptions,
  Wishes,
  Payslips,
  SalaryPowerCard,
} from '../screens';
import { keptParentalTotal } from '../../lib/parentalMode';
import { reservableOf } from '../../lib/loan';
import type { Wish } from '../../types';
import type { RouteProps } from './context';

export const MonthRoute = ({ ctx }: RouteProps) => {
  const { data, derived, actions, setView, openSettings, confirmBalance } = ctx;
  const { doc } = data;
  const c = doc.config;
  // Paie du mois d'épargne en cours, sous sa forme de liste à cocher (lib/payRecords).
  const payCalendar = useMemo(() => ({ payslips: doc.payslips, pays: doc.pays }), [doc.payslips, doc.pays]);
  const payChecklist = payChecklistOf(doc);
  // Le rituel « J'ai reçu ma paie » (carte « Ma paie » du Pilotage) : une fiche de paie relue
  // sur place rejoint la liste des fiches, comme depuis l'écran Fiches de paie.
  const payRitual: PayRitualProps = {
    doc,
    geminiApiKey: data.geminiApiKey,
    pickerApiKey: c.pickerApiKey ?? '',
    onRecordPay: actions.recordPay,
    onDeletePay: actions.deletePay,
    onValidateReview: actions.validatePayReview,
    onSavePayslip: (record, replaced) => {
      data.setPayslips(prev => withSavedPayslip(prev, record, replaced));
      if (doc.activePayslipId && replaced.has(doc.activePayslipId)) actions.clearActivePayslip();
    },
    onOpenKeys: () => openSettings('keys'),
  };
  return (
    <AssistantPilot
      lowPoint={
        <Lazy>
          <LowPointCard
            doc={derived.fullData}
            onFloor={floor => data.patchConfig({ lowPointFloor: floor > 0 ? floor : undefined })}
            onUpdateBalance={() => setView('update')}
            onConfirmBalance={confirmBalance}
          />
        </Lazy>
      }
      loan={{
        hasLoan: !!doc.loan,
        loanCharge: derived.loanCharge,
        loanSlot: (
          <Lazy>
            <LoanCard
              loan={doc.loan}
              suggestedReserve={keptParentalTotal(doc.parentalRestitution)}
              owned={reservableOf(doc.accounts)}
              onUpdate={data.setLoan}
              current={() => data.currentData().loan}
              data={derived.fullData}
              geminiApiKey={data.geminiApiKey}
              onOpenKeys={() => openSettings('keys')}
            />
          </Lazy>
        ),
      }}
      accounts={doc.accounts}
      expenses={doc.expenses}
      onUpdateExpenses={data.setExpenses}
      config={c}
      onPatchConfig={data.patchConfig}
      fiscalConfig={doc.fiscalConfig}
      workBenefits={doc.workBenefits}
      activePayslip={derived.activePayslip}
      onClearActivePayslip={actions.clearActivePayslip}
      subscriptions={doc.subscriptions}
      onOpenSubscriptions={() => setView('subscriptions')}
      onOpenNotifications={() => openSettings('notifications')}
      payList={{
        payChecklist,
        onPayLineCheck: actions.checkPayLine,
        onPayLineUncheck: actions.uncheckPayLine,
        onPayPlanReset: actions.resetPayPlan,
        payCalendar,
        payRitual,
      }}
    />
  );
};

export const SubscriptionsRoute = ({ ctx }: RouteProps) => {
  const { data, derived, openSettings, sharedBill, sharedBillTaken } = ctx;
  const { doc } = data;
  return (
    <Subscriptions
      subscriptions={doc.subscriptions}
      onUpdate={data.setSubscriptions}
      monthlyPay={derived.monthlyPay}
      bankFees={doc.bankFees}
      onUpdateBankFees={data.setBankFees}
      geminiApiKey={data.geminiApiKey}
      onOpenKeys={() => openSettings('keys')}
      sharedBill={sharedBill}
      onSharedBillTaken={sharedBillTaken}
    />
  );
};

/** Liste d'envies vide, toujours la même (pas de nouveau tableau à chaque rendu). */
const NO_WISHES: Wish[] = [];

export const WishesRoute = ({ ctx }: RouteProps) => {
  const { data, derived, onBuyWish } = ctx;
  const { doc } = data;
  const c = doc.config;
  return (
    <Wishes
      wishes={doc.wishes ?? NO_WISHES}
      categories={c.wishCategories}
      onUpdateWishes={data.setWishes}
      onUpdateCategories={wishCategories => data.patchConfig({ wishCategories })}
      emergency={derived.emergency}
      monthlyPay={derived.monthlyPay}
      onBuy={prefill => onBuyWish?.(prefill)}
    />
  );
};

export const PayslipsRoute = ({ ctx }: RouteProps) => {
  const { data, actions, openSettings, sharedPayslip, sharedPayslipTaken } = ctx;
  const { doc } = data;
  const c = doc.config;
  return (
    <Payslips
      payslips={doc.payslips}
      onUpdatePayslips={data.setPayslips}
      geminiApiKey={data.geminiApiKey}
      pickerApiKey={c.pickerApiKey ?? ''}
      onApplyToPilotage={actions.applyPayslip}
      activePayslipId={doc.activePayslipId}
      onClearActivePayslip={actions.clearActivePayslip}
      onOpenKeys={() => openSettings('keys')}
      sharedFile={sharedPayslip}
      onSharedFileTaken={sharedPayslipTaken}
      onPayslipSaved={actions.attachPayslip}
      raiseSlot={
        <Lazy>
          <SalaryPowerCard
            payslips={doc.payslips}
            income={{ grossAnnual: c.grossAnnual, extraMonthlyIncome: c.extraMonthlyIncome ?? 0, taxRateManual: 0 }}
            fiscalConfig={doc.fiscalConfig}
            workBenefits={doc.workBenefits}
          />
        </Lazy>
      }
    />
  );
};
