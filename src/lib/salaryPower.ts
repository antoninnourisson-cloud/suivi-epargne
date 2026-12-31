// Salaire et prix : la hausse du brut moyen d'une année à l'autre, face à l'inflation annuelle de
// l'INSEE (moyenne contre moyenne, même méthode des deux côtés). Et ce que rapporte vraiment une
// augmentation, après cotisations et impôt.
import type { FiscalConfig, PayslipRecord, WorkBenefits } from '../types';
import { computeIncome, type IncomeInput } from './finance';
import { inflationOf } from './inflation';
import { must } from './must';
import { countedPayslips } from './payslipChecks';

/**
 * Inflation annuelle moyenne publiée par l'INSEE, en % (vérifiée le 2026-12-24 :
 * https://www.insee.fr/fr/statistiques/4268033). L'année suivante arrive par la veille fiscale.
 */
export const ANNUAL_INFLATION: Readonly<Record<number, number>> = { 2022: 5.2, 2023: 4.9, 2024: 2, 2025: 0.9 };
/** Moins de fiches qu'ici dans une année : le mois médian ne veut rien dire. */
const MIN_SLIPS = 2;

export interface SalaryVsPrices {
  fromYear: number;
  toYear: number;
  fromGross: number;
  toGross: number;
  /** Hausses en %. */
  salary: number;
  prices: number;
  /** Euros bruts par mois gagnés (ou perdus, négatif) une fois les prix rattrapés. */
  realGain: number;
}

const medianOf = (values: number[]): number => {
  const s = [...values].sort((a, b) => a - b),
    mid = Math.floor(s.length / 2);
  const high = must(s[mid], 'une valeur à la médiane');
  return s.length % 2 ? high : (must(s[mid - 1], 'la valeur sous la médiane') + high) / 2;
};

/** Première et dernière année connues dont l'inflation est publiée ; `waitingFor` : l'année dont l'INSEE n'a pas encore donné le chiffre. */
export const salaryVsPrices = (
  payslips: PayslipRecord[],
  cfg: Pick<FiscalConfig, 'inflation'>,
): { result: SalaryVsPrices | null; waitingFor?: number } => {
  const latest = inflationOf(cfg);
  const rates: Record<number, number> = { ...ANNUAL_INFLATION, [latest.year]: latest.rate };
  // Une fiche par mois : deux employeurs le même mois s'additionnent.
  const byPeriod = new Map<string, number>();
  for (const p of countedPayslips(payslips)) {
    const { period, grossAmount } = p.extracted;
    if (!period || !/^\d{4}-\d{2}$/.test(period) || !(grossAmount && grossAmount > 0)) continue;
    byPeriod.set(period, (byPeriod.get(period) ?? 0) + grossAmount);
  }
  const byYear = new Map<number, number[]>();
  for (const [period, gross] of byPeriod) {
    const y = Number(period.slice(0, 4));
    byYear.set(y, [...(byYear.get(y) ?? []), gross]);
  }
  const years = [...byYear]
    .filter(([, g]) => g.length >= MIN_SLIPS)
    .map(([y]) => y)
    .sort((a, b) => a - b);
  const last = years.at(-1);
  const waitingFor = years.length > 1 && last !== undefined && last > latest.year ? last : undefined;
  const known = years.filter(y => y <= latest.year);
  const toYear = known.at(-1);
  // Pas de trou dans l'inflation connue entre les deux années.
  const fromYear =
    toYear === undefined
      ? undefined
      : known.find(
          y => y < toYear && Array.from({ length: toYear - y }, (_, k) => y + 1 + k).every(k => rates[k] !== undefined),
        );
  if (toYear === undefined || fromYear === undefined) return { result: null, waitingFor };
  const fromGross = medianOf(byYear.get(fromYear)!),
    toGross = medianOf(byYear.get(toYear)!);
  let factor = 1;
  for (let y = fromYear + 1; y <= toYear; y++) factor *= 1 + must(rates[y], "l'inflation de l'année") / 100;
  return {
    result: {
      fromYear,
      toYear,
      fromGross,
      toGross,
      salary: (toGross / fromGross - 1) * 100,
      prices: (factor - 1) * 100,
      realGain: toGross - fromGross * factor,
    },
    waitingFor,
  };
};

/** Ce qu'une augmentation de `grossMonthly` € brut par mois ajoute sur le compte, après cotisations et impôt du barème. */
export const netOfRaise = (
  grossMonthly: number,
  input: IncomeInput,
  cfg: FiscalConfig,
  benefits: WorkBenefits,
  year: number,
): number => {
  const at = (grossAnnual: number) =>
    computeIncome({ ...input, grossAnnual, taxRateManual: 0 }, cfg, benefits, year).superNet;
  return at(input.grossAnnual + grossMonthly * 12) - at(input.grossAnnual);
};
