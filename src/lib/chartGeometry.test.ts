import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { endLabelTops, signedBars } from './chartGeometry';

describe('barres autour de zéro (AUDIT-UI-12)', () => {
  it('un retrait descend sous la ligne de zéro, un mois d’épargne monte au-dessus', () => {
    const { zero, bars, target } = signedBars([30, -15, 0], 15);
    expect(zero).toBeCloseTo(66.67, 1);
    expect(bars[0]).toMatchObject({ top: 0, down: false });
    expect(bars[1]).toMatchObject({ top: zero, down: true });
    expect(bars[1]!.height).toBeCloseTo(33.33, 1);
    expect(bars[2]!.height).toBe(0);
    expect(target).toBeCloseTo(33.33, 1);
  });

  it('série vide, un seul mois, que des zéros, que des retraits', () => {
    expect(signedBars([], null)).toEqual({ zero: 100, target: null, bars: [] });
    expect(signedBars([25], null)).toEqual({ zero: 100, target: null, bars: [{ top: 0, height: 100, down: false }] });
    expect(signedBars([0, 0], null).bars).toEqual([
      { top: 100, height: 0, down: false },
      { top: 100, height: 0, down: false },
    ]);
    expect(signedBars([-20], null)).toEqual({ zero: 0, target: null, bars: [{ top: 0, height: 100, down: true }] });
  });

  it('jamais hors du cadre ni du mauvais côté de zéro, quels que soient les taux', () => {
    const rate = fc.double({ min: -500, max: 500, noNaN: true });
    fc.assert(
      fc.property(
        fc.array(rate, { maxLength: 12 }),
        fc.option(fc.double({ min: 0, max: 200, noNaN: true })),
        (rates, target) => {
          const { zero, bars } = signedBars(rates, target);
          for (const b of bars) {
            expect(b.top).toBeGreaterThanOrEqual(-1e-6);
            expect(b.top + b.height).toBeLessThanOrEqual(100 + 1e-6);
            if (b.height > 0) expect(b.down ? b.top : b.top + b.height).toBeCloseTo(zero, 6);
          }
        },
      ),
    );
  });
});

describe('étiquettes au bout des courbes (AUDIT-UI-13)', () => {
  it('à leur hauteur quand il y a la place, écartées sinon', () => {
    expect(endLabelTops([30_000, 10_000], 40_000, 12)).toEqual([25, 75]);
    const [total, owned] = endLabelTops([27_000, 26_900], 40_000, 12);
    expect(owned! - total!).toBeGreaterThanOrEqual(12 - 1e-6);
  });

  it('deux valeurs au plus haut ou à zéro : dans le cadre, sans se toucher', () => {
    const value = fc.double({ min: 0, max: 1000, noNaN: true });
    fc.assert(
      fc.property(fc.array(value, { maxLength: 3 }), values => {
        const tops = [...endLabelTops(values, 1000, 15)].sort((a, b) => a - b);
        tops.forEach((t, i) => {
          expect(t).toBeGreaterThanOrEqual(15 - 1e-6);
          expect(t).toBeLessThanOrEqual(100 + 1e-6);
          if (i > 0) expect(t - tops[i - 1]!).toBeGreaterThanOrEqual(15 - 1e-6);
        });
      }),
    );
    expect(endLabelTops([], 1000, 15)).toEqual([]);
    expect(endLabelTops([0], 0, 15)).toEqual([100]);
  });
});
