import { describe, expect, it } from 'vitest';
import { hasSnapshotParents, snapshotDeltas, snapshotParentalAmount, splitMonthlyRows } from './wealthRows';

const point = (totalAmount: number, ownedAmount: number) => ({ totalAmount, ownedAmount });

describe('lignes de l’écran Évolution', () => {
  it('part des parents et variations, au centime', () => {
    expect(snapshotParentalAmount(point(36_400.1, 26_900))).toBe(9500.1);
    expect(snapshotParentalAmount(point(100, 100.02))).toBe(0);
    expect(hasSnapshotParents(point(27_000, 27_000))).toBe(false);
    expect(snapshotDeltas(point(36_400, 26_900), point(35_000, 25_500))).toEqual({
      deltaTotal: 1400,
      deltaOwned: 1400,
    });
    expect(snapshotDeltas(point(35_000, 25_500), null)).toEqual({ deltaTotal: null, deltaOwned: null });
  });

  it('douze mois, puis les plus anciens par année ; rien de caché jusqu’à douze', () => {
    const rows = Array.from({ length: 30 }, (_, i) => {
      const back = 29 - i; // du plus récent (juin 2026) au plus ancien (janvier 2024)
      return { date: `${2024 + Math.floor(back / 12)}-${String((back % 12) + 1).padStart(2, '0')}-28` };
    });
    const split = splitMonthlyRows(rows);
    expect(split.recent).toHaveLength(12);
    expect(split.olderCount).toBe(18);
    expect(split.olderByYear.map(g => [g.year, g.rows.length])).toEqual([
      ['2025', 6],
      ['2024', 12],
    ]);
    expect([...split.recent, ...split.olderByYear.flatMap(g => g.rows)]).toEqual(rows);
    expect(splitMonthlyRows(rows.slice(0, 12))).toMatchObject({ olderCount: 0, olderByYear: [] });
    expect(splitMonthlyRows([])).toEqual({ recent: [], olderCount: 0, olderByYear: [] });
  });
});
