// Abonnements : coût mensuel, prochain prélèvement, rappels.
// Partie de src/lib/finance.ts (qui réexporte tout) : importez depuis '../finance'.
import { clockDate } from '../clock';
import { Subscription, Expense } from '../../types';
import { formatISODay, parseISODate, daysBetween } from '../dates';
import { round2 } from '../money';
import { isOldISODay } from '../statementDates';
import { depositsAfterWithdrawal } from './capitalTax';

// ---------------------------------------------------------------------------
// Abonnements
// ---------------------------------------------------------------------------

const FREQUENCY_MONTHS: Record<Exclude<Subscription['frequency'], 'weekly'>, number> = {
  monthly: 1,
  quarterly: 3,
  semiannual: 6,
  yearly: 12,
};

/** Ce qu'un prélèvement me coûte : ma part s'il est partagé, sinon tout. */
export const subscriptionShare = (s: Pick<Subscription, 'amount' | 'share'>): number =>
  s.share !== undefined && s.share > 0 && s.share < s.amount ? s.share : s.amount;

/** Coût mensuel équivalent d'un abonnement (ma part s'il est partagé). */
export const subscriptionMonthlyCost = (s: Pick<Subscription, 'amount' | 'frequency' | 'share'>): number =>
  s.frequency === 'weekly' ? (subscriptionShare(s) * 52) / 12 : subscriptionShare(s) / FREQUENCY_MONTHS[s.frequency];

type Dated = Pick<Subscription, 'frequency' | 'anchorDate'>;

/** Prélèvement n° `k` (0 : celui d'`anchorDate`). Mensuel le 31 → dernier jour des mois plus courts, sans dériver ensuite. */
const occurrence = (s: Dated, k: number): Date => {
  const anchor = parseISODate(s.anchorDate);
  if (s.frequency === 'weekly') return new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + k * 7);
  const y = anchor.getFullYear(),
    m = anchor.getMonth() + k * FREQUENCY_MONTHS[s.frequency];
  return new Date(y, m, Math.min(anchor.getDate(), new Date(y, m + 1, 0).getDate()));
};

/** Paiement en plusieurs fois : date du dernier prélèvement. `undefined` : sans fin. */
export const lastPaymentDate = (s: Dated & Pick<Subscription, 'payments'>): Date | undefined =>
  s.payments !== undefined && s.payments >= 1 && isOldISODay(s.anchorDate)
    ? occurrence(s, Math.floor(s.payments) - 1)
    : undefined;

/** Prélèvements d'un paiement en plusieurs fois qui restent à venir (aujourd'hui compris). */
export const remainingPayments = (s: Dated & Pick<Subscription, 'payments'>, asOf: Date): number => {
  const today = new Date(asOf.getFullYear(), asOf.getMonth(), asOf.getDate());
  return Array.from({ length: Math.floor(s.payments ?? 0) }, (_, k) => occurrence(s, k)).filter(d => d >= today).length;
};

/** Encore prélevé : actif, avec un montant, et pas fini s'il est payé en plusieurs fois. */
export const isSubscriptionRunning = (
  s: Dated & Pick<Subscription, 'active' | 'amount' | 'payments'>,
  asOf: Date,
): boolean => {
  const last = lastPaymentDate(s);
  return s.active && s.amount > 0 && (!last || last >= new Date(asOf.getFullYear(), asOf.getMonth(), asOf.getDate()));
};

/** Ce qu'il me coûtera sur les douze prochains mois (un paiement en plusieurs fois s'arrête avant). */
export const subscriptionYearCost = (s: Subscription, asOf: Date): number => {
  if (!s.payments) return subscriptionMonthlyCost(s) * 12;
  const from = new Date(asOf.getFullYear(), asOf.getMonth(), asOf.getDate());
  const to = new Date(asOf.getFullYear() + 1, asOf.getMonth(), asOf.getDate());
  const count = Array.from({ length: Math.floor(s.payments) }, (_, k) => occurrence(s, k)).filter(
    d => d >= from && d < to,
  ).length;
  return subscriptionShare(s) * count;
};

/**
 * Prochain prélèvement à partir de `from` (inclus), déduit d'une date de prélèvement connue.
 * Ne regarde pas la fin d'un paiement en plusieurs fois : voir isSubscriptionRunning.
 * `undefined` : date de prélèvement illisible, rien à annoncer.
 */
export const nextSubscriptionDate = (s: Dated, from: Date = clockDate()): Date | undefined => {
  if (!isOldISODay(s.anchorDate)) return undefined;
  const anchor = parseISODate(s.anchorDate);
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  if (anchor >= start) return anchor;
  if (s.frequency === 'weekly') return occurrence(s, Math.ceil(daysBetween(anchor, start) / 7));
  const step = FREQUENCY_MONTHS[s.frequency];
  const monthsApart = (start.getFullYear() - anchor.getFullYear()) * 12 + start.getMonth() - anchor.getMonth();
  // Le prélèvement de ce mois-là, ou le suivant : deux essais suffisent, jamais une boucle sans fin.
  const k = Math.max(0, Math.floor(monthsApart / step));
  return [occurrence(s, k), occurrence(s, k + 1)].find(d => d >= start);
};

/** Préavis le plus long accepté : dix ans, bien au-delà d'un contrat réel. */
export const MAX_NOTICE_DAYS = 3650;

export interface CancelDeadline {
  /** Dernier jour pour résilier, 'YYYY-MM-DD' : jamais avant aujourd'hui. */
  by: string;
  /** Prochain prélèvement, quand il est trop tard pour l'éviter. */
  missed?: string;
}

/**
 * Dernier jour utile pour résilier : le premier prélèvement que le préavis permet encore d'éviter,
 * moins ce préavis. `undefined` : rien à annoncer (mensuel, ou sans préavis noté).
 */
export const cancelDeadline = (s: Dated & Pick<Subscription, 'noticeDays'>, asOf: Date): CancelDeadline | undefined => {
  const notice = s.noticeDays;
  if (isMonthlyCharge(s) || notice === undefined || !Number.isInteger(notice) || notice < 1 || notice > MAX_NOTICE_DAYS)
    return undefined;
  const next = nextSubscriptionDate(s, asOf);
  const charge = nextSubscriptionDate(s, new Date(asOf.getFullYear(), asOf.getMonth(), asOf.getDate() + notice));
  if (!next || !charge) return undefined;
  return {
    by: formatISODay(new Date(charge.getFullYear(), charge.getMonth(), charge.getDate() - notice)),
    ...(charge > next ? { missed: formatISODay(next) } : {}),
  };
};

/** Seuil à partir duquel on prévient une semaine avant, au lieu de la veille. */
export const SUBSCRIPTION_BIG_AMOUNT = 100;
export const subscriptionLeadDays = (amount: number) => (amount >= SUBSCRIPTION_BIG_AMOUNT ? 7 : 1);

export interface DueSubscription {
  subscription: Subscription;
  dueDate: string; // 'YYYY-MM-DD'
  daysUntil: number; // 1..leadDays
}

/**
 * Abonnements à annoncer aujourd'hui : prélèvement dans 1 à 7 jours pour les montants
 * d'au moins 100 €, uniquement la veille sinon.
 */
export const findDueSubscriptions = (subs: Subscription[], asOfDate: Date = clockDate()): DueSubscription[] => {
  const today = new Date(asOfDate.getFullYear(), asOfDate.getMonth(), asOfDate.getDate());
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  return subs
    .filter(s => isSubscriptionRunning(s, tomorrow))
    .flatMap(s => {
      const next = nextSubscriptionDate(s, tomorrow);
      if (!next) return [];
      const daysUntil = Math.round(daysBetween(today, next));
      return daysUntil >= 1 && daysUntil <= subscriptionLeadDays(s.amount)
        ? [{ subscription: s, dueDate: formatISODay(next), daysUntil }]
        : [];
    });
};

/**
 * Versements cumulés après un mouvement d'argent réel (versement si `flowAmount` > 0,
 * retrait sinon). Inchangés (undefined) si le compte ne les suit pas.
 */
export const depositsAfterCashFlow = (
  account: { totalDeposits?: number; totalAmount: number },
  flowAmount: number,
): number | undefined => {
  if (account.totalDeposits === undefined) return undefined;
  const next =
    flowAmount >= 0
      ? account.totalDeposits + flowAmount
      : depositsAfterWithdrawal(account.totalDeposits, account.totalAmount, -flowAmount);
  return round2(next);
};

/** Seuls ces abonnements reviennent chaque mois : les autres ne font que déclencher un rappel. */
export const isMonthlyCharge = (s: Pick<Subscription, 'frequency'>) =>
  s.frequency === 'monthly' || s.frequency === 'weekly';

/**
 * Abonnements mensuels (et hebdomadaires, ramenés au mois) vus comme des charges fixes.
 * Partagés : ma part. Payés en plusieurs fois : jusqu'au dernier prélèvement seulement.
 * Les trimestriels, semestriels et annuels n'y figurent PAS : ils sont payés quand ils
 * tombent, l'app se contente de prévenir avant. Identifiants préfixés `sub:` : jamais
 * confondus avec une charge saisie.
 */
export const subscriptionsAsExpenses = (subs: Subscription[], asOf: Date = clockDate()): Expense[] =>
  subs
    .filter(s => isSubscriptionRunning(s, asOf) && isMonthlyCharge(s))
    .map(s => ({
      id: `sub:${s.id}`,
      name: s.name,
      amount: Math.round(subscriptionMonthlyCost(s) * 100) / 100,
      paymentMethod: s.debitAccount || undefined,
    }));

/** Charges fixes mensuelles : charges saisies + abonnements actifs. */
export const totalFixedCharges = (expenses: Expense[], subs: Subscription[] = []): number =>
  expenses.reduce((sum, e) => sum + e.amount, 0) + subscriptionsAsExpenses(subs).reduce((sum, e) => sum + e.amount, 0);
