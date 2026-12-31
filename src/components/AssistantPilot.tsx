// src/components/AssistantPilot.tsx
// Écran Pilotage › Ce mois : met en page « Ma paie » et les réglages de la paie ; le modèle est
// dans pilot/usePilotModel, chaque carte dans pilot/.
import React from 'react';
import type {
  SavingsAccount,
  Expense,
  FiscalConfig,
  WorkBenefits,
  PayslipRecord,
  Subscription,
  PayChecklist as PayChecklistData,
  PayChecklistLine,
} from '../types';
import { PayChecklist } from './PayChecklist';
import type { PayRitualProps } from './pilot/PayReceivedSheet';
import type { PayCalendarData } from '../lib/payCalendar';
import { SlidersHorizontal } from 'lucide-react';
import { PageHeader } from './ui';
import { usePilotModel } from './pilot/usePilotModel';
import { usePaySettingsOpen } from './pilot/usePaySettingsOpen';
import { IncomeCard } from './pilot/IncomeCard';
import { FixedTransfersCard } from './pilot/FixedTransfersCard';
import { SavingsSettingsCard } from './pilot/SavingsSettingsCard';
import { ProjectSavingsCard } from './pilot/ProjectSavingsCard';
import { LeisureCard } from './pilot/LeisureCard';
import type { PilotConfig, PatchPilotConfig } from './pilot/pilotConfig';

export type { PilotConfig };

/** La liste à cocher de la carte « Ma paie » et ses commandes. */
interface PilotPayList {
  payChecklist?: PayChecklistData;
  /** Cocher, décocher une ligne, recalculer le plan (commandes de la paie, useAccountActions). */
  onPayLineCheck: (
    lines: PayChecklistLine[],
    line: PayChecklistLine,
    amount: number,
    alreadyRecorded: boolean,
  ) => boolean;
  onPayLineUncheck: (line: PayChecklistLine) => void;
  onPayPlanReset: () => void;
  /** Fiches et paies déclarées : la paie en cours suit la même fenêtre que l'Accueil. */
  payCalendar?: Omit<PayCalendarData, 'paydayDay'>;
  /**
   * Le rituel « J'ai reçu ma paie » (carte « Ma paie ») : données complètes et commandes.
   * Une paie déclarée remplace l'estimation dans la carte (répartition pour le montant reçu).
   */
  payRitual?: PayRitualProps;
}

/** Le prêt étudiant sur cet écran. */
interface PilotLoan {
  /** Prêt étudiant (components/loan/LoanCard). */
  loanSlot?: React.ReactNode;
  /** Un prêt est noté : sa carte suit le compte courant. Sinon, le bouton pour l'ajouter vient en dernier. */
  hasLoan?: boolean;
  /** Mensualité du prêt payée avec la paie du mois en cours (lib/loan, loanChargeOf). */
  loanCharge?: number;
}

interface AssistantPilotProps {
  accounts: SavingsAccount[];
  expenses: Expense[];
  onUpdateExpenses: React.Dispatch<React.SetStateAction<Expense[]>>;
  config: PilotConfig;
  /** Modifie un ou plusieurs réglages (les autres restent tels quels). */
  onPatchConfig: PatchPilotConfig;
  fiscalConfig: FiscalConfig;
  workBenefits: WorkBenefits;
  // Quand définie, le détail budgétaire (brut mensuel, net avant impôt, charges, navigo,
  // mutuelle, titres resto, impôt, super net) affiche les montants EXACTS de cette fiche
  // de paie, verbatim, à la place de la formule théorique (computeIncome).
  activePayslip?: PayslipRecord;
  onClearActivePayslip: () => void;
  subscriptions: Subscription[];
  /** « Gérer » : l'onglet Abonnements du Pilotage. */
  onOpenSubscriptions: () => void;
  /** Rappel de paie : Paramètres › Notifications (affiché seulement avec le serveur). */
  onOpenNotifications?: () => void;
  /** « Avant la paie » : le solde le plus bas du compte courant (components/pilot/LowPointCard). */
  lowPoint?: React.ReactNode;
  loan?: PilotLoan;
  payList: PilotPayList;
}

export const AssistantPilot: React.FC<AssistantPilotProps> = ({
  accounts,
  expenses,
  onUpdateExpenses,
  config,
  onPatchConfig,
  fiscalConfig,
  workBenefits,
  activePayslip,
  onClearActivePayslip,
  subscriptions,
  onOpenSubscriptions,
  onOpenNotifications,
  lowPoint,
  loan = {},
  payList,
}) => {
  const { loanSlot, hasLoan, loanCharge } = loan;
  const { payChecklist, onPayLineCheck, onPayLineUncheck, onPayPlanReset, payCalendar, payRitual } = payList;
  const { leisureBudget, projectSavings, paydayDay } = config;
  const setLeisureBudget = (leisureBudget: number) => onPatchConfig({ leisureBudget });
  const setProjectSavings = (projectSavings: number) => onPatchConfig({ projectSavings });
  const {
    autoValues,
    display,
    effectiveSuperNet,
    subscriptionCharges,
    duplicateNames,
    budgetData,
    allocation,
    customSplit,
    strategy,
    bookletStats,
    payLabel,
    declaredPay,
    received,
  } = usePilotModel({
    accounts,
    expenses,
    config,
    fiscalConfig,
    workBenefits,
    activePayslip,
    subscriptions,
    loanCharge,
    payRitual,
  });
  const [incomeOpen, setIncomeOpen] = usePaySettingsOpen();
  const firstPlaced = strategy.find(st => !st.alert && st.fillAmount > 0)?.accountName;

  const monthTab = (
    <div className="space-y-6">
      {/* Ma paie : ce que devient la paie, attendue ou reçue, et ce qu'il reste à faire. */}
      <PayChecklist
        plan={allocation}
        planSteps={strategy}
        payLabel={payLabel}
        pay={declaredPay}
        received={received}
        accounts={accounts}
        checklist={payChecklist}
        onCheck={onPayLineCheck}
        onUncheck={onPayLineUncheck}
        onReset={onPayPlanReset}
        paydayDay={paydayDay}
        payCalendar={payCalendar}
        ritual={payRitual}
      />
      {lowPoint}
      {hasLoan && loanSlot}

      {/* Réglages de la paie : un seul endroit, dans l'ordre de la barre. */}
      <section id="pay-settings" aria-labelledby="pay-settings-title">
        <h3 id="pay-settings-title" className="text-lg font-medium text-on-surface flex items-center gap-2">
          <SlidersHorizontal className="w-5 h-5 text-primary" aria-hidden="true" /> Réglages de la paie
        </h3>
        <p className="text-sm text-on-surface-variant mt-1 mb-4">
          Dans l'ordre de la barre : la répartition se recalcule dès que vous les modifiez.
        </p>
        <div className="rounded-2xl border border-outline-variant bg-surface-container-lowest dark:bg-surface-container-low divide-y divide-outline-variant overflow-hidden">
          <IncomeCard
            open={incomeOpen}
            onOpenChange={setIncomeOpen}
            accounts={accounts}
            config={config}
            onPatchConfig={onPatchConfig}
            fiscalConfig={fiscalConfig}
            workBenefits={workBenefits}
            activePayslip={activePayslip}
            onClearActivePayslip={onClearActivePayslip}
            onOpenNotifications={onOpenNotifications}
            autoValues={autoValues}
            display={display}
            effectiveSuperNet={effectiveSuperNet}
          />

          <FixedTransfersCard
            expenses={expenses}
            onUpdateExpenses={onUpdateExpenses}
            subscriptionCharges={subscriptionCharges}
            duplicateNames={duplicateNames}
            totalFixed={budgetData.totalFixed}
            subscriptionsFixed={budgetData.subscriptionsFixed}
            loanCharge={loanCharge}
            onOpenSubscriptions={onOpenSubscriptions}
          />

          <SavingsSettingsCard
            accounts={accounts}
            config={config}
            onPatchConfig={onPatchConfig}
            fiscalConfig={fiscalConfig}
            allocation={allocation}
            customSplit={customSplit}
            firstPlaced={firstPlaced}
            bookletStats={bookletStats}
          />

          <ProjectSavingsCard projectSavings={projectSavings} onChange={setProjectSavings} />

          <LeisureCard leisureBudget={leisureBudget} onChange={setLeisureBudget} />
        </div>
      </section>
      {!hasLoan && loanSlot}
    </div>
  );

  return (
    <div className="animate-fade-in pb-20">
      <PageHeader title="Pilotage" subtitle="Ce que devient votre paie, et où va votre épargne." />
      {monthTab}
    </div>
  );
};
