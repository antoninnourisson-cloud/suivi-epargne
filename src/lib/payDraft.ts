// Rituel « J'ai reçu ma paie », étape 1 : lecture des montants saisis, mois proposé, montant
// prérempli, frais remboursés et bilan à valider. Fonctions pures.
import type { Advance, GlobalAppData, PayRecord } from '../types';
import { withClosedAccounts } from './closedAccounts';
import { advancesMatching } from './advances';
import { computeMonthlyPay } from './finance';
import { currentSavingsMonth, payYearOf, savingsMonthOf } from './payCalendar';
import { isPayReviewDone, payslipForMonth } from './payRecords';
import { loanReserveOut } from './loan';
import {
  computeGoodMonths,
  computePayReview,
  loanReserveMoves,
  motivationSettings,
  type PayReview,
} from './motivation';
import { parseISODate, shiftMonth } from './dates';
import { parseFrenchNumber } from './numbers';
import { round2 } from './money';
import { formatMonth, frenchDay } from './format';

export const parseAmount = (text: string): number | null => {
  const v = parseFrenchNumber(text);
  return v !== null && v >= 0 ? v : null;
};
/** « 27 octobre » (avec l'année si ce n'est pas celle d'aujourd'hui). */
export const dayLabel = (iso: string, today: string) => {
  const d = parseISODate(iso);
  return `${frenchDay(d)}${iso.slice(0, 4) !== today.slice(0, 4) ? ` ${iso.slice(0, 4)}` : ''}`;
};
/** Mois d'épargne en toutes lettres (avec l'année si ce n'est pas celle d'aujourd'hui). */
export const monthLabel = (key: string, today: string) => formatMonth(key, key.slice(0, 4) !== today.slice(0, 4));

/** Jour de paie déjà passé, paie pas encore déclarée : c'est lui qui est proposé. */
export const duePayDate = (
  openMonth: ReturnType<typeof currentSavingsMonth>,
  today: string,
  paydayDay: number | undefined,
): string | undefined =>
  (openMonth.source === 'payday' || openMonth.source === 'payslip') &&
  openMonth.key === savingsMonthOf(today, paydayDay)
    ? openMonth.start
    : undefined;

// Même calcul que l'Accueil une fois la paie notée : la paie déclarée ici ferme le mois
// d'épargne en cours à sa date de réception, même versée avant son jour habituel.
export const payReviewAt = (doc: GlobalAppData, on: string, today: string): PayReview | undefined => {
  const c = doc.config;
  const pays = doc.pays ?? [];
  const motivation = motivationSettings(c);
  if (!motivation.enabled) return undefined;
  const withThisPay = [
    ...pays,
    { id: 'paie-en-cours', receivedOn: on, savingsMonth: savingsMonthOf(on, doc.config.paydayDay) },
  ];
  const accounts = withClosedAccounts(doc);
  const goodMonths = computeGoodMonths({
    accounts,
    today,
    paydayDay: c.paydayDay,
    payslips: doc.payslips,
    pays: withThisPay,
    threshold: motivation.threshold,
    trackingStartISO: c.trackingStartDate,
    respite: c.respiteMonths,
    loan: doc.loan,
  });
  const moves = loanReserveMoves(doc.loan, accounts, today, c.trackingStartDate);
  const r = computePayReview({
    accounts,
    goodMonths,
    today,
    trackingStartISO: c.trackingStartDate,
    pays: withThisPay,
    reserveOut: month =>
      loanReserveOut(doc.loan, month, { paydayDay: c.paydayDay, payslips: doc.payslips, pays: withThisPay }, moves),
  });
  return r && !isPayReviewDone(r.key, c.payReviewsDone, pays) ? r : undefined;
};

/** Paie estimée de l'année de paie du jour donné ; jamais négative ni illisible. */
export const expectedPay = (doc: GlobalAppData, on: string): number => {
  const v = computeMonthlyPay(doc, payYearOf(doc.config.paydayDay, on));
  return Number.isFinite(v) ? Math.max(0, v) : 0;
};

/** Versement en plus ou paie régulière : une paie déjà déclarée garde sa nature. */
export const chosenKind = (
  existing: PayRecord | undefined,
  kindChoice: 'extra' | 'regular' | undefined,
  suggestion: string | undefined,
): 'extra' | undefined =>
  existing
    ? existing.kind
    : (kindChoice ?? (suggestion === 'extra' ? 'extra' : 'regular')) === 'extra'
      ? 'extra'
      : undefined;

/** Montant prérempli : paie déclarée, relevé, fiche du mois, sinon paie estimée. */
export const initialReceivedAmount = ({
  doc,
  existing,
  prefillAmount,
  today,
  expected,
}: {
  doc: GlobalAppData;
  existing: PayRecord | undefined;
  prefillAmount: number | undefined;
  today: string;
  expected: number;
}): number =>
  // Le champ montre ce qui est arrivé sur le compte, frais remboursés compris.
  (existing && round2(existing.amount + (existing.reimbursed ?? 0))) ??
  prefillAmount ??
  payslipForMonth(doc.payslips, savingsMonthOf(today, doc.config.paydayDay))?.extracted.netPaid ??
  expected;

/** Salaire compté : montant reçu moins les frais remboursés (jamais négatif). */
export const salaryAfterRefund = (typed: number | null, refund: number) => ({
  refundTooHigh: typed !== null && refund > typed,
  amount: typed === null ? null : round2(Math.max(0, typed - refund)),
});

/** L'écart avec la paie habituelle correspond à ces frais : la phrase le dit. */
export const refundGuessFor = (
  workAdvances: Advance[],
  kind: 'extra' | undefined,
  typed: number | null,
  expected: number,
): Advance[] => (kind === 'extra' || typed === null ? [] : advancesMatching(workAdvances, round2(typed - expected)));

/** Prime saisie : vide = 0, illisible = `null`. */
export const parseBonus = (text: string): number | null => (text.trim() === '' ? 0 : parseAmount(text));

export const bonusExceeds = (amount: number | null, bonus: number | null): boolean =>
  amount !== null && bonus !== null && bonus > amount;

/** Mois d'épargne proposés : le précédent, celui de référence, le suivant. */
export const monthOptions = (anchor: string): string[] => [-1, 0, 1].map(d => shiftMonth(anchor, d));

/** Écart entre le net payé de la fiche et la paie estimée. */
export const slipGapOf = (slipNet: number | undefined, expected: number): number | undefined =>
  slipNet !== undefined ? round2(slipNet - expected) : undefined;

/** Écart annoncé à partir de 50 centimes. */
export const isSlipGapShown = (gap: number): boolean => Math.abs(gap) >= 0.5;

/** Le montant saisi diffère du net de la fiche : « Reprendre ce montant ». */
export const differsFromSlip = (slipNet: number, typed: number): boolean => Math.abs(slipNet - typed) >= 0.005;
