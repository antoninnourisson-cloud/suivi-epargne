// Mouvements d'un compte rangés par date, une fois pour toutes. Les bilans posent la même question pour
// des dizaines de périodes (« combien entre telle et telle paie ? ») : sans ce rangement, chacune relit
// tous les mouvements, et l'écran se fige quand il y en a des milliers.
//
// Valable parce qu'une liste de l'état n'est jamais modifiée en place : un ajout crée une nouvelle liste,
// et seul le compte touché est rangé de nouveau.
import type { AccountMovement } from '../types';
import { compareText } from './compareText';

type Movements = readonly AccountMovement[];
interface Index {
  /** Longueur au moment du rangement : une liste encore en construction se range de nouveau. */
  length: number;
  byDate: Movements;
  withPay: Movements;
}
const indexes = new WeakMap<Movements, Index>();

const indexOf = (movements: Movements): Index => {
  const known = indexes.get(movements);
  if (known?.length === movements.length) return known;
  const index: Index = {
    length: movements.length,
    byDate: [...movements].sort((a, b) => compareText(a.date, b.date)),
    withPay: movements.filter(m => m.payId),
  };
  indexes.set(movements, index);
  return index;
};

/** Combien de mouvements sont datés d'avant `day`, ou jusqu'à lui `included` (recherche par moitiés). */
const countBefore = (sorted: Movements, day: string, included = false): number => {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    const m = sorted[middle];
    if (m && (m.date < day || (included && m.date === day))) low = middle + 1;
    else high = middle;
  }
  return low;
};

/** Du plus ancien au plus récent ; le même jour, dans l'ordre d'enregistrement. */
export const movementsByDate = (movements: Movements): Movements => indexOf(movements).byDate;

/** Mouvements du jour `from`, compris, au jour `to`, exclu. */
export const movementsBetween = (movements: Movements, from: string, to: string): Movements => {
  const sorted = movementsByDate(movements);
  return sorted.slice(countBefore(sorted, from), countBefore(sorted, to));
};

/** Mouvements d'après le jour `after`, exclu, jusqu'au jour `upTo`, compris. */
export const movementsSince = (movements: Movements, after: string, upTo: string): Movements => {
  const sorted = movementsByDate(movements);
  return sorted.slice(countBefore(sorted, after, true), countBefore(sorted, upTo, true));
};

/** Mouvements d'après le jour `after`, exclu, même à venir. */
export const movementsAfter = (movements: Movements, after: string): Movements => {
  const sorted = movementsByDate(movements);
  return sorted.slice(countBefore(sorted, after, true));
};

/** Mouvements faits au titre d'une paie : ils comptent dans son mois d'épargne, quelle que soit leur date. */
export const movementsWithPay = (movements: Movements): Movements => indexOf(movements).withPay;
