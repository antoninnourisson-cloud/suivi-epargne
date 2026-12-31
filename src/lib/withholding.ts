// Impôt à la source : ce qui a été retenu sur les fiches de paie de l'année, comparé à l'impôt
// que le barème donnerait sur ces mêmes salaires. L'écart se règle l'été suivant. Estimation :
// salaires seulement, une personne seule, barème connu aujourd'hui.
import type { Donation, FiscalConfig, PayslipRecord } from '../types';
import { computeDonationSummary, incomeTaxOnSalaries } from './finance';
import { must } from './must';
import { countedPayslips } from './payslipChecks';

/** En dessous, trois primes ou un mois incomplet suffiraient à fausser l'année. */
export const WITHHOLDING_MIN_MONTHS = 3;
/** Le taux ne se baisse que si le prélèvement de l'année s'écarte de plus de 5 % (CGI, art. 204 J ; BOI-IR-PAS-20-30-20-10). */
export const LOWER_RATE_MIN_GAP = 0.05;
/** Écart à partir duquel l'Accueil en parle. */
export const WITHHOLDING_ALERT_EUROS = 100;

export interface WithholdingCheck {
  year: number;
  /** Mois couverts par une fiche avec impôt et net imposable. */
  months: number;
  /** Retenu sur ces fiches. */
  withheld: number;
  /** Retenu sur l'année entière (mois sans fiche : mois médian). */
  projectedWithheld: number;
  /** Impôt du barème sur l'année entière, avant les dons. */
  tax: number;
  /** Réduction d'impôt des dons de l'année. */
  donationReduction: number;
  /** Positif : reste à payer l'été suivant ; négatif : remboursement. */
  gap: number;
  /** Taux qui aurait suffi, en % du net imposable (une décimale). */
  fairRate: number;
  /** Écart assez grand pour demander une baisse sur impots.gouv.fr. */
  canLower: boolean;
}

const medianOf = (values: number[]): number => {
  const s = [...values].sort((a, b) => a - b),
    mid = Math.floor(s.length / 2);
  const high = must(s[mid], 'une valeur à la médiane');
  return s.length % 2 ? high : (must(s[mid - 1], 'la valeur sous la médiane') + high) / 2;
};

/** `months` : fiches utilisables ; le reste n'existe qu'à partir de WITHHOLDING_MIN_MONTHS. */
export const withholdingCheck = (
  payslips: PayslipRecord[],
  donations: Donation[],
  cfg: FiscalConfig,
  year: number,
): WithholdingCheck | { year: number; months: number } => {
  const byMonth = new Map<string, { taxable: number; withheld: number }>();
  for (const p of countedPayslips(payslips)) {
    const { period, netTaxable, incomeTaxWithheld } = p.extracted;
    if (!period?.startsWith(`${year}-`) || !(netTaxable && netTaxable > 0) || incomeTaxWithheld === undefined) continue;
    const m = byMonth.get(period) ?? { taxable: 0, withheld: 0 };
    byMonth.set(period, { taxable: m.taxable + netTaxable, withheld: m.withheld + Math.max(0, incomeTaxWithheld) });
  }
  const rows = [...byMonth.values()];
  const months = rows.length;
  if (months < WITHHOLDING_MIN_MONTHS) return { year, months };
  const missing = 12 - months;
  const sum = (pick: (r: { taxable: number; withheld: number }) => number) => rows.reduce((s, r) => s + pick(r), 0);
  const withheld = sum(r => r.withheld);
  const projectedWithheld = withheld + missing * medianOf(rows.map(r => r.withheld));
  const taxable = sum(r => r.taxable) + missing * medianOf(rows.map(r => r.taxable));
  const { tax, taxableIncome } = incomeTaxOnSalaries(taxable, cfg);
  const donationReduction = computeDonationSummary(donations, year, {
    taxDue: tax,
    taxableIncome,
    ceiling75: cfg.donation75Ceiling,
  }).reduction;
  return {
    year,
    months,
    withheld,
    projectedWithheld,
    tax,
    donationReduction,
    gap: tax - donationReduction - projectedWithheld,
    fairRate: Math.round((tax / taxable) * 1000) / 10,
    canLower: projectedWithheld > 0 && (projectedWithheld - tax) / projectedWithheld > LOWER_RATE_MIN_GAP,
  };
};

export const isFullCheck = (c: ReturnType<typeof withholdingCheck>): c is WithholdingCheck => 'gap' in c;

/** Printemps (avril-mai) et automne (octobre-novembre) : quand corriger son taux sert encore. */
export const withholdingSeason = (now: Date): 'spring' | 'autumn' | null => {
  const m = now.getMonth();
  return m === 3 || m === 4 ? 'spring' : m === 9 || m === 10 ? 'autumn' : null;
};
