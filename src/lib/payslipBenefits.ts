// Avantages salariaux : chiffres réels des fiches de paie. Fonction pure, testée.
import type { PayslipRecord, WorkBenefits } from '../types';
import { round2, sumEuros } from './money';
import { payslipMonths } from './payslipChecks';

export interface BenefitsFromPayslips {
  benefits: WorkBenefits;
  months: number; // nombre de mois utilisés (les 3 plus récents au plus)
  navigoRefund?: number; // moyennes mensuelles relevées
  mealVouchersEmployee?: number;
  mutuelleEmployee?: number;
}

/**
 * Remboursement transport, part salariale des titres-restaurant et de la mutuelle : moyennes
 * des 3 derniers mois qui en parlent (deux fiches d'un même mois s'additionnent). Navigo remboursé à `navigoRate` %, titres-restaurant
 * payés à `mealEmployerRate` % par l'employeur. Une ligne absente des fiches = avantage
 * désactivé (rien retenu, rien remboursé).
 */
export const benefitsFromPayslips = (
  payslips: PayslipRecord[],
  current: WorkBenefits,
  opts: { navigoRate?: number; mealEmployerRate?: number } = {},
): BenefitsFromPayslips | null => {
  const recent = payslipMonths(payslips).slice(-3);
  if (recent.length === 0) return null;
  // Une fiche qui n'en parle pas (rappel de salaire) n'a rien retenu : 0 pour elle, pas « inconnu ».
  const avg = (k: 'navigoRefund' | 'mealVouchers' | 'mutuelleCost') => {
    const v = recent.map(m => m.sum(e => e[k] ?? 0)).filter((x): x is number => x !== undefined && x > 0);
    return v.length ? sumEuros(v) / v.length : undefined;
  };
  const navigoRate = opts.navigoRate ?? 50;
  const mealRate = opts.mealEmployerRate ?? 50;
  const nav = avg('navigoRefund'),
    meal = avg('mealVouchers'),
    mut = avg('mutuelleCost');
  const face = current.mealVouchers.faceValue > 0 ? current.mealVouchers.faceValue : 10;
  return {
    months: recent.length,
    navigoRefund: nav,
    mealVouchersEmployee: meal,
    mutuelleEmployee: mut,
    benefits: {
      navigo: nav
        ? { active: true, basePrice: round2(nav / (navigoRate / 100)), refundRate: navigoRate }
        : { ...current.navigo, active: false },
      // Part salariale constatée : coût = montant retenu (la part patronale n'apparaît pas).
      mutuelle: mut
        ? { active: true, totalCost: round2(mut), employerRate: 0 }
        : { ...current.mutuelle, active: false },
      mealVouchers: meal
        ? {
            active: true,
            faceValue: face,
            employerRate: mealRate,
            daysPerMonth: Math.max(1, Math.round(meal / (face * (1 - mealRate / 100)))),
          }
        : { ...current.mealVouchers, active: false },
    },
  };
};
