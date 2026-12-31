// Argent des parents gardé : il devient le vôtre sans être une hausse d'épargne, ni un versement prévu.
import { describe, expect, it } from 'vitest';
import type { AccountMovement, RecurringMovement } from '../../types';
import { findDueRecurring } from './savings';
import { ownedGrowthPct } from './balanceAt';

const move = (over: Partial<AccountMovement>): AccountMovement => ({
  id: `m${over.date}${over.kind ?? ''}`,
  date: '2027-01-10',
  amount: 100,
  label: 'x',
  type: 'IN',
  ...over,
});
/** Leur part sort, la vôtre monte d'autant (lib/commands/restitution). */
const kept = (date: string, amount: number) => [
  move({ date, amount, type: 'OUT', kind: 'parental', tag: 'kept' }),
  move({ date, amount, type: 'IN', kind: 'adjustment', tag: 'kept' }),
];

describe('hausse de votre épargne', () => {
  it('argent gardé pendant la période : hors de la hausse ; avant ou après : sans effet', () => {
    // 1 000 € au départ, 50 € versés, 500 € gardés : + 5 %, pas + 55 %.
    const during = [
      { ownedAmount: 1550, movements: [...kept('2027-01-15', 500), move({ date: '2027-01-20', amount: 50 })] },
    ];
    expect(ownedGrowthPct(during, '2026-12-31', '2027-01-31')).toBeCloseTo(5, 6);
    expect(
      ownedGrowthPct(
        [{ ownedAmount: 1550, movements: [...kept('2027-02-03', 500), move({ date: '2027-01-20', amount: 50 })] }],
        '2026-12-31',
        '2027-01-31',
      ),
    ).toBeCloseTo(5, 6);
    // Gardé le jour de départ (exclu) : déjà dans les 1 500 € du début.
    expect(
      ownedGrowthPct(
        [{ ownedAmount: 1575, movements: [...kept('2026-12-31', 500), move({ date: '2027-01-20', amount: 75 })] }],
        '2026-12-31',
        '2027-01-31',
      ),
    ).toBeCloseTo(5, 6);
    expect(ownedGrowthPct([{ ownedAmount: 500, movements: kept('2027-01-15', 500) }], '2026-12-31', '2027-01-31')).toBe(
      0,
    );
  });
});

describe('versements prévus', () => {
  it('argent gardé du même montant, le même mois : le versement prévu reste à faire', () => {
    const recurring: RecurringMovement = {
      id: 'r',
      accountId: 'a',
      amount: 500,
      type: 'IN',
      label: 'Épargne',
      dayOfMonth: 5,
      active: true,
    };
    const due = (movements: AccountMovement[]) =>
      findDueRecurring([recurring], [{ id: 'a', movements }], new Date(2027, 0, 20)).length;
    expect(due(kept('2027-01-15', 500))).toBe(1);
    expect(due([move({ amount: 500 })])).toBe(0);
  });
});
