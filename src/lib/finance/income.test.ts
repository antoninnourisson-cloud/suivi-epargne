// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { grossAnnualForNet, monthlyBenefitCosts } from './income';

describe("salaire brut annuel d'après le net", () => {
  it('retire les compléments, remonte les cotisations, compte douze mois', () => {
    expect(grossAnnualForNet(1560, 0, 0.22)).toBe(24000);
    expect(grossAnnualForNet(1760, 200, 0.22)).toBe(24000);
  });
  it('jamais négatif, et sans réponse quand les cotisations mangeraient tout', () => {
    expect(grossAnnualForNet(100, 200, 0.22)).toBe(0);
    expect(grossAnnualForNet(1560, 0, 1)).toBeUndefined();
  });
});

describe('mutuelle et titres-restaurant, par mois', () => {
  const mutuelle = { active: true, totalCost: 80, employerRate: 50 };
  const mealVouchers = { active: true, faceValue: 9, daysPerMonth: 20, employerRate: 60 };
  it('partage entre vous et l’employeur, qui totalise le contrat', () => {
    const c = monthlyBenefitCosts({ mutuelle: { ...mutuelle, employerRate: 62.5 }, mealVouchers });
    expect(c).toEqual({ mutuelleCost: 30, mutuelleEmployerPart: 50, mealCost: 72 });
  });
  it('avantage coupé, montant illisible ou négatif, taux hors bornes : jamais un coût inventé', () => {
    const off = { mutuelle: { ...mutuelle, active: false }, mealVouchers: { ...mealVouchers, active: false } };
    expect(monthlyBenefitCosts(off)).toEqual({ mutuelleCost: 0, mutuelleEmployerPart: 0, mealCost: 0 });
    const odd = { mutuelle: { ...mutuelle, totalCost: NaN }, mealVouchers: { ...mealVouchers, daysPerMonth: -3 } };
    expect(monthlyBenefitCosts(odd)).toEqual({ mutuelleCost: 0, mutuelleEmployerPart: 0, mealCost: 0 });
    const full = { mutuelle: { ...mutuelle, employerRate: 140 }, mealVouchers: { ...mealVouchers, employerRate: 100 } };
    expect(monthlyBenefitCosts(full)).toEqual({ mutuelleCost: 0, mutuelleEmployerPart: 80, mealCost: 0 });
  });
});
