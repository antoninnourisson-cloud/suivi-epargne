// Une seule écriture des montants (lot 3.3) : signe de la valeur écrite, colonnes, restes et progressions.
import { describe, expect, it } from 'vitest';
import {
  approxEUR,
  columnDecimals,
  formatEUR,
  formatNumber,
  formatRate,
  formatSignedEUR,
  progressPct,
  shownSign,
} from './format';
import { wholeShares } from './homeSeries';

const norm = (s: string) => s.replace(/\s/g, ' ');

describe('signe d’un montant : celui de la valeur écrite', () => {
  it.each([
    // montant, à l'euro, au centime si besoin, signé à l'euro, signé au centime
    [0.004, '0 €', '0 €', '0 €', '0 €'],
    [-0.004, '0 €', '0 €', '0 €', '0 €'],
    [0.4, '0 €', '0,40 €', '0 €', '+0,40 €'],
    [-0.4, '0 €', '−0,40 €', '0 €', '−0,40 €'],
    [0.99, '1 €', '0,99 €', '+1 €', '+0,99 €'],
    [-0.99, '−1 €', '−0,99 €', '−1 €', '−0,99 €'],
    [0, '0 €', '0 €', '0 €', '0 €'],
    [-0, '0 €', '0 €', '0 €', '0 €'],
    [1234567.89, '1 234 568 €', '1 234 567,89 €', '+1 234 568 €', '+1 234 567,89 €'],
    [-1234567.89, '−1 234 568 €', '−1 234 567,89 €', '−1 234 568 €', '−1 234 567,89 €'],
  ])('%d', (n, whole, cents, signedWhole, signedCents) => {
    expect(norm(formatEUR(n, 0))).toBe(whole);
    expect(norm(formatEUR(n))).toBe(cents);
    expect(norm(formatSignedEUR(n, 0))).toBe(signedWhole);
    expect(norm(formatSignedEUR(n))).toBe(signedCents);
  });

  it('une valeur illisible n’a pas de sens, et s’écrit « — »', () => {
    expect(shownSign(Number.NaN)).toBe(0);
    expect(formatSignedEUR(Number.NaN)).toBe('—');
  });

  it('un nombre ou un taux arrondi à zéro perd son signe ; un taux négatif porte le vrai signe moins', () => {
    expect(formatNumber(-0.04, 1)).toBe('0');
    expect(formatNumber(-0.06, 1)).toBe('-0,1');
    expect(formatRate(-0.001)).toBe('0\u00A0%');
    expect(formatRate(-1.25)).toBe('−1,25\u00A0%');
  });
});

describe('ce qui reste avant un objectif', () => {
  it('ne dit jamais « 0 € » tant qu’il manque quelque chose', () => {
    expect(norm(approxEUR(0.4))).toBe('0,40 €');
    expect(norm(approxEUR(12.4))).toBe('12 €');
    expect(norm(approxEUR(0))).toBe('0 €');
  });

  it('100 % seulement une fois le seuil atteint', () => {
    expect([0, 0.58, 0.999, 0.99999999, 1, 1.4, -0.2].map(progressPct)).toEqual([0, 58, 99, 99, 100, 100, 0]);
    // 0,57 × 100 vaut 56,99999999999999 en binaire.
    expect(progressPct(0.57)).toBe(57);
  });
});

describe('colonnes et parts', () => {
  it('des centimes partout dès qu’un montant en a, sinon nulle part', () => {
    expect(columnDecimals([10, 20.5, null])).toBe(2);
    expect(columnDecimals([10, 20, undefined, Number.NaN])).toBe('auto');
    expect(columnDecimals([])).toBe('auto');
  });

  it('les parts écrites totalisent 100', () => {
    expect(wholeShares([1, 1, 1])).toEqual([34, 33, 33]);
    expect(wholeShares([995, 5])).toEqual([100, 0]);
    expect(wholeShares([0, 0])).toEqual([0, 0]);
    expect(wholeShares([-50, 30, 70])).toEqual([0, 30, 70]);
    for (const xs of [
      [12.34, 56.78, 90.12],
      [1, 2, 3, 4, 5, 6, 7],
      [0.01, 99999.99],
    ])
      expect(wholeShares(xs).reduce((a, b) => a + b, 0)).toBe(100);
  });
});
