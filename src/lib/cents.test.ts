// @vitest-environment node
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  atLeastZero,
  fromCents,
  isReadable,
  largest,
  minus,
  opposite,
  plus,
  proportion,
  scaled,
  shareOut,
  signedCents,
  size,
  smallest,
  toCents,
  ZERO,
} from './cents';

const euros = (max = 1_000_000_00) => fc.integer({ min: -max, max }).map(c => c / 100);

describe('centimes entiers', () => {
  it('un million de montants aléatoires : la somme est juste au centime', () => {
    // Suite pseudo-aléatoire fixe (Park et Miller) : le même essai à chaque passage.
    let seed = 20261231;
    const next = () => (seed = (seed * 48271) % 2147483647);
    let expected = 0;
    let total = ZERO;
    for (let i = 0; i < 1_000_000; i++) {
      const cents = (next() % 2_000_001) - 1_000_000;
      expected += cents;
      total = plus(total, toCents(cents / 100));
    }
    expect(fromCents(total)).toBe(expected / 100);
  });

  it('aller-retour exact, du centime au million, et jamais de « −0 »', () => {
    fc.assert(fc.property(euros(), n => fromCents(toCents(n)) === (n === 0 ? 0 : n)));
    expect([0, 0.01, -0.01, 1234567.89].map(n => fromCents(toCents(n)))).toEqual([0, 0.01, -0.01, 1234567.89]);
    expect(Object.is(fromCents(toCents(-0.001)), 0)).toBe(true);
    expect(Object.is(fromCents(opposite(ZERO)), 0)).toBe(true);
  });

  it('demi-centime : comme à la main, en plus comme en moins', () => {
    expect([1.005, 8.575, -1.005].map(n => fromCents(toCents(n)))).toEqual([1.01, 8.58, -1.01]);
  });

  it('un montant illisible reste illisible, il ne devient pas zéro', () => {
    expect(isReadable(toCents(Number.NaN))).toBe(false);
    expect(isReadable(plus(toCents(5), toCents(Number.NaN)))).toBe(false);
    expect(isReadable(toCents(5))).toBe(true);
  });

  it('au-delà de ce qu’un nombre garde exactement : refusé, pas arrondi en silence', () => {
    expect(() => toCents(1e15)).toThrow(RangeError);
  });

  it('comparer, borner, changer de signe', () => {
    const [ten, minusTwo] = [toCents(10), toCents(-2)];
    expect(fromCents(minus(ten, toCents(3.3), toCents(6.7)))).toBe(0);
    expect(fromCents(smallest(ten, minusTwo))).toBe(-2);
    expect(fromCents(largest(ten, minusTwo))).toBe(10);
    expect(fromCents(atLeastZero(minusTwo))).toBe(0);
    expect(fromCents(size(minusTwo))).toBe(2);
    expect(fromCents(signedCents({ type: 'OUT', amount: 12.34 }))).toBe(-12.34);
    expect(fromCents(signedCents({ type: 'IN', amount: 12.34 }))).toBe(12.34);
  });

  it('un taux, un nombre de mois, une proportion : au centime le plus proche', () => {
    expect(fromCents(scaled(toCents(100), 0.017))).toBe(1.7);
    expect(fromCents(scaled(toCents(102.9), 1, 12))).toBe(8.58);
    expect(proportion(toCents(300), toCents(1000), toCents(1500))).toBe(toCents(200));
  });

  it('une proportion sans réponse le dit, sans planter : total nul, négatif, ou un centime pour des millions', () => {
    const [million, cent] = [toCents(1_000_000), toCents(0.01)];
    expect(proportion(million, million, ZERO)).toBeUndefined();
    expect(proportion(million, million, toCents(-5))).toBeUndefined();
    expect(proportion(million, million, toCents(Number.NaN))).toBeUndefined();
    expect(proportion(million, opposite(million), cent)).toBeUndefined();
    expect(proportion(toCents(1e12), toCents(1e12), cent)).toBeUndefined();
    expect(proportion(toCents(1000), toCents(-500), cent)).toBe(toCents(-50_000_000));
  });
});

describe('répartir une somme', () => {
  const split = (total: number, weights: number[]) => shareOut(toCents(total), weights).map(fromCents);

  it('le centime restant va à la part la plus entamée, à égalité à la plus grosse puis à la première', () => {
    expect(split(100, [1, 1, 1])).toEqual([33.34, 33.33, 33.33]);
    expect(split(200, [1, 1, 1])).toEqual([66.67, 66.67, 66.66]);
    expect(split(0.01, [1, 3])).toEqual([0, 0.01]);
    expect(split(0.01, [1, 1])).toEqual([0.01, 0]);
    expect(split(310.45, [64, 36])).toEqual([198.69, 111.76]);
  });

  it("cinq centimes en dix parts : cinq parts d'un centime, aucune négative", () => {
    expect(
      split(
        0.05,
        Array.from({ length: 10 }, () => 1),
      ),
    ).toEqual([0.01, 0.01, 0.01, 0.01, 0.01, 0, 0, 0, 0, 0]);
  });

  it('poids nuls ou négatifs : rien pour eux ; aucun poids : rien du tout', () => {
    expect(split(10, [0, 5, -3])).toEqual([0, 10, 0]);
    expect(split(10, [0, 0])).toEqual([0, 0]);
    expect(split(10, [])).toEqual([]);
  });

  it('total exact, écart de moins d’un centime par part, même signe que le total', () => {
    fc.assert(
      fc.property(
        euros(),
        fc.array(fc.integer({ min: 0, max: 100_000 }), { minLength: 1, maxLength: 12 }),
        (total, weights) => {
          const parts = split(total, weights);
          const sum = weights.reduce((a, b) => a + b, 0);
          if (sum === 0) return parts.every(p => p === 0);
          expect(fromCents(plus(...parts.map(toCents)))).toBe(total === 0 ? 0 : total);
          parts.forEach((p, i) => {
            expect(Math.abs(p - (total * (weights[i] ?? 0)) / sum)).toBeLessThan(0.010001);
            expect(p * total).toBeGreaterThanOrEqual(0);
          });
          return true;
        },
      ),
    );
  });
});
