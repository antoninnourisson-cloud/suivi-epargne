// Barème pas encore publié (début d'année) : les estimations disent quel barème elles utilisent.
import { describe, it, expect } from 'vitest';
import { DEFAULT_FISCAL_CONFIG as CFG, LATEST_TAX_SCALE } from '../../constants';
import { pendingTaxScale } from './fiscalParams';

const { year } = LATEST_TAX_SCALE;

describe('pendingTaxScale', () => {
  it("année du barème connu : rien à signaler ; dès le 1er janvier suivant, le barème utilisé est daté", () => {
    expect(pendingTaxScale(CFG, new Date(year, 11, 31))).toBeUndefined();
    expect(pendingTaxScale(CFG, new Date(year + 1, 0, 1))).toBe(`barème ${year}, en attendant celui de ${year + 1}`);
  });

  it('barème saisi ou accepté par la veille (différent du dernier connu) : rien à signaler', () => {
    const own = { taxBrackets: CFG.taxBrackets.map((b, i) => (i === 0 ? { ...b, limit: b.limit + 100 } : b)) };
    expect(pendingTaxScale(own, new Date(year + 1, 0, 10))).toBeUndefined();
  });
});
