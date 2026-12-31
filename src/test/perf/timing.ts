import { must } from '../../lib/must';

const ROUNDS = 7;
const median = (values: number[]): number => must([...values].sort((a, b) => a - b)[values.length >> 1], 'une mesure');

/** Durée médiane, en millisecondes. Des entrées neuves à chaque tour : rien n'est déjà rangé en mémoire. */
export const timed = <T>(prepare: () => T, run: (input: T) => unknown): number =>
  median(
    Array.from({ length: ROUNDS }, () => {
      const input = prepare();
      const start = performance.now();
      run(input);
      return performance.now() - start;
    }),
  );

export interface Measure {
  name: string;
  ms: number;
}
