import { describe, expect, it } from 'vitest';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import type { WorkBenefits } from '../types';
import { computeIncome } from './finance';
import { currentJob, evaluateOffer, type JobOffer } from './jobOffers';

const bare: JobOffer = {
  grossAnnual: 32000,
  mealValue: 0,
  mealDays: 18,
  mealEmployer: 50,
  healthCost: 0,
  healthEmployer: 50,
  transportCost: 0,
  transportRefund: 50,
};
const run = (o: Partial<JobOffer>) => evaluateOffer({ ...bare, ...o }, DEFAULT_FISCAL_CONFIG, 2026);

describe('comparer deux emplois', () => {
  it('l’emploi actuel donne la même paie nette que le Pilotage', () => {
    const b: WorkBenefits = {
      navigo: { active: true, basePrice: 90.8, refundRate: 75 },
      mutuelle: { active: true, totalCost: 60, employerRate: 50 },
      mealVouchers: { active: true, faceValue: 10, employerRate: 60, daysPerMonth: 18 },
    };
    const r = evaluateOffer(currentJob(32000, b), DEFAULT_FISCAL_CONFIG, 2026);
    expect(r.net).toBeCloseTo(
      computeIncome({ grossAnnual: 32000, extraMonthlyIncome: 0, taxRateManual: 0 }, DEFAULT_FISCAL_CONFIG, b, 2026)
        .superNet,
      6,
    );
    expect(r).toMatchObject({ meals: 180, transport: 90.8 });
    expect(r.total).toBeCloseTo(r.net + 180 - 90.8, 6);
  });

  it('titres-restaurant : seule la part de l’employeur est un gain', () => {
    expect(run({ mealValue: 10, mealDays: 20, mealEmployer: 60 }).total - run({}).total).toBeCloseTo(120, 6);
  });

  it('transport : on ne paie que la part non remboursée', () => {
    expect(run({}).total - run({ transportCost: 80, transportRefund: 50 }).total).toBeCloseTo(40, 6);
  });

  it('avantages coupés dans les Paramètres : comptés à zéro', () => {
    const off: WorkBenefits = {
      navigo: { active: false, basePrice: 90.8, refundRate: 75 },
      mutuelle: { active: false, totalCost: 60, employerRate: 50 },
      mealVouchers: { active: false, faceValue: 10, employerRate: 60, daysPerMonth: 18 },
    };
    expect(currentJob(32000, off)).toMatchObject({ mealValue: 0, healthCost: 0, transportCost: 0 });
  });
});
