import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isRoundEuros, round2, roundTo, signedAmount, sumEuros } from './money';

describe('sumEuros', () => {
  it("somme exacte en centimes, même là où l'addition directe dérive", () => {
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(sumEuros([0.1, 0.2])).toBe(0.3);
    expect(sumEuros(Array.from({ length: 10_000 }, () => 0.01))).toBe(100);
    expect(sumEuros([1234567.89, -0.01, 0, 0.02])).toBe(1234567.9);
    expect(sumEuros([])).toBe(0);
  });
});

describe('round2', () => {
  it('rounds half-cents away from zero, symmetrically', () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(-1.005)).toBe(-1.01);
    expect(round2(1234.565)).toBe(1234.57);
    expect(round2(10.005)).toBe(10.01);
    expect(round2(2.675)).toBe(2.68);
    expect(round2(1.004)).toBe(1);
    expect(round2(-1.004)).toBe(-1);
  });

  it('cleans floating-point sums without moving exact amounts', () => {
    expect(round2(1234.56 + 100.1)).toBe(1334.66);
    expect(round2(0.1 + 0.2)).toBe(0.3);
    expect(round2(19.99)).toBe(19.99);
    expect(round2(1e9 + 0.01)).toBe(1e9 + 0.01);
    expect(round2(42)).toBe(42);
  });

  it('never returns a negative zero, and leaves non-finite values alone', () => {
    expect(Object.is(round2(-0.001), 0)).toBe(true);
    expect(Object.is(round2(-0), 0)).toBe(true);
    expect(round2(Number.NaN)).toBeNaN();
    expect(round2(Infinity)).toBe(Infinity);
  });
});

describe('raccourci de roundTo', () => {
  // Le calcul d'origine, sans raccourci : seul juge.
  const slow = (n: number, decimals: number) => {
    const factor = 10 ** decimals;
    const units = Math.round(Number((Math.abs(n) * factor).toPrecision(15)));
    return units === 0 ? 0 : (Math.sign(n) * units) / factor;
  };
  it('donne toujours le même nombre que le calcul complet', () => {
    const amount = fc.oneof(
      fc.double({ noNaN: true, min: -1e15, max: 1e15 }),
      fc.integer({ min: -1e9, max: 1e9 }).map(n => n / 1000), // demi-centimes compris
      fc.integer({ min: -1e13, max: 1e13 }).map(n => n / 8),
    );
    fc.assert(
      fc.property(amount, fc.integer({ min: 0, max: 4 }), (n, decimals) => {
        expect(roundTo(n, decimals)).toBe(slow(n, decimals));
      }),
      { numRuns: 5000 },
    );
  });
});

describe('signedAmount', () => {
  it('is positive for money in, negative for money out', () => {
    expect(signedAmount({ type: 'IN', amount: 5 })).toBe(5);
    expect(signedAmount({ type: 'OUT', amount: 5 })).toBe(-5);
  });
});

describe('autres précisions', () => {
  it('arrondit à la décimale demandée, les demis vers le haut', () => {
    expect([roundTo(2.345, 2), roundTo(1.25, 1), roundTo(2.5, 0), roundTo(0.00005, 4)]).toEqual([2.35, 1.3, 3, 0.0001]);
  });
  it('un montant sans centimes, au bruit de calcul près', () => {
    expect([250, 250.001, 0, -40].map(isRoundEuros)).toEqual([true, true, true, true]);
    expect([250.5, 0.01, 250.005].map(isRoundEuros)).toEqual([false, false, false]);
  });
});
