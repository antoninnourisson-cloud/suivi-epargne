const ROUNDS = 15;

/**
 * Durée la plus courte, en millisecondes. Une autre tâche de la machine ne peut qu'allonger un essai, jamais le
 * raccourcir : le plus court est le plus juste, et un geste devenu lent l'est à tous. Des entrées neuves à
 * chaque tour : rien n'est déjà rangé en mémoire.
 */
export const timed = <T>(prepare: () => T, run: (input: T) => unknown): number =>
  Math.min(
    ...Array.from({ length: ROUNDS }, () => {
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
