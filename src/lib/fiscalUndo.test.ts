// « Annuler » après une proposition de la veille : tout ou rien, sans toucher aux autres réglages.
import { describe, expect, it } from 'vitest';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import type { FiscalConfig } from '../types';
import { revertFiscal } from './fiscalUndo';

const before: FiscalConfig = { ...DEFAULT_FISCAL_CONFIG, ceilings: { livretA: 22950, ldds: 12000, lep: 10000 } };
const after: FiscalConfig = { ...before, ceilings: { ...before.ceilings, livretA: 25000 } };

describe('revertFiscal', () => {
  it('remet le réglage, même si un autre a changé entre-temps', () => {
    expect(revertFiscal(after, before, after)).toEqual(before);
    const later = { ...after, ceilings: { ...after.ceilings, ldds: 13000 }, standardAllowance: 0.12 };
    expect(revertFiscal(later, before, after)).toEqual({
      ...before,
      ceilings: { livretA: 22950, ldds: 13000, lep: 10000 },
      standardAllowance: 0.12,
    });
  });

  it('refuse si ce réglage a été retouché', () => {
    expect(revertFiscal({ ...after, ceilings: { ...after.ceilings, livretA: 26000 } }, before, after)).toBeNull();
  });

  it('barème : les trois champs reviennent ensemble, ou aucun', () => {
    const scale: FiscalConfig = {
      ...before,
      taxBrackets: before.taxBrackets.map((b, i) => (i === 2 ? { ...b, rate: 0.31 } : b)),
      taxScaleYear: 2030,
      taxBracketsHistory: [{ replacedOn: '2027-01-02', brackets: before.taxBrackets }],
    };
    const back = revertFiscal(scale, before, scale);
    expect(back).toEqual(before);
    expect(back && 'taxBracketsHistory' in back).toBe('taxBracketsHistory' in before);
    expect(revertFiscal({ ...scale, taxScaleYear: 2031 }, before, scale)).toBeNull();
  });
});
