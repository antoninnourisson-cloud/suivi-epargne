// Barème pas encore publié (début d'année) : les estimations disent quel barème elles utilisent.
import { describe, it, expect } from 'vitest';
import { DEFAULT_FISCAL_CONFIG as CFG, LATEST_TAX_SCALE } from '../../constants';
import { identifyTaxScale, isUnlimited, pendingTaxScale, withBracketBack, withNewBracket } from './fiscalParams';
import { must } from '../must';

const { year } = LATEST_TAX_SCALE;

describe('pendingTaxScale', () => {
  it('année du barème connu : rien à signaler ; dès le 1er janvier suivant, le barème utilisé est daté', () => {
    expect(pendingTaxScale(CFG, new Date(year, 11, 31))).toBeUndefined();
    expect(pendingTaxScale(CFG, new Date(year + 1, 0, 1))).toBe(`barème ${year}, en attendant celui de ${year + 1}`);
  });

  it('barème saisi ou accepté par la veille (différent du dernier connu) : rien à signaler', () => {
    const own = { taxBrackets: CFG.taxBrackets.map((b, i) => (i === 0 ? { ...b, limit: b.limit + 100 } : b)) };
    expect(pendingTaxScale(own, new Date(year + 1, 0, 10))).toBeUndefined();
  });
});

describe('barème : ajouter une tranche, annuler une suppression (AUDIT-UX-14)', () => {
  const list = CFG.taxBrackets;
  const without = (i: number) => list.filter((_, k) => k !== i);
  const limits = (b: typeof list) => b.map(x => (isUnlimited(x.limit) ? Infinity : x.limit));

  it('chaque tranche supprimée revient à sa place : le barème est de nouveau l’officiel', () => {
    list.forEach((b, i) => {
      expect(identifyTaxScale(without(i))).toBeUndefined();
      expect(withBracketBack(without(i), b, i)).toEqual(list);
    });
  });

  it('barème officiel remis entre-temps, ou tranche recréée : « Annuler » n’ajoute pas de doublon', () => {
    const second = must(list[1], 'deuxième tranche');
    expect(withBracketBack(list, second, 1)).toBe(list);
    const end = list.length - 1;
    const recreated = withNewBracket(without(end));
    expect(withBracketBack(recreated, must(list[end], 'dernière tranche'), end)).toBe(recreated);
  });

  it('nouvelle tranche : limites toujours croissantes, même taux que la dernière, jamais « 0 € »', () => {
    for (const start of [list, without(list.length - 1), list.slice(-1), []]) {
      const next = withNewBracket(start);
      const all = limits(next);
      expect(next).toHaveLength(start.length + 1);
      expect(all).toEqual([...new Set(all)].sort((a, b) => a - b));
      expect(all[0]).toBeGreaterThan(0);
      expect(all.at(-1)).toBe(Infinity);
      if (start.length > 1) expect(next.at(-2)?.rate).toBe(next.at(-1)?.rate ?? start.at(-1)?.rate);
    }
  });
});
