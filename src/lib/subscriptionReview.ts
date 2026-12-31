// Revue des abonnements : coût par an, hausses de prix, préavis. Fonction pure, testée.
import type { Subscription } from '../types';
import { clockDate } from './clock';
import { parseISODate } from './dates';
import { cancelDeadline, subscriptionMonthlyCost, type CancelDeadline } from './finance';

export interface SubscriptionReviewRow {
  sub: Subscription;
  yearly: number;
  shareOfPay?: number; // % de la paie mensuelle
  priceIncrease?: { from: number; to: number; date: string };
  reviewDue: boolean; // pas confirmé « toujours utile » depuis 6 mois
  cancel?: CancelDeadline; // préavis noté : dernier jour pour résilier
}

const REVIEW_EVERY_DAYS = 182;

export const reviewSubscriptions = (
  subs: Subscription[],
  monthlyPay: number,
  asOf: Date = clockDate(),
): SubscriptionReviewRow[] => {
  // Un paiement en plusieurs fois s'arrête tout seul : rien à revoir.
  return subs
    .filter(s => s.active && s.amount > 0 && !s.payments)
    .map(s => {
      const yearly = subscriptionMonthlyCost(s) * 12;
      const hist = s.priceHistory || [];
      const last = hist[hist.length - 1];
      const priceIncrease =
        last && last.amount < s.amount ? { from: last.amount, to: s.amount, date: last.date } : undefined;
      const reviewedAt = s.reviewedAt ? parseISODate(s.reviewedAt) : undefined;
      const reviewDue = !reviewedAt || (asOf.getTime() - reviewedAt.getTime()) / 86_400_000 >= REVIEW_EVERY_DAYS;
      return {
        sub: s,
        yearly,
        shareOfPay: monthlyPay > 0 ? (subscriptionMonthlyCost(s) / monthlyPay) * 100 : undefined,
        priceIncrease,
        reviewDue,
        cancel: cancelDeadline(s, asOf),
      };
    })
    .sort((a, b) => b.yearly - a.yearly);
};
