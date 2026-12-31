// ================================================
// FILE: src/lib/payslipPeriod.ts
// Mois d'une fiche de paie : une seule règle pour l'écrire ('YYYY-MM') et pour dire s'il est
// plausible. migrate() (lib/schema) la passe sur toutes les fiches du document : les calculs
// (impôt, LEP, prélèvement à la source, routine du mois) lisent donc toujours le même mois.
// ================================================
import { clockDate } from './clock';
import { must } from './must';

const PAYSLIP_PERIOD_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** Mois de fiche de paie plausible, au format 'YYYY-MM' : de janvier 2000 à la fin de l'an prochain. */
export const isValidPayslipPeriod = (period: unknown, now: Date = clockDate()): period is string => {
  const m = typeof period === 'string' ? PAYSLIP_PERIOD_RE.exec(period) : null;
  if (!m) return false;
  const year = Number(m[1]);
  return year >= 2000 && year <= now.getFullYear() + 1;
};

const FRENCH_MONTHS: Readonly<Record<string, number>> = {
  janvier: 1,
  janv: 1,
  jan: 1,
  fevrier: 2,
  fevr: 2,
  fev: 2,
  mars: 3,
  mar: 3,
  avril: 4,
  avr: 4,
  mai: 5,
  juin: 6,
  juillet: 7,
  juil: 7,
  aout: 8,
  septembre: 9,
  sept: 9,
  sep: 9,
  octobre: 10,
  oct: 10,
  novembre: 11,
  nov: 11,
  decembre: 12,
  dec: 12,
};

const yearMonth = (year: string, month: number): string | null =>
  month >= 1 && month <= 12 ? `${year}-${String(month).padStart(2, '0')}` : null;

/** « 2026-8 », « 2026/08/31 », « 08/2026 », « 31/08/2026 », « Paie de sept. 2026 » ; `null` : non reconnu. */
const readPeriod = (s: string): string | null => {
  const ym = /^(\d{4})[-/.](\d{1,2})(?:[-/.]\d{1,2})?$/.exec(s);
  if (ym) return yearMonth(must(ym[1], "l'année lue"), Number(ym[2]));
  const my = /^(?:(\d{1,2})[-/.])?(\d{1,2})[-/.](\d{4})$/.exec(s);
  if (my)
    return my[1] !== undefined && (Number(my[1]) < 1 || Number(my[1]) > 31)
      ? null
      : yearMonth(must(my[3], "l'année lue"), Number(my[2]));
  const words = s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/);
  const year = words.find(w => /^\d{4}$/.test(w));
  const month = words
    .map(w => (Object.hasOwn(FRENCH_MONTHS, w) ? FRENCH_MONTHS[w] : undefined))
    .find(m => m !== undefined);
  return year && month ? yearMonth(year, month) : null;
};

/**
 * Mois saisi à la main ou lu par l'IA, ramené à 'YYYY-MM'. Un texte non reconnu est rendu tel
 * quel (rogné) : `isValidPayslipPeriod` le refuse, et l'écran peut le montrer à corriger.
 */
export const normalizePayslipPeriod = (raw: string | undefined): string => {
  const s = (raw ?? '').trim();
  return PAYSLIP_PERIOD_RE.test(s) ? s : (readPeriod(s) ?? s);
};
