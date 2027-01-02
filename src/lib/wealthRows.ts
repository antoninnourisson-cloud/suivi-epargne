// Lignes de l'écran Évolution : la part des parents d'un relevé, les variations d'un mois à l'autre, et
// les douze derniers mois d'abord, les plus anciens rangés par année.
import type { PortfolioSnapshot } from '../types';
import { round2 } from './money';

type Point = Pick<PortfolioSnapshot, 'totalAmount' | 'ownedAmount'>;

/** Ce qui est à vos parents dans un relevé (jamais négatif). */
export const snapshotParentalAmount = (s: Point): number => round2(Math.max(0, s.totalAmount - s.ownedAmount));

/** Un relevé porte-t-il de l'argent des parents ? Un écart d'arrondi n'en est pas. */
export const hasSnapshotParents = (s: Point): boolean => s.totalAmount - s.ownedAmount > 0.5;

/** Variation depuis le relevé d'avant ; rien pour le premier. */
export const snapshotDeltas = (
  curr: Point,
  prev: Point | null,
): { deltaTotal: number | null; deltaOwned: number | null } => ({
  deltaTotal: prev && round2(curr.totalAmount - prev.totalAmount),
  deltaOwned: prev && round2(curr.ownedAmount - prev.ownedAmount),
});

const RECENT_MONTHS = 12;

/** Du plus récent au plus ancien : douze mois, puis le reste groupé par année. */
export const splitMonthlyRows = <T extends { date: string }>(rows: readonly T[]) => {
  const older = rows.slice(RECENT_MONTHS);
  const years = [...new Set(older.map(r => r.date.slice(0, 4)))];
  return {
    recent: rows.slice(0, RECENT_MONTHS),
    olderCount: older.length,
    olderByYear: years.map(year => ({ year, rows: older.filter(r => r.date.startsWith(year)) })),
  };
};
