import { must } from './must';

/** Valeur du milieu, moins sensible qu'une moyenne à un mois exceptionnel. Au moins une valeur. */
export const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const high = must(sorted[mid], 'une valeur à la médiane');
  return sorted.length % 2 ? high : (must(sorted[mid - 1], 'la valeur sous la médiane') + high) / 2;
};
