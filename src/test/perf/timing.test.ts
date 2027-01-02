import { afterEach, describe, expect, it, vi } from 'vitest';
import { timed } from './timing';

/** Une horloge qui avance de la durée voulue pendant chaque essai (en boucle). */
const rounds = (...durations: number[]) => {
  let now = 0;
  let round = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  return () => {
    now += durations[round++ % durations.length];
  };
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('chronomètre du budget de temps', () => {
  it('une machine occupée la plupart du temps ne fait pas passer un geste rapide pour lent', () => {
    // Le 2 janvier 2027, GitHub a compté 9,0 ms au lieu de 3,8 : la remise en ligne a été refusée.
    expect(timed(() => null, rounds(9, 3.8, 9.5, 8.7, 3.9, 9.1, 9))).toBeCloseTo(3.8);
  });
  it('un geste devenu lent le reste à chaque essai : il est vu', () => {
    expect(timed(() => null, rounds(9, 9.2, 9.5, 8.7, 9.3, 9.1, 9))).toBeCloseTo(8.7);
  });
  it('des données neuves à chaque essai', () => {
    const prepare = vi.fn(() => ({}));
    const seen = new Set<object>();
    timed(prepare, input => seen.add(input));
    expect(seen.size).toBe(prepare.mock.calls.length);
  });
});
