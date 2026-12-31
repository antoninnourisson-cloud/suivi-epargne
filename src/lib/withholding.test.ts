import { describe, expect, it } from 'vitest';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import type { Donation, PayslipRecord } from '../types';
import { incomeTaxOnSalaries } from './finance';
import { isFullCheck, withholdingCheck, withholdingSeason, type WithholdingCheck } from './withholding';

const slip = (
  period: string,
  netTaxable: number | undefined,
  incomeTaxWithheld: number | undefined,
  extra: Partial<PayslipRecord> = {},
): PayslipRecord => ({
  id: `${period}-${netTaxable}`,
  fileId: '',
  fileName: '',
  addedAt: `${period}-28`,
  reviewed: true,
  extracted: { period, netTaxable, incomeTaxWithheld },
  ...extra,
});
const year = (from: number, to: number, taxable: number, tax: number) =>
  Array.from({ length: to - from + 1 }, (_, k) => slip(`2026-${String(from + k).padStart(2, '0')}`, taxable, tax));
const check = (slips: PayslipRecord[], donations: Donation[] = []) => {
  const c = withholdingCheck(slips, donations, DEFAULT_FISCAL_CONFIG, 2026);
  expect(isFullCheck(c)).toBe(true);
  return c as WithholdingCheck;
};
const TAX = incomeTaxOnSalaries(2200 * 12, DEFAULT_FISCAL_CONFIG).tax;

describe('impôt à la source', () => {
  it('année complète : écart entre l’impôt du barème et ce qui a été retenu', () => {
    const c = check(year(1, 12, 2200, 50));
    expect(c.months).toBe(12);
    expect(c.withheld).toBe(600);
    expect(c.projectedWithheld).toBe(600);
    expect(c.tax).toBeCloseTo(TAX, 6);
    expect(c.gap).toBeCloseTo(TAX - 600, 6);
    expect(c.canLower).toBe(false);
    // Le taux conseillé, appliqué au net imposable, redonne l'impôt (à l'arrondi du taux près).
    expect(Math.abs((c.fairRate / 100) * 2200 * 12 - c.tax)).toBeLessThan(2200 * 12 * 0.0005 + 0.01);
  });

  it('mois sans fiche : complétés par le mois médian, une prime ne se répète pas', () => {
    const c = check([...year(1, 5, 2200, 50), slip('2026-06', 5200, 120)]);
    expect(c.months).toBe(6);
    expect(c.withheld).toBe(370);
    expect(c.projectedWithheld).toBe(370 + 6 * 50);
    expect(c.tax).toBeCloseTo(incomeTaxOnSalaries(2200 * 11 + 5200, DEFAULT_FISCAL_CONFIG).tax, 6);
  });

  it('trop retenu : remboursement, et baisse de taux possible seulement au-delà de 5 % d’écart', () => {
    const perMonth = TAX / 12;
    const big = check(year(1, 12, 2200, perMonth * 1.5));
    expect(big.gap).toBeLessThan(0);
    expect(big.canLower).toBe(true);
    expect(check(year(1, 12, 2200, perMonth * 1.04)).canLower).toBe(false);
    expect(check(year(1, 12, 2200, perMonth * 1.06)).canLower).toBe(true);
  });

  it('les dons de l’année réduisent ce qui reste à payer', () => {
    const don = { id: 'd', date: '2026-03-01', organization: 'Asso', amount: 100, rate: 66 } as Donation;
    const c = check(year(1, 12, 2200, 50), [don]);
    expect(c.donationReduction).toBeCloseTo(66, 6);
    expect(c.gap).toBeCloseTo(TAX - 66 - 600, 6);
  });

  it('deux employeurs le même mois : un seul mois, montants additionnés ; fiche remplacée : la dernière compte', () => {
    const base = year(1, 3, 2200, 50);
    const second = check([...base, slip('2026-03', 300, 10, { addsToPeriod: true })]);
    expect(second.months).toBe(3);
    expect(second.withheld).toBe(160);
    const replaced = check([...base, slip('2026-03', 2300, 60, { addedAt: '2026-04-15' })]);
    expect(replaced.withheld).toBe(160);
  });

  it('moins de trois mois lisibles, ou une autre année : pas d’estimation, le nombre de mois est dit', () => {
    const c = withholdingCheck(
      [
        ...year(1, 2, 2200, 50),
        slip('2026-03', undefined, 50),
        slip('2026-04', 2200, undefined),
        slip('2025-12', 2200, 50),
      ],
      [],
      DEFAULT_FISCAL_CONFIG,
      2026,
    );
    expect(isFullCheck(c)).toBe(false);
    expect(c.months).toBe(2);
  });

  it('saisons : avril-mai et octobre-novembre', () => {
    const at = (m: number) => withholdingSeason(new Date(2027, m - 1, 10));
    expect([3, 4, 5, 6].map(at)).toEqual([null, 'spring', 'spring', null]);
    expect([9, 10, 11, 12].map(at)).toEqual([null, 'autumn', 'autumn', null]);
  });
});
