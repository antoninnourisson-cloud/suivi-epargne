// Modèle de l'écran Pilotage : assemble les réglages et les comptes, les calculs sont dans
// pilotModel et lib/finance.
import { useMemo } from 'react';
import type { Expense, FiscalConfig, PayslipRecord, SavingsAccount, Subscription, WorkBenefits } from '../../types';
import { useTodayDate } from '../../hooks/useToday';
import {
  computeIncome,
  computePlacementStrategy,
  subscriptionsAsExpenses,
  activeSavingsSplit,
} from '../../lib/finance';
import { openPay } from '../../lib/payRecords';
import { payBalanceBefore, recommendPayDistribution } from '../../lib/payDistribution';
import { savingsMonthOfPay } from '../../lib/payCalendar';
import type { PayRitualProps } from './PayReceivedSheet';
import { bookletStatsOf, duplicateExpenseIds, incomeDisplay, payLabelOf, usualPayBudget } from './pilotModel';
import type { PilotConfig } from './pilotConfig';

export const usePilotModel = ({
  accounts,
  expenses,
  config,
  fiscalConfig,
  workBenefits,
  activePayslip,
  subscriptions,
  loanCharge,
  payRitual,
}: {
  accounts: SavingsAccount[];
  expenses: Expense[];
  config: PilotConfig;
  fiscalConfig: FiscalConfig;
  workBenefits: WorkBenefits;
  activePayslip?: PayslipRecord;
  subscriptions: Subscription[];
  loanCharge?: number;
  payRitual?: PayRitualProps;
}) => {
  const {
    grossAnnual,
    leisureBudget,
    projectSavings,
    taxRateManual,
    extraMonthlyIncome,
    paydayAmount,
    savingsSplit,
    savingsSplitFrom,
  } = config;

  const autoValues = useMemo(
    () => computeIncome({ grossAnnual, extraMonthlyIncome, taxRateManual }, fiscalConfig, workBenefits),
    [grossAnnual, extraMonthlyIncome, fiscalConfig, workBenefits, taxRateManual],
  );

  const display = useMemo(() => incomeDisplay(activePayslip, autoValues), [activePayslip, autoValues]);

  // À AFFICHER : reste honnêtement indéfini ("—") en mode réel si la fiche n'a pas encore
  // été (ré)extraite avec les champs impôt/net payé — jamais de repli silencieux sur la
  // formule théorique qui se ferait passer pour un chiffre exact.
  const effectiveSuperNet = display.isReal ? display.effectiveSuperNet : autoValues.superNet;
  // À CALCULER (capacité d'épargne, etc.) : a besoin d'un nombre pour continuer à
  // fonctionner même si la fiche active est incomplète sur ce point précis.
  const effectiveSuperNetForCalc = effectiveSuperNet ?? autoValues.superNet;

  // Abonnements actifs, en coût mensuel : comptés d'office dans les virements fixes, gérés depuis
  // l'onglet Abonnements (jamais supprimables d'ici, pour ne pas désynchroniser les rappels).
  const subscriptionCharges = useMemo(() => subscriptionsAsExpenses(subscriptions), [subscriptions]);
  const duplicateNames = useMemo(
    () => duplicateExpenseIds(expenses, subscriptionCharges),
    [expenses, subscriptionCharges],
  );

  const today = useTodayDate();
  const budgetData = useMemo(
    () =>
      usualPayBudget({
        pay: effectiveSuperNetForCalc,
        expenses,
        subscriptions,
        subscriptionCharges,
        leisureBudget,
        projectSavings,
        paydayAmount,
        loanCharge,
        today,
      }),
    [
      effectiveSuperNetForCalc,
      expenses,
      subscriptions,
      subscriptionCharges,
      leisureBudget,
      projectSavings,
      paydayAmount,
      loanCharge,
      today,
    ],
  );
  const { allocation } = budgetData;

  const split = activeSavingsSplit({ savingsSplit, savingsSplitFrom });
  const customSplit = split !== undefined;
  const strategy = useMemo(
    () => computePlacementStrategy(allocation.savings, accounts, fiscalConfig, split, today),
    [allocation.savings, accounts, fiscalConfig, split, today],
  );

  const bookletStats = useMemo(
    () => bookletStatsOf(accounts, fiscalConfig, config.trackingStartDate, today),
    [accounts, fiscalConfig, config.trackingStartDate, today],
  );

  const payLabel = payLabelOf(display.isReal, effectiveSuperNet);

  // Paie déclarée du mois d'épargne en cours : la carte « Ma paie » répartit le montant REÇU
  // (prime et reste du compte courant compris), plus l'estimation.
  const declaredPay = payRitual ? openPay(payRitual.doc).pay : undefined;
  const received = useMemo(
    () =>
      declaredPay && payRitual
        ? recommendPayDistribution(payRitual.doc, {
            amount: declaredPay.amount,
            bonus: declaredPay.bonus,
            toSave: declaredPay.toSave,
            kind: declaredPay.kind,
            before: payBalanceBefore(declaredPay),
            receivedOn: declaredPay.receivedOn,
            savingsMonth: savingsMonthOfPay(declaredPay),
          })
        : undefined,
    [declaredPay, payRitual],
  );

  return {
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
  };
};
