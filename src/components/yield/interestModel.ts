// Calculs des intérêts de « Rendement » : taux de chaque compte, année en cours et année passée.
import { AccountType, type FiscalConfig, type GlobalAppData, type SavingsAccount } from '../../types';
import { round2 } from '../../lib/money';
import { yearInterestByAccount } from '../../lib/yearClosing';
import {
  nextRateChange,
  rateOn,
  withRateOn,
  afterBankTax,
  computeWeightedAnnualRate,
  computeCreditedInterest,
  isAfterWithholding,
  ESTIMATED_NOTE,
  isInterestEstimated,
} from '../../lib/finance';
import { netAnnualRate } from '../../lib/projection';
import { realRate } from '../../lib/inflation';

/** Comptes rémunérés du tableau des taux, le plus rapporteur en premier. */
export const buildRateRows = (
  accounts: SavingsAccount[],
  currentYear: number,
  fiscalConfig: FiscalConfig,
  inflationRate: number,
  today: Date,
) =>
  accounts
    .filter(a => (a.interestRate || 0) > 0 && a.totalAmount > 0)
    .map(a => {
      const weightedRate = computeWeightedAnnualRate(a.interestRate || 0, a.rateHistory, currentYear);
      const net = netAnnualRate(withRateOn(a, today), fiscalConfig, today);
      return {
        id: a.id,
        name: a.name,
        type: a.type,
        rate: rateOn(a, today),
        next: nextRateChange(a, today),
        euroUnknown: a.euroFundPct === undefined,
        net,
        real: realRate(net, inflationRate),
        weightedRate,
        hasRateHistory: !!(a.rateHistory && a.rateHistory.length > 0),
        base: a.totalAmount,
        // Tous ces montants sont ceux que la banque verse, impôt déjà retiré quand elle le retient.
        // `annual` = rythme annualisé sur le solde actuel (projection).
        annual: afterBankTax(a, a.totalAmount * (weightedRate / 100), currentYear, fiscalConfig).amount,
        // `accrued` = ce qui est VRAIMENT acquis depuis le 1er janvier, en tenant compte
        // de la date d'arrivée de chaque euro. Les deux cohabitent volontairement : le
        // premier répond à « combien ça rapporte », le second à « combien j'ai gagné ».
        accrued: computeCreditedInterest(a, currentYear, fiscalConfig, today).amount,
        // Année complète si les soldes ne bougent plus d'ici le 31 décembre.
        expected: computeCreditedInterest(a, currentYear, fiscalConfig).amount,
        estimated: isInterestEstimated(a, currentYear),
      };
    })
    .sort((x, y) => y.annual - x.annual);

export type RateRow = ReturnType<typeof buildRateRows>[number];

/** Au premier trimestre seulement : les intérêts de l'année passée, compte par compte. */
export const buildLastYearRows = (
  {
    accounts,
    closedAccounts,
    fiscalConfig,
    yearClosings,
  }: {
    accounts: SavingsAccount[];
    closedAccounts?: SavingsAccount[];
    fiscalConfig: FiscalConfig;
    yearClosings?: GlobalAppData['config']['yearClosings'];
  },
  lastYear: number,
  today: Date,
) =>
  today.getMonth() < 3
    ? yearInterestByAccount({ accounts, closedAccounts, fiscalConfig, config: { yearClosings } }, lastYear, today)
        .filter(r => r.amount >= 0.005)
        .sort((x, y) => y.amount - x.amount)
        .map(({ account: a, amount, noted }) => ({
          id: a.id,
          name: closedAccounts?.includes(a) ? `${a.name} (supprimé)` : a.name,
          amount,
          note: noted
            ? 'noté à la clôture'
            : [
                computeCreditedInterest(a, lastYear, fiscalConfig).taxNote,
                isInterestEstimated(a, lastYear) ? ESTIMATED_NOTE.trim() : null,
              ]
                .filter(Boolean)
                .join(' · '),
        }))
    : [];

export type LastYearRow = ReturnType<typeof buildLastYearRows>[number];

export const lastYearTotal = (rows: readonly { amount: number }[]) => round2(rows.reduce((s, r) => s + r.amount, 0));

/** Un compte au moins est imposé à la source chaque année : les montants sont ceux d'après l'impôt. */
export const isTaxedAtCredit = (accounts: SavingsAccount[], year: number, fiscalConfig: FiscalConfig) =>
  accounts.some(a => isAfterWithholding(computeCreditedInterest(a, year, fiscalConfig).taxNote));

/** Assurance vie dont la part en fonds euros n'est pas notée : ses intérêts sont montrés avant les prélèvements de l'assureur. */
export const namesBeforeCharges = (rows: readonly Pick<RateRow, 'type' | 'euroUnknown' | 'name'>[]) =>
  rows.filter(r => r.type === AccountType.ASSURANCE_VIE && r.euroUnknown).map(r => r.name);

export const totalAnnualInterest = (rows: readonly Pick<RateRow, 'annual'>[]) => rows.reduce((s, r) => s + r.annual, 0);

/** La part des parents est montrée dès qu'elle rapporte, ou qu'un compte porte leur capital. */
export const showsParentalShare = (
  parentalInterest: number,
  accounts: readonly Pick<SavingsAccount, 'parentalCapital'>[],
) => parentalInterest >= 0.5 || accounts.some(a => a.parentalCapital > 0);
