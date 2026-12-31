// Calculs de « Si vous retiriez vos gains » : lignes, totaux, conseil du barème et export CSV.
import { AccountType, type FiscalConfig, type SavingsAccount } from '../../types';
import {
  rateOn,
  computeGainsWithdrawal,
  computeAccruedInterest,
  computeCreditedInterest,
  CapitalTaxRegime,
  AV_REDUCED_INCOME_TAX_RATE,
  PFU_INCOME_TAX_RATE,
  socialChargesRateFor,
  adviseProgressiveOption,
} from '../../lib/finance';
import { formatFraction } from '../../lib/format';
import { csvAmount } from '../../lib/csv';
import { marginalTaxRate } from '../../lib/retirement';

/** « 7,5 % », jamais coupé avant le signe. */
const solidRate = (fraction: number) => formatFraction(fraction).replace(' %', '\u00a0%');
export const REGIME_LABEL: Record<CapitalTaxRegime, string> = {
  PFU: 'PFU',
  EXONERE_IR: 'Exonéré IR',
  AV_REDUIT: `IR réduit ${solidRate(AV_REDUCED_INCOME_TAX_RATE)}`,
  NON_MODELISE: 'Non calculé',
};

/** Impôt forfaitaire et prélèvements sociaux réunis, d'après vos paramètres fiscaux. */
export const flatRate = (type: AccountType, fiscalConfig: FiscalConfig, today: Date) =>
  solidRate(PFU_INCOME_TAX_RATE + socialChargesRateFor({ type }, fiscalConfig, today));

/** Une ligne par compte à fiscalité différée : ses gains de l'année, et ce qu'il en resterait. */
export const buildTaxRows = (
  accounts: SavingsAccount[],
  fiscalConfig: FiscalConfig,
  currentYear: number,
  cryptoSold: number,
  today: Date,
) =>
  accounts
    .filter(a => a.isTaxable)
    .map(a => {
      const base = a.totalAmount;
      const rate = rateOn(a, today);
      // Intérêts RÉELLEMENT acquis sur l'année (règle des quinzaines pour les livrets,
      // prorata journalier sinon) et non `taux × solde du jour`.
      // Assurance vie : les prélèvements du fonds euros sont déjà partis, ces gains n'y sont plus.
      const estimatedAnnualInterest =
        a.type === AccountType.ASSURANCE_VIE
          ? computeCreditedInterest(a, currentYear, fiscalConfig, today).amount
          : computeAccruedInterest(a, currentYear);
      const tax = computeGainsWithdrawal(a, estimatedAnnualInterest, fiscalConfig, today, {
        cryptoDisposalsThisYear: cryptoSold,
      });
      return {
        id: a.id,
        name: a.name,
        type: a.type,
        institution: a.institution,
        base,
        rate,
        estimatedAnnualInterest,
        openingDate: a.openingDate || '',
        tax,
      };
    });

export type TaxRow = ReturnType<typeof buildTaxRows>[number];

// Total net = somme des seules lignes réellement calculées : ni « Non calculé », ni un PEA que ce retrait fermerait.
export const netTaxRows = (rows: TaxRow[]) => rows.filter(r => r.tax.regime !== 'NON_MODELISE' && !r.tax.closesPea);

export const taxTotals = (rows: TaxRow[], netRows: TaxRow[]) => ({
  gross: rows.reduce((s, r) => s + r.estimatedAnnualInterest, 0),
  net: netRows.reduce((s, r) => s + r.tax.netInterest, 0),
  hasClosing: rows.some(r => r.tax.closesPea),
  hasUnmodeled: rows.some(r => r.tax.regime === 'NON_MODELISE'),
  hasProRata: rows.some(r => r.tax.proRata),
});

/** Option pour le barème : peut coûter moins que 12,8 % si votre tranche est à 0 ou 11 %. */
export const progressiveOptionFor = (
  netRows: TaxRow[],
  taxableIncome: number | undefined,
  fiscalConfig: FiscalConfig,
) =>
  adviseProgressiveOption(
    netRows.map(r => ({ type: r.type, incomeTax: r.tax.incomeTax, taxableGain: r.tax.taxableGain })),
    taxableIncome !== undefined && taxableIncome > 0
      ? marginalTaxRate(taxableIncome, fiscalConfig.taxBrackets)
      : undefined,
    taxableIncome !== undefined && taxableIncome > 0 ? { taxableIncome, fiscalConfig } : undefined,
  );

/** Lignes du fichier « gains nets si retrait » (en-tête compris). */
export const fiscalCsvRows = (rows: TaxRow[], currentYear: number) => [
  [
    'Compte',
    'Type',
    'Établissement',
    'Solde (€)',
    'Taux (%)',
    `Intérêts bruts acquis ${currentYear} (€)`,
    'Prélèvements sociaux (€)',
    'Impôt sur le revenu (€)',
    'Net si retiré (€)',
    'Régime',
    "Date d'ouverture",
  ],
  ...rows.map(r => [
    r.name,
    r.type,
    r.institution,
    csvAmount(r.base),
    r.rate,
    csvAmount(r.estimatedAnnualInterest),
    ...(r.tax.closesPea
      ? ['', '', '', 'Ferme le PEA']
      : [
          ...(r.tax.regime === 'NON_MODELISE'
            ? ['', '', '']
            : [csvAmount(r.tax.socialCharges), csvAmount(r.tax.incomeTax), csvAmount(r.tax.netInterest)]),
          REGIME_LABEL[r.tax.regime],
        ]),
    r.openingDate,
  ]),
];
