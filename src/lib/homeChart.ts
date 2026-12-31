// Courbe d'épargne de « Plus de détails », projection et dérive du rythme.
// (Extrait de home.ts, code déplacé tel quel ; home.ts le ré-exporte.)
import { type SavingsAccount } from '../types';
import { accountStart, computeRecentSavingsRate, countsFrom, currentBalance } from './finance';
import { daysBetween, formatISODay, monthsEarlier, parseISODate } from './dates';
import { round2, signedAmount, sumEuros } from './money';
import { savingsTrackingFrom } from './motivation';

// ---------------------------------------------------------------------------
// Courbe d'épargne (section « Plus de détails »)
// ---------------------------------------------------------------------------

export type StackedPoint = {
  date: string;
  displayDate: string;
  total?: number;
  [accountId: string]: string | number | undefined;
};
export interface DateRange {
  start: string;
  end: string;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Période lue sur l'appareil : deux dates AAAA-MM-JJ (une valeur abîmée cassait le graphique). */
export const isDateRange = (v: unknown): v is DateRange =>
  !!v &&
  typeof v === 'object' &&
  typeof (v as DateRange).start === 'string' &&
  typeof (v as DateRange).end === 'string' &&
  ISO_DAY.test((v as DateRange).start) &&
  ISO_DAY.test((v as DateRange).end);

/**
 * Ce qui empêche d'utiliser la période saisie : une date effacée (« missing ») ou une date de
 * début après la date de fin (« reversed ») ; null si elle est utilisable. Les deux cas ont
 * chacun leur message : dire « inversée » quand une date manque envoyait chercher ailleurs.
 */
export const dateRangeProblem = (range: DateRange): 'missing' | 'reversed' | null => {
  if (!isDateRange(range)) return 'missing';
  return range.start <= range.end ? null : 'reversed';
};

/**
 * Six derniers mois, en heure locale. Le jour est borné au dernier jour du mois visé
 * (`setMonth(-6)` un 31 débordait : 31 février → 3 mars).
 */
export const defaultDateRange = (now: Date): DateRange => {
  const lastDay = new Date(now.getFullYear(), now.getMonth() - 5, 0).getDate();
  const start = new Date(now.getFullYear(), now.getMonth() - 6, Math.min(now.getDate(), lastDay));
  return { start: formatISODay(start), end: formatISODay(now) };
};

/** Au-delà, la plage est raccourcie : la boucle est journalière (environ cinq ans). */
export const MAX_SERIES_DAYS = 1830;
// Créé une fois : toLocaleDateString en recréait un à chaque jour de la boucle (33 fois plus lent).
const DAY_LABEL = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short' });

/**
 * Votre part, compte par compte, jour par jour sur la période (un point par semaine au-delà
 * de 4 mois, toutes les deux semaines au-delà de 2 ans ; le dernier jour est toujours gardé ;
 * `thin: false` garde tous les jours, pour l'export).
 * On part des soldes actuels corrigés des mouvements postérieurs à la fin, puis on remonte le
 * temps en retirant les mouvements de chaque jour : chaque point vaut `balanceAt` (mêmes règles,
 * `countsFrom` et `accountStart`), sans refaire toute la somme chaque jour. Dates en minuit LOCAL (parseISODate) :
 * le mélange UTC/local sautait le jour du passage à l'heure d'hiver.
 */
export const buildStackedSeries = (
  accounts: SavingsAccount[],
  range: DateRange,
  opts: { thin?: boolean } = {},
): StackedPoint[] => {
  const endDate = parseISODate(range.end);
  const startDate = parseISODate(range.start);
  if (Number.isNaN(endDate.getTime()) || Number.isNaN(startDate.getTime()) || endDate < startDate) return [];
  const effectiveStart =
    daysBetween(startDate, endDate) > MAX_SERIES_DAYS
      ? new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate() - MAX_SERIES_DAYS)
      : startDate;

  // Départ : soldes à la date de fin, et flux par compte et par jour (index, pas de re-filtrage).
  const balances = new Map<string, number>();
  const flows = new Map<string, Map<string, number>>();
  const starts = new Map(accounts.map(acc => [acc.id, accountStart(acc)]));
  for (const acc of accounts) {
    let atEnd = acc.ownedAmount;
    const byDate = new Map<string, number>();
    for (const m of acc.movements) {
      if (m.kind === 'parental') continue; // part des parents : hors de « mon épargne »
      const flow = signedAmount(m);
      const day = countsFrom(acc, m);
      if (day > range.end) atEnd -= flow;
      else byDate.set(day, (byDate.get(day) || 0) + flow);
    }
    flows.set(acc.id, byDate);
    balances.set(acc.id, (starts.get(acc.id) ?? '') > range.end ? 0 : atEnd);
  }

  const data: StackedPoint[] = [];
  for (let d = new Date(endDate); d >= effectiveStart; d.setDate(d.getDate() - 1)) {
    const date = formatISODay(d);
    const point: StackedPoint = { date, displayDate: DAY_LABEL.format(d) };
    let total = 0;
    balances.forEach((amount, id) => {
      const v = round2(amount);
      point[id] = v;
      total += v;
    });
    point.total = round2(total);
    data.push(point);
    for (const acc of accounts) {
      const flow = flows.get(acc.id)?.get(date);
      // Veille du premier jour du compte : 0 €, même si l'historique n'explique pas tout le solde.
      if (date === starts.get(acc.id)) balances.set(acc.id, 0);
      else if (flow) balances.set(acc.id, (balances.get(acc.id) || 0) - flow);
    }
  }
  data.reverse();
  if (opts.thin !== false && data.length > 120) {
    const step = data.length > 730 ? 14 : 7;
    return data.filter((_, i) => i % step === 0 || i === data.length - 1);
  }
  return data;
};

// ---------------------------------------------------------------------------
// Projection et rythme d'épargne
// ---------------------------------------------------------------------------

export interface SavingsProjection {
  monthlyRate: number;
  totalNow: number;
  in6: number;
  in12: number;
  /** Changement de rythme par rapport aux trois mois d'avant (au moins 25 %), sinon null. */
  drift: { previousMonthlyRate: number; changeRatio: number } | null;
}

/** Un changement de rythme plus récent n'est pas encore annoncé (savingsProjection). */
const DRIFT_HOLD_DAYS = 4;

/**
 * Extrapole ce qui a été placé ces trois derniers mois (versements − retraits, comme « Placé » :
 * hors intérêts, corrections et variations de valeur ; indépendant de la période du graphique).
 * null sans historique suffisant ou à rythme quasi nul. La dérive compare aux trois
 * mois d'avant, seulement si ce rythme-là n'était pas quasi nul et si l'épargne y était déjà suivie
 * d'un bout à l'autre : avec un premier mois à moitié suivi, un rythme constant paraissait accélérer.
 * Elle doit aussi tenir depuis DRIFT_HOLD_DAYS jours : une paie avancée par un week-end ou une fin de
 * mois met, deux ou trois jours, quatre versements d'un côté et deux de l'autre.
 */
export const savingsProjection = (
  accounts: SavingsAccount[],
  now: Date,
  trackingStartISO?: string,
): SavingsProjection | null => {
  const monthlyRate = computeRecentSavingsRate(accounts, 3, now, trackingStartISO);
  if (monthlyRate === null || Math.abs(monthlyRate) < 1) return null;
  const today = formatISODay(now);
  const totalNow = sumEuros(accounts.map(a => currentBalance(a, today)));
  const trackedFrom = savingsTrackingFrom(accounts, trackingStartISO);
  const driftAt = (end: Date): SavingsProjection['drift'] => {
    if (trackedFrom === undefined || trackedFrom > formatISODay(monthsEarlier(end, 6))) return null;
    const rate = computeRecentSavingsRate(accounts, 3, end, trackingStartISO) ?? 0;
    const previousMonthlyRate = computeRecentSavingsRate(accounts, 3, monthsEarlier(end, 3), trackingStartISO);
    if (previousMonthlyRate === null || Math.abs(previousMonthlyRate) < 20) return null;
    const changeRatio = (rate - previousMonthlyRate) / Math.abs(previousMonthlyRate);
    return Math.abs(changeRatio) >= 0.25 ? { previousMonthlyRate, changeRatio } : null;
  };
  const current = driftAt(now);
  const held = current && driftAt(new Date(now.getFullYear(), now.getMonth(), now.getDate() - DRIFT_HOLD_DAYS));
  const drift = held && Math.sign(held.changeRatio) === Math.sign(current.changeRatio) ? current : null;
  return { monthlyRate, totalNow, in6: totalNow + monthlyRate * 6, in12: totalNow + monthlyRate * 12, drift };
};
