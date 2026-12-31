// Verdict du budget de temps (scripts/bench.mjs). Les durées elles-mêmes se mesurent seules, avec
// `npm run bench` : ici, d'autres tests tournent en même temps et les fausseraient.
import { describe, expect, it } from 'vitest';
import { measureAll } from '../src/test/perf/measures';
import { BUDGETS, judge, report } from './bench.mjs';

const budgets = { ajout: 2, recherche: 0.5 };

describe('budget de temps', () => {
  it('compare chaque durée au témoin, pas à des millisecondes', () => {
    const fast = judge(
      {
        witness: 10,
        measures: [
          { name: 'ajout', ms: 20 },
          { name: 'recherche', ms: 6 },
        ],
      },
      budgets,
    );
    const slow = judge(
      {
        witness: 100,
        measures: [
          { name: 'ajout', ms: 200 },
          { name: 'recherche', ms: 60 },
        ],
      },
      budgets,
    );
    expect(fast.map(r => r.ok)).toEqual([true, false]);
    expect(slow.map(r => r.ok)).toEqual([true, false]);
  });
  it('refuse un témoin illisible, une mesure sans budget, un budget jamais mesuré', () => {
    const both = [
      { name: 'ajout', ms: 1 },
      { name: 'recherche', ms: 1 },
    ];
    expect(() => judge({ witness: 0, measures: both }, budgets)).toThrow('Témoin illisible');
    expect(() => judge({ witness: Number.NaN, measures: both }, budgets)).toThrow('Témoin illisible');
    expect(() => judge({ witness: 1, measures: [{ name: 'ajout', ms: 1 }] }, budgets)).toThrow(
      'Jamais mesuré : recherche',
    );
    expect(() => judge({ witness: 1, measures: [...both, { name: 'autre', ms: 1 }] }, budgets)).toThrow('Aucun budget');
  });
  it('dit ce qui dépasse, en toutes lettres', () => {
    const text = report(10, judge({ witness: 10, measures: [{ name: 'ajout', ms: 35 }] }, { ajout: 2 }));
    expect(text).toContain('TROP  ajout : 35,0 ms, 3,50 fois le témoin (permis : 2,00).');
  });
  it('les mesures réelles tournent et chacune a son budget', { timeout: 60_000 }, () => {
    // Petit document : on contrôle que tout se mesure, pas la vitesse.
    const { witness, measures } = measureAll(50);
    expect(witness).toBeGreaterThan(0);
    // La dernière vient du serveur : worker/test/measureReminders.test.ts.
    const names = [...measures.map(m => m.name), 'rappels du serveur, fichier de dix ans'];
    expect([...names].sort()).toEqual(Object.keys(BUDGETS).sort());
  });
});
