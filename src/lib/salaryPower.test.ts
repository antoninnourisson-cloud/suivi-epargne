import { describe, expect, it } from 'vitest';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import type { PayslipRecord, WorkBenefits } from '../types';
import { computeIncome } from './finance';
import { netOfRaise, salaryVsPrices } from './salaryPower';

const slip = (period: string, grossAmount: number, extra: Partial<PayslipRecord> = {}): PayslipRecord => ({
  id: `${period}-${grossAmount}`,
  fileId: '',
  fileName: '',
  addedAt: `${period}-28`,
  reviewed: true,
  extracted: { period, grossAmount },
  ...extra,
});
const of = (year: number, gross: number, months = 3) =>
  Array.from({ length: months }, (_, k) => slip(`${year}-${String(k + 1).padStart(2, '0')}`, gross));

describe('salaire et prix', () => {
  it('hausse du brut contre inflation cumulée de l’INSEE', () => {
    const { result, waitingFor } = salaryVsPrices([...of(2023, 2500), ...of(2025, 2600)], {});
    expect(result).toMatchObject({ fromYear: 2023, toYear: 2025, fromGross: 2500, toGross: 2600 });
    expect(result!.salary).toBeCloseTo(4, 6);
    expect(result!.prices).toBeCloseTo((1.02 * 1.009 - 1) * 100, 6);
    expect(result!.realGain).toBeCloseTo(2600 - 2500 * 1.02 * 1.009, 6);
    expect(waitingFor).toBeUndefined();
  });

  it('année sans inflation publiée : comparée jusqu’à la dernière connue, et l’attente est dite', () => {
    const slips = [...of(2024, 2500), ...of(2025, 2550), ...of(2026, 2700)];
    expect(salaryVsPrices(slips, {})).toMatchObject({ result: { toYear: 2025 }, waitingFor: 2026 });
    // La veille fiscale a apporté le chiffre 2026 (valeur d'essai).
    expect(salaryVsPrices(slips, { inflation: { rate: 1.5, year: 2026 } })).toMatchObject({
      result: { fromYear: 2024, toYear: 2026 },
      waitingFor: undefined,
    });
    expect(salaryVsPrices([...of(2025, 2550), ...of(2026, 2700)], {})).toEqual({ result: null, waitingFor: 2026 });
  });

  it('trou dans l’inflation connue : l’année d’avant le trou est écartée', () => {
    expect(salaryVsPrices([...of(2020, 2000), ...of(2024, 2500), ...of(2025, 2550)], {}).result).toMatchObject({
      fromYear: 2024,
      toYear: 2025,
    });
  });

  it('une prime ne fait pas une augmentation, une seule fiche ne fait pas une année', () => {
    expect(
      salaryVsPrices([...of(2024, 2500), ...of(2025, 2500), slip('2025-12', 5000)], {}).result!.salary,
    ).toBeCloseTo(0, 6);
    expect(salaryVsPrices([slip('2024-01', 2500), ...of(2025, 2600)], {})).toEqual({
      result: null,
      waitingFor: undefined,
    });
  });

  it('deux employeurs le même mois s’additionnent', () => {
    const two = of(2024, 2000).flatMap(p => [p, slip(p.extracted.period!, 500, { addsToPeriod: true })]);
    expect(salaryVsPrices([...two, ...of(2025, 2500)], {}).result).toMatchObject({ fromGross: 2500, toGross: 2500 });
  });

  it('100 € brut de plus : la différence de paie nette, jamais plus que 100 €', () => {
    const benefits: WorkBenefits = {
      navigo: { active: false, basePrice: 0, refundRate: 0 },
      mutuelle: { active: false, totalCost: 0, employerRate: 0 },
      mealVouchers: { active: false, faceValue: 0, employerRate: 0, daysPerMonth: 0 },
    };
    const input = { grossAnnual: 32000, extraMonthlyIncome: 0, taxRateManual: 7 };
    const at = (g: number) =>
      computeIncome({ ...input, grossAnnual: g, taxRateManual: 0 }, DEFAULT_FISCAL_CONFIG, benefits, 2026).superNet;
    const net = netOfRaise(100, input, DEFAULT_FISCAL_CONFIG, benefits, 2026);
    expect(net).toBeCloseTo(at(33200) - at(32000), 6);
    expect(net).toBeGreaterThan(40);
    expect(net).toBeLessThan(100);
  });
});
