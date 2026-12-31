// Abonnement partagé (ma part) et paiement en plusieurs fois : budget, agenda, rappels, coût sur un an.
import { describe, it, expect } from 'vitest';
import type { Subscription } from '../../types';
import {
  findDueSubscriptions,
  isSubscriptionRunning,
  lastPaymentDate,
  remainingPayments,
  subscriptionMonthlyCost,
  subscriptionYearCost,
  subscriptionsAsExpenses,
  totalFixedCharges,
} from '../finance';
import { formatISODay } from '../dates';
import { buildAgenda } from '../agenda';
import { upcomingDebits } from '../homeAgenda';
import { reviewSubscriptions } from '../subscriptionReview';
import { emptyData } from '../schema';

const sub = (over: Partial<Subscription> = {}): Subscription => ({
  id: 's',
  name: 'Loyer',
  amount: 1050,
  debitAccount: '',
  frequency: 'monthly',
  anchorDate: '2026-12-05',
  active: true,
  ...over,
});
const phone = sub({ id: 'tel', name: 'Téléphone', amount: 62, anchorDate: '2026-12-31', payments: 4 });
const day = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};

describe('abonnement partagé', () => {
  const rent = sub({ share: 350 });
  it('le budget compte ma part ; l’agenda et le rappel, le prélèvement entier', () => {
    expect(subscriptionMonthlyCost(rent)).toBe(350);
    expect(totalFixedCharges([], [rent])).toBe(350);
    expect(subscriptionYearCost(rent, day('2026-12-24'))).toBe(4200);
    expect(reviewSubscriptions([rent], 2000, day('2026-12-24'))[0].yearly).toBe(4200);
    expect(findDueSubscriptions([rent], day('2026-12-29'))[0]).toMatchObject({
      dueDate: '2027-01-05',
      subscription: { amount: 1050 },
    });
    const { events } = buildAgenda({ ...emptyData(), subscriptions: [rent] }, day('2026-12-24'));
    expect(events.find(e => e.kind === 'subscription')).toMatchObject({ date: '2027-01-05', amount: 1050 });
  });
  it('une part absurde (nulle, ou plus grande que le montant) est ignorée', () => {
    expect(subscriptionMonthlyCost(sub({ share: 0 }))).toBe(1050);
    expect(subscriptionMonthlyCost(sub({ share: 2000 }))).toBe(1050);
  });
});

describe('paiement en plusieurs fois', () => {
  it('le 31 : dernier jour des mois plus courts, sans dériver ; ce qui reste, jour du prélèvement compris', () => {
    expect(formatISODay(lastPaymentDate(phone)!)).toBe('2027-03-31');
    expect(
      ['2026-12-31', '2027-01-01', '2027-02-28', '2027-03-01', '2027-03-31', '2027-04-01'].map(d =>
        remainingPayments(phone, day(d)),
      ),
    ).toEqual([4, 3, 2, 1, 1, 0]);
    expect(lastPaymentDate(sub())).toBeUndefined();
  });
  it('sort du budget, de l’agenda et des rappels après le dernier', () => {
    expect(isSubscriptionRunning(phone, day('2027-03-31'))).toBe(true);
    expect(isSubscriptionRunning(phone, day('2027-04-01'))).toBe(false);
    expect(subscriptionsAsExpenses([phone], day('2027-03-31'))).toHaveLength(1);
    expect(subscriptionsAsExpenses([phone], day('2027-04-01'))).toHaveLength(0);
    expect(findDueSubscriptions([phone], day('2027-03-30'))).toHaveLength(1);
    expect(findDueSubscriptions([phone], day('2027-04-29'))).toHaveLength(0);
    expect(upcomingDebits([phone], day('2027-04-25'))).toHaveLength(0);
    const dates = buildAgenda({ ...emptyData(), subscriptions: [phone] }, day('2027-03-01'))
      .events.filter(e => e.kind === 'subscription')
      .map(e => e.date);
    expect(dates).toEqual(['2027-03-31']);
  });
  it('coût sur un an : ce qui reste à payer, pas douze mois ; rien à revoir tous les six mois', () => {
    expect(subscriptionYearCost(phone, day('2027-02-01'))).toBe(124);
    expect(reviewSubscriptions([phone, sub()], 2000, day('2027-01-05')).map(r => r.sub.id)).toEqual(['s']);
  });
});
