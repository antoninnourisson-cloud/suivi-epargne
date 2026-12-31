// ================================================
// FILE: src/lib/payCalendar.ts
// La règle unique « date de paie → mois d'épargne », partagée par l'app et le serveur de
// notifications. Une paie reçue à partir du 15 finance l'épargne du mois SUIVANT (paie du
// 27 octobre → épargne de novembre ; 31 décembre → janvier) ; avant le 15, celle du mois
// même (paie d'octobre versée le 3 novembre → novembre). Modifiable paie par paie
// (PayRecord.savingsMonth).
//
// Jour de paie un week-end ou un jour sans virement (Noël, 1er mai…) : la paie est attendue le
// dernier jour ouvré d'avant (27 décembre 2026, un dimanche → jeudi 24). Le mois d'épargne, lui,
// suit toujours le jour habituel : une paie du 15 avancée au 13 finance encore le mois suivant.
//
// Un mois d'épargne dure du jour de réception de sa paie (inclus) au jour de réception de
// la paie suivante (exclu). Paie pas encore déclarée : sa date attendue (jour de paie, ou
// enregistrement d'une fiche de paie à une semaine près), sinon le 1er du mois. Tout est
// recalculé à chaque fois (fonctions pures) : déclarer une paie après coup corrige les
// fenêtres passées.
// ================================================
import type { PayRecord, PayslipRecord } from '../types';
import { formatISODay, parisDayOf, parseISODate, MS_PER_DAY, localMonthKey } from './dates';

/** Durée de la fenêtre en cours tant que la paie suivante n'est pas tombée. */
const PAY_WINDOW_DAYS = 30;
/** Écart toléré entre la date d'enregistrement d'une fiche et le jour de paie attendu. */
const PAYSLIP_TOLERANCE_DAYS = 7;
/** À partir de ce jour du mois, une paie finance l'épargne du mois suivant. */
const SAVINGS_MONTH_CUTOFF_DAY = 15;

const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Ce que la règle lit dans les données (tout est facultatif : sans rien, mois civils). */
export interface PayCalendarData {
  paydayDay?: number;
  payslips?: Pick<PayslipRecord, 'addedAt' | 'extracted'>[];
  pays?: Pick<PayRecord, 'id' | 'receivedOn' | 'savingsMonth' | 'kind'>[];
}

export type PayWindowSource = 'received' | 'payslip' | 'payday' | 'calendar';

export interface PayWindow {
  /** Mois d'épargne, 'YYYY-MM'. */
  key: string;
  /** Premier jour, 'YYYY-MM-DD'. */
  start: string;
  /** Lendemain du dernier jour (exclu), 'YYYY-MM-DD'. */
  end: string;
  /** D'où vient le début : paie déclarée, fiche de paie enregistrée, jour de paie, 1er du mois. */
  source: PayWindowSource;
  /** Paie déclarée qui ouvre la fenêtre (source 'received'). */
  payId?: string;
  /**
   * Mois de VERSEMENT de la paie, 'YYYY-MM' (ancienne clé des fenêtres, période des fiches
   * de paie). Sert aux libellés « Paie d'octobre » tant qu'ils ne parlent pas du mois d'épargne.
   */
  payMonth: string;
}

const monthKeyOf = (y: number, month0: number) => localMonthKey(new Date(y, month0, 1));

/** Mois `key` décalé de `delta` mois ('2026-12', +1 → '2027-01'). */
export const shiftMonth = (key: string, delta: number) => {
  const [y = NaN, m = NaN] = key.split('-').map(Number);
  return monthKeyOf(y, m - 1 + delta);
};

export const addDays = (iso: string, days: number) =>
  formatISODay(new Date(parseISODate(iso).getTime() + days * MS_PER_DAY + MS_PER_DAY / 2));
const dayDiff = (a: string, b: string) =>
  Math.round((parseISODate(a).getTime() - parseISODate(b).getTime()) / MS_PER_DAY);

/** Jour de paie effectif d'un mois (le 31 devient le 30 ou le 28). */
export const effectivePayday = (paydayDay: number, year: number, month: number) =>
  Math.min(paydayDay, new Date(year, month + 1, 0).getDate());

/** Jour de paie utilisable (1 à 31), sinon `undefined` : un réglage abîmé vaut « inconnu ». */
export const validPayday = (paydayDay: unknown): number | undefined =>
  typeof paydayDay === 'number' && Number.isInteger(paydayDay) && paydayDay >= 1 && paydayDay <= 31
    ? paydayDay
    : undefined;

/**
 * Mois d'épargne d'une paie reçue le `receivedOn` ('YYYY-MM-DD') : règle du 15. Avec le jour de
 * paie, une paie avancée par un week-end garde le mois de son jour habituel (le 15, un dimanche,
 * versée le vendredi 13 → mois suivant).
 */
export const savingsMonthOf = (receivedOn: string, paydayDay?: number): string => {
  const [y = NaN, m = NaN, d = NaN] = receivedOn.split('-').map(Number);
  const early =
    (validPayday(paydayDay) ?? 0) >= SAVINGS_MONTH_CUTOFF_DAY &&
    receivedOn >= expectedPayDate(paydayDay, receivedOn.slice(0, 7));
  return monthKeyOf(y, m - 1 + (d >= SAVINGS_MONTH_CUTOFF_DAY || early ? 1 : 0));
};

/** Dimanche de Pâques (calendrier grégorien, méthode de Meeus). */
const easterSunday = (y: number): Date => {
  const a = y % 19,
    b = Math.floor(y / 100),
    c = y % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  return new Date(y, Math.floor(n / 31) - 1, (n % 31) + 1);
};
/** Jours où aucun virement en euros ne passe, hors week-ends (calendrier TARGET de la BCE). */
const CLOSED = ['01-01', '05-01', '12-25', '12-26'];
export const isBankDay = (d: Date): boolean => {
  if (d.getDay() === 0 || d.getDay() === 6 || CLOSED.includes(formatISODay(d).slice(5))) return false;
  const fromEaster = Math.round((d.getTime() - easterSunday(d.getFullYear()).getTime()) / MS_PER_DAY);
  return fromEaster !== -2 && fromEaster !== 1; // Vendredi saint, lundi de Pâques
};

/** Jour de paie du mois `payMonth` ('YYYY-MM') tel que réglé, sans tenir compte des week-ends ; sinon le 1er. */
export const usualPayDate = (paydayDay: number | undefined, payMonth: string): string => {
  const [y = NaN, m = NaN] = payMonth.split('-').map(Number);
  const day = validPayday(paydayDay);
  return formatISODay(new Date(y, m - 1, day ? effectivePayday(day, y, m - 1) : 1));
};

/** Mois d'épargne ouvert par la paie de `payMonth` : règle du 15 sur le jour habituel. */
export const expectedSavingsMonth = (paydayDay: number | undefined, payMonth: string): string =>
  savingsMonthOf(usualPayDate(paydayDay, payMonth));

/** Date attendue de la paie versée en `payMonth` : jour de paie, ou le dernier jour ouvré d'avant. Sans jour de paie, le 1er. */
export const expectedPayDate = (paydayDay: number | undefined, payMonth: string): string => {
  const usual = usualPayDate(paydayDay, payMonth);
  if (validPayday(paydayDay) === undefined) return usual;
  const d = parseISODate(usual);
  while (!isBankDay(d)) d.setDate(d.getDate() - 1);
  return formatISODay(d);
};

/**
 * Année de la paie qui finance le mois d'épargne de la date `iso` : le 1er janvier 2027, avec une
 * paie le 27, c'est encore celle de décembre 2026 (ses règles d'impôt aussi).
 */
export const payYearOf = (paydayDay: number | undefined, iso: string): number => {
  const day = validPayday(paydayDay);
  const month = savingsMonthOf(iso, paydayDay);
  return Number((day !== undefined && day >= SAVINGS_MONTH_CUTOFF_DAY ? shiftMonth(month, -1) : month).slice(0, 4));
};

/** Mois d'épargne d'une paie déclarée : celui choisi s'il est lisible, sinon la règle du 15. */
export const savingsMonthOfPay = (p: Pick<PayRecord, 'receivedOn' | 'savingsMonth'>): string =>
  typeof p.savingsMonth === 'string' && MONTH_KEY.test(p.savingsMonth) ? p.savingsMonth : savingsMonthOf(p.receivedOn);

/** Mois d'épargne de chaque paie déclarée, par identifiant (rattachement des versements `payId`). */
export const paySavingsMonths = (
  pays: Pick<PayRecord, 'id' | 'receivedOn' | 'savingsMonth'>[] = [],
): Map<string, string> =>
  new Map(
    pays
      .filter(p => p && typeof p.id === 'string' && typeof p.receivedOn === 'string' && ISO_DAY.test(p.receivedOn))
      .map(p => [p.id, savingsMonthOfPay(p)]),
  );

/**
 * Début attendu de la paie versée en `payMonth`, sans paie déclarée : la date
 * d'enregistrement d'une fiche de paie de ce mois si elle tombe à une semaine près du jour de
 * paie attendu ; sinon le jour de paie ; sans jour de paie connu, le 1er du mois.
 */
export const expectedPayStart = (
  payMonth: string,
  paydayDay: number | undefined,
  payslips: Pick<PayslipRecord, 'addedAt' | 'extracted'>[] = [],
): { start: string; source: 'payslip' | 'payday' | 'calendar' } => {
  const expected = expectedPayDate(paydayDay, payMonth);
  const recorded = payslips
    .filter(p => p.extracted?.period === payMonth && p.addedAt)
    .map(p => parisDayOf(p.addedAt))
    .filter(d => d !== undefined && Math.abs(dayDiff(d, expected)) <= PAYSLIP_TOLERANCE_DAYS)
    .sort()[0];
  if (recorded) return { start: recorded, source: 'payslip' };
  return { start: expected, source: validPayday(paydayDay) ? 'payday' : 'calendar' };
};

/**
 * Les `count` derniers mois d'épargne (le plus ancien d'abord), celui en cours compris.
 * Chaque paie attendue ouvre le mois d'épargne de sa date attendue ; une paie déclarée
 * remplace la paie attendue du même mois d'épargne (la première déclarée si deux tombent
 * sur le même mois ; un versement en plus n'ouvre rien).
 */
export const payWindows = (data: PayCalendarData, today: string, count = 12): PayWindow[] => {
  const t = parseISODate(today);
  const anchors = new Map<string, Omit<PayWindow, 'end'>>();
  // Un mois de plus que demandé de chaque côté : la paie du mois peut ne pas être tombée, et
  // avec une paie après le 15, le mois d'épargne en cours vient de la paie du mois d'avant.
  for (let k = count + 1; k >= -1; k--) {
    const payMonth = monthKeyOf(t.getFullYear(), t.getMonth() - k);
    const expected = expectedPayStart(payMonth, data.paydayDay, data.payslips);
    const key = expectedSavingsMonth(data.paydayDay, payMonth);
    anchors.set(key, { key, payMonth, ...expected });
  }
  const declared = (data.pays ?? [])
    .filter(p => p && p.kind !== 'extra' && typeof p.receivedOn === 'string' && ISO_DAY.test(p.receivedOn))
    .sort((a, b) => a.receivedOn.localeCompare(b.receivedOn) || String(a.id).localeCompare(String(b.id)));
  for (const p of declared) {
    const key = savingsMonthOfPay(p);
    const replaced = anchors.get(key);
    if (replaced?.source === 'received') continue;
    anchors.set(key, {
      key,
      start: p.receivedOn,
      source: 'received',
      payId: p.id,
      payMonth: replaced?.payMonth ?? p.receivedOn.slice(0, 7),
    });
  }
  const all = [...anchors.values()].sort((a, b) => a.key.localeCompare(b.key));
  const sorted = all.filter(a => a.start <= today);
  // Une fenêtre s'arrête à la paie suivante : pas de chevauchement (un versement compté deux
  // fois), pas de trou. Une paie déclarée avant la paie du mois précédent (mois choisi à la
  // main) laisse ce mois-là vide plutôt que de le faire déborder. La fenêtre en cours s'arrête
  // à la prochaine paie ATTENDUE (encore à venir) : avec 30 jours pile, la paie du 27 octobre
  // finissait le 26 novembre, et ce mois était jugé terminé (« raté ») la veille de la paie
  // suivante. Les 30 jours ne restent qu'un filet, faute de paie attendue connue.
  return sorted
    .map((a, i) => {
      const next = sorted[i + 1] ?? all.find(x => x.key > a.key && x.start > a.start);
      const end = next ? (next.start > a.start ? next.start : a.start) : addDays(a.start, PAY_WINDOW_DAYS);
      return { ...a, end };
    })
    .slice(-count);
};

/** Paie attendue le `start`, toujours pas déclarée plus de 5 jours après : elle n'est plus « attendue ». */
export const isPayOverdue = (start: string, today: string): boolean => dayDiff(today, start) > 5;

/** Mois d'épargne en cours : la dernière fenêtre ouverte à `today`. */
export const currentSavingsMonth = (data: PayCalendarData, today: string): PayWindow => {
  const windows = payWindows(data, today, 1);
  const [current] = windows;
  if (current) return current;
  // Filet : jamais atteint (la paie du mois précédent est toujours tombée).
  const key = today.slice(0, 7);
  return { key, start: `${key}-01`, end: addDays(`${key}-01`, PAY_WINDOW_DAYS), source: 'calendar', payMonth: key };
};
