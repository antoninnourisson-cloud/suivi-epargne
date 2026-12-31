// Calculs de l'écran Pilotage : salaire affiché, virements fixes, livrets, charges saisies et
// résumés des groupes de réglages. Fonctions pures.
import { AccountType, type Expense, type FiscalConfig, type PayslipRecord, type SavingsAccount } from '../../types';
import {
  accountCeiling,
  computePayTransfers,
  computeRecentSavingsRate,
  grossAnnualForNet,
  payslipSuperNet,
  type computeIncome,
} from '../../lib/finance';
import { allocatePay, type PayAllocation } from '../../lib/payDistribution';
import { validPayday } from '../../lib/payCalendar';
import { formatEUR } from '../../lib/format';
import { sumEuros } from '../../lib/money';
import { must } from '../../lib/must';

export type AutoValues = ReturnType<typeof computeIncome>;

/**
 * Bascule d'affichage : quand une fiche de paie sert de référence, on montre ses
 * montants EXACTS, verbatim, plutôt que de les recalculer. Le "Net avant impôt"
 * théorique (formule) devient le "Net à payer avant impôt" réel de la fiche — déjà net
 * de charges, Navigo et mutuelle sur une vraie fiche, donc directement comparable au
 * "Net cash avant impôt" de la formule. `autoRate` est reconstruit à partir de l'impôt
 * et de l'assiette réellement prélevés, pour rester cohérent avec le libellé existant.
 */
export const incomeDisplay = (activePayslip: PayslipRecord | undefined, autoValues: AutoValues) => {
  if (activePayslip) {
    const e = activePayslip.extracted;
    const effectiveSuperNetReal = payslipSuperNet(e);
    return {
      isReal: true,
      grossMonth: e.grossAmount,
      socialCharges: e.socialCharges,
      navigoGain: e.navigoRefund,
      mutuelleCost: e.mutuelleCost,
      swileCost: e.mealVouchers,
      netBeforeTax: e.netAmount,
      superNetRaw: e.netAmount,
      effectiveMonthlyTax: e.incomeTaxWithheld,
      effectiveSuperNet: effectiveSuperNetReal,
      // Assiette : le NET IMPOSABLE quand la fiche le fournit (c'est le dénominateur du
      // barème, donc comparable au "Taux du barème" théorique) — l'ancien calcul divisait
      // par le net à payer, ce qui décalait le taux affiché de plusieurs points au
      // simple basculement fiche/formule.
      autoRate:
        e.incomeTaxWithheld !== undefined && (e.netTaxable || e.netAmount)
          ? (e.incomeTaxWithheld / must(e.netTaxable || e.netAmount, 'une assiette de l’impôt')) * 100
          : undefined,
    };
  }
  return {
    isReal: false,
    grossMonth: autoValues.grossMonth,
    socialCharges: autoValues.socialCharges,
    navigoGain: autoValues.navigoGain,
    mutuelleCost: autoValues.mutuelleCost,
    swileCost: autoValues.swileCost,
    netBeforeTax: autoValues.netBeforeTax,
    superNetRaw: autoValues.superNetRaw,
    effectiveMonthlyTax: autoValues.effectiveMonthlyTax,
    effectiveSuperNet: autoValues.superNet,
    autoRate: autoValues.autoRate,
  };
};

export type IncomeDisplay = ReturnType<typeof incomeDisplay>;

/** Brut annuel saisi : jamais négatif. */
export const annualFromGross = (val: number): number => Math.max(0, val);
/** Brut annuel tiré d'un brut mensuel saisi. */
export const annualFromGrossMonth = (val: number): number => Math.max(0, val * 12);

/** Brut annuel tiré d'un net avant impôt saisi ; `undefined` : aucun brut ne convient. */
export const annualFromNet = (
  net: number,
  autoValues: Pick<AutoValues, 'navigoGain'>,
  extraMonthlyIncome: number,
  chargesRate: number,
): number | undefined => grossAnnualForNet(net, autoValues.navigoGain + extraMonthlyIncome, chargesRate);

/** Montant affiché dans un champ en euros entiers. */
export const wholeEuros = (amount: number): number => Math.round(amount);

/** Épargne que donne le calcul, jamais sous zéro. */
export const shownTarget = (computedTarget: number): number => Math.max(0, computedTarget);

/** Taux affiché, à une décimale. */
export const shownRate = (rate: number): number => Math.round(rate * 10) / 10;

/**
 * Plan habituel (avant la paie) : la règle de la paie (lib/payDistribution) appliquée à la
 * paie habituelle, sans reste du mois dernier ; montant fixe d'épargne compris. Même règle
 * que la jauge de l'Accueil et la relance de paie (lib/payAdjustment) ; une fois la paie
 * déclarée, la carte « Ma paie » suit le montant reçu.
 */
export const usualPayBudget = ({
  pay,
  expenses,
  subscriptions,
  subscriptionCharges,
  leisureBudget,
  projectSavings,
  paydayAmount,
  loanCharge,
  today,
}: {
  pay: number;
  expenses: Expense[];
  subscriptions: Parameters<typeof computePayTransfers>[0]['subscriptions'];
  subscriptionCharges: Expense[];
  leisureBudget: number;
  projectSavings: number;
  paydayAmount: number | undefined;
  loanCharge: number | undefined;
  today: Parameters<typeof computePayTransfers>[0]['asOf'];
}): { totalFixed: number; subscriptionsFixed: number; allocation: PayAllocation } => {
  const subscriptionsFixed = sumEuros(subscriptionCharges.map(e => e.amount));
  const fixedTransfers = computePayTransfers({
    expenses,
    subscriptions,
    leisureBudget: 0,
    projectSavings: 0,
    loan: loanCharge,
    asOf: today,
  });
  const totalFixed = sumEuros(fixedTransfers.map(t => t.amount));
  const allocation = allocatePay({
    received: pay,
    expectedPay: pay,
    fixed: totalFixed,
    projects: projectSavings,
    startBalance: leisureBudget,
    fixedSavings: paydayAmount,
  });
  return { totalFixed, subscriptionsFixed, allocation };
};

/** Charge saisie à la main qui porte le nom d'un abonnement : sans doute comptée deux fois. */
export const duplicateExpenseIds = (expenses: Expense[], subscriptionCharges: Expense[]): Set<string> => {
  const names = new Set(subscriptionCharges.map(c => c.name.trim().toLowerCase()));
  return new Set(expenses.filter(e => names.has(e.name.trim().toLowerCase())).map(e => e.id));
};

/** Remplissage des livrets réglementés, avec le nombre de mois avant le plafond. */
export const bookletStatsOf = (
  accounts: SavingsAccount[],
  fiscalConfig: FiscalConfig,
  trackingStartDate: string | undefined,
  today: Date,
) => {
  // TOUS les comptes de chaque type réglementé, pas seulement le premier trouvé : un
  // second Livret A compte aussi dans l'espace restant.
  return [AccountType.LEP, AccountType.LIVRET_A, AccountType.LDDS].flatMap(type =>
    accounts
      .filter(a => a.type === type)
      .map(acc => {
        const ceiling = accountCeiling(acc, fiscalConfig);
        const parentPct = Math.min(100, (acc.parentalCapital / ceiling) * 100);
        const ownedPct = Math.min(100 - parentPct, (acc.ownedAmount / ceiling) * 100);
        return {
          id: acc.id,
          name: acc.name,
          type,
          ceiling,
          parentAmount: acc.parentalCapital,
          ownedAmount: acc.ownedAmount,
          // Rythme réel des trois derniers mois sur CE livret : dans combien de mois il sera plein.
          monthsToFull: (() => {
            const remaining = ceiling - acc.totalAmount;
            const rate = computeRecentSavingsRate([acc], 3, today, trackingStartDate);
            return remaining > 0 && rate && rate > 0 ? Math.ceil(remaining / rate) : null;
          })(),
          parentPct,
          ownedPct,
          totalPct: parentPct + ownedPct,
          remainingSpace: Math.max(0, ceiling - acc.totalAmount),
        };
      }),
  );
};

/** Libellé de la paie dans « Comment c'est calculé ». */
export const payLabelOf = (isReal: boolean, superNet: number | undefined): string =>
  isReal
    ? superNet === undefined
      ? 'Paie habituelle (estimation)'
      : 'Paie habituelle (fiche de paie)'
    : 'Paie habituelle';

/** Formatage tolérant à l'absence (extraction partielle) : jamais de "0 €" trompeur. */
export const showEUR = (v: number | undefined): string => (v === undefined ? '—' : formatEUR(v));

/** Résumé du groupe « Paie habituelle ». */
export const incomeSummaryOf = (superNet: number | undefined, paydayDay: number | undefined): string =>
  [
    superNet === undefined ? '—' : `${formatEUR(superNet, 0)} nets`,
    validPayday(paydayDay) !== undefined ? `le ${paydayDay} du mois` : undefined,
  ]
    .filter(Boolean)
    .join(' · ');

/** Résumé du groupe « Épargne ». */
export const savingsSummaryOf = (target: number, customSplit: boolean, firstPlaced: string | undefined): string =>
  [
    `${formatEUR(target, 0)} par paie`,
    customSplit ? 'répartition personnalisée' : firstPlaced ? `${firstPlaced} d'abord` : undefined,
  ]
    .filter(Boolean)
    .join(' · ');

/** Ce qui empêche d’enregistrer une charge : la phrase à montrer (aucune : le champ la dit déjà) ; `null` : rien. */
export const expenseProblem = (
  name: string,
  amount: number | null,
  unreadable: string | undefined,
): { message?: string } | null => {
  if (!name.trim()) return { message: 'Donnez un nom à la charge.' };
  if (unreadable !== undefined) return {};
  if (amount === null || amount <= 0) return { message: 'Saisissez un montant supérieur à 0.' };
  return null;
};

/** La liste des charges avec la charge enregistrée : modifiée (`editingId`) ou ajoutée. */
export const withSavedExpense = (
  expenses: Expense[],
  editingId: string | null,
  name: string,
  amount: number,
  newId: () => string,
): Expense[] =>
  editingId
    ? expenses.map(ex => (ex.id === editingId ? { ...ex, name: name.trim(), amount } : ex))
    : [...expenses, { id: newId(), name: name.trim(), amount }];
