// Propriétés du plan de placement (fast-check) :
// - les parts d'un versement font le total au centime près (plan automatique ET répartition
//   personnalisée), sans part négative ni NaN ;
// - un versement de 0 € ne place rien ;
// - aucun compte ne reçoit plus que la place qui lui reste, au centime près (plan automatique ET
//   répartition personnalisée).
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { AccountType, SavingsAccount } from '../../types';
import { DEFAULT_FISCAL_CONFIG } from '../../constants';
import { depositRoom, legalCeiling, PEA_DEPOSIT_CEILING } from './ceilings';
import { computePlacementStrategy, PlacementStep } from './placement';

const RUNS = { numRuns: 150 };

const cents = (max: number) => fc.integer({ min: 0, max: max * 100 }).map(c => c / 100);
const TYPES = [
  AccountType.LEP,
  AccountType.LIVRET_A,
  AccountType.LDDS,
  AccountType.CEL,
  AccountType.LIVRET_BANCAIRE,
  AccountType.ASSURANCE_VIE,
  AccountType.PEA,
  AccountType.PEE,
  AccountType.COMPTE_COURANT,
  AccountType.CRYPTO,
];

const accounts = fc
  .array(
    fc.record({
      type: fc.constantFrom(...TYPES),
      totalAmount: cents(40_000),
      rate: fc.integer({ min: 0, max: 80 }).map(n => n / 20),
      ceiling: fc.option(fc.integer({ min: 100, max: 40_000 }), { nil: undefined }),
    }),
    { maxLength: 6 },
  )
  .map((rows): SavingsAccount[] =>
    rows.map((r, i) => ({
      id: `a${i}`,
      name: `Compte ${i}`,
      institution: 'Banque',
      type: r.type,
      totalAmount: r.totalAmount,
      ownedAmount: r.totalAmount,
      parentalCapital: 0,
      interestRate: r.rate,
      ceiling: r.ceiling,
      movements: [],
    })),
  );

// Au moins 10 € : une part de 1 % reste au-dessus du demi-centime ignoré par le calcul.
const total = fc.integer({ min: 1000, max: 8_000_000 }).map(c => c / 100);
const placed = (steps: PlacementStep[]) =>
  steps.filter(s => !s.infoOnly).reduce((sum, s) => sum + Math.round(s.fillAmount * 100), 0);

describe('plan de placement : propriétés', () => {
  it("plan automatique : les parts font le total au centime, aucune n'est négative", () => {
    fc.assert(
      fc.property(total, accounts, (amount, accs) => {
        const steps = computePlacementStrategy(amount, accs, DEFAULT_FISCAL_CONFIG);
        for (const s of steps) {
          expect(Number.isFinite(s.fillAmount)).toBe(true);
          expect(s.fillAmount).toBeGreaterThanOrEqual(0);
        }
        expect(placed(steps)).toBe(Math.round(amount * 100));
      }),
      RUNS,
    );
  });

  it('répartition personnalisée : les parts font aussi le total au centime', () => {
    const withSplit = accounts
      .filter(a => a.length > 0)
      .chain(accs =>
        fc
          .array(
            fc.record({ index: fc.integer({ min: 0, max: accs.length - 1 }), pct: fc.integer({ min: 1, max: 100 }) }),
            { minLength: 1, maxLength: 4 },
          )
          .map(rows => ({ accs, split: rows.map(r => ({ accountId: accs[r.index].id, pct: r.pct })) })),
      );
    fc.assert(
      fc.property(total, withSplit, (amount, { accs, split }) => {
        const steps = computePlacementStrategy(amount, accs, DEFAULT_FISCAL_CONFIG, split);
        for (const s of steps) expect(s.fillAmount).toBeGreaterThanOrEqual(0);
        expect(placed(steps)).toBe(Math.round(amount * 100));
      }),
      RUNS,
    );
  });

  it('un versement de 0 € ne place rien', () => {
    fc.assert(
      fc.property(accounts, accs => {
        expect(placed(computePlacementStrategy(0, accs, DEFAULT_FISCAL_CONFIG))).toBe(0);
      }),
      RUNS,
    );
  });

  it('aucun compte ne reçoit un centime de plus que sa place, plan automatique et répartition', () => {
    // Comptes tirés près de leur plafond : c'est là que l'écart d'arrondi débordait.
    const nearLimit = fc.array(
      fc.record({
        type: fc.constantFrom(
          AccountType.LEP,
          AccountType.LIVRET_A,
          AccountType.LDDS,
          AccountType.CEL,
          AccountType.PEL,
          AccountType.PEA,
          AccountType.ASSURANCE_VIE,
        ),
        left: fc.integer({ min: -5_000, max: 60_000 }),
        pct: fc.integer({ min: 1, max: 100 }),
        rate: fc.integer({ min: 0, max: 60 }).map(n => n / 20),
      }),
      { minLength: 1, maxLength: 6 },
    );
    fc.assert(
      fc.property(total, nearLimit, (amount, rows) => {
        const accs = rows.map((r, i): SavingsAccount => {
          const limit =
            r.type === AccountType.PEA ? PEA_DEPOSIT_CEILING : legalCeiling(r.type, DEFAULT_FISCAL_CONFIG) || 50_000;
          const totalAmount = Math.round(limit * 100 - r.left) / 100;
          return {
            id: `a${i}`,
            name: `Compte ${i}`,
            institution: 'Banque',
            type: r.type,
            totalAmount,
            ownedAmount: totalAmount,
            parentalCapital: 0,
            interestRate: r.rate,
            movements: [],
            totalDeposits: r.type === AccountType.PEA ? totalAmount : undefined,
          };
        });
        const split = accs.map((a, i) => ({ accountId: a.id, pct: rows[i].pct }));
        for (const steps of [
          computePlacementStrategy(amount, accs, DEFAULT_FISCAL_CONFIG),
          computePlacementStrategy(amount, accs, DEFAULT_FISCAL_CONFIG, split),
        ]) {
          expect(placed(steps)).toBe(Math.round(amount * 100));
          for (const s of steps.filter(x => !x.infoOnly && x.accountId)) {
            const room = depositRoom(
              accs.find(a => a.id === s.accountId)!,
              DEFAULT_FISCAL_CONFIG,
            );
            if (Number.isFinite(room))
              expect(Math.round(s.fillAmount * 100)).toBeLessThanOrEqual(Math.round(room * 100));
          }
        }
      }),
      { numRuns: 3000 },
    );
  });
});
