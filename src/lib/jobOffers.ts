// Comparer deux emplois : ce qui arrive sur le compte après cotisations, mutuelle, titres-
// restaurant et impôt du barème, plus la valeur des titres-restaurant à dépenser. Même calcul
// que le Pilotage (computeIncome) ; le taux de cotisations est celui des Paramètres.
import type { FiscalConfig, WorkBenefits } from '../types';
import { computeIncome } from './finance';

export interface JobOffer {
  grossAnnual: number;
  /** Titres-restaurant : valeur d'un titre, jours par mois, part de l'employeur (%). 0 € : pas de titres. */
  mealValue: number;
  mealDays: number;
  mealEmployer: number;
  /** Mutuelle : prix du contrat par mois, part de l'employeur (%). */
  healthCost: number;
  healthEmployer: number;
  /** Transport : abonnement par mois, part remboursée (%). */
  transportCost: number;
  transportRefund: number;
}

export interface JobOfferResult {
  /** Versé sur le compte chaque mois, après impôt. */
  net: number;
  /** Titres-restaurant à dépenser chaque mois. */
  meals: number;
  /** Abonnement de transport à payer soi-même. */
  transport: number;
  /** Ce qui reste vraiment chaque mois. */
  total: number;
}

const benefitsOf = (o: JobOffer): WorkBenefits => ({
  navigo: { active: o.transportCost > 0, basePrice: o.transportCost, refundRate: o.transportRefund },
  mutuelle: { active: o.healthCost > 0, totalCost: o.healthCost, employerRate: o.healthEmployer },
  mealVouchers: {
    active: o.mealValue > 0,
    faceValue: o.mealValue,
    daysPerMonth: o.mealDays,
    employerRate: o.mealEmployer,
  },
});

export const evaluateOffer = (o: JobOffer, cfg: FiscalConfig, year: number): JobOfferResult => {
  const net = computeIncome(
    { grossAnnual: o.grossAnnual, extraMonthlyIncome: 0, taxRateManual: 0 },
    cfg,
    benefitsOf(o),
    year,
  ).superNet;
  const meals = Math.max(0, o.mealValue) * Math.max(0, o.mealDays);
  const transport = Math.max(0, o.transportCost);
  return { net, meals, transport, total: net + meals - transport };
};

/** Emploi actuel, d'après les Paramètres et le Pilotage. */
export const currentJob = (grossAnnual: number, b: WorkBenefits): JobOffer => ({
  grossAnnual,
  mealValue: b.mealVouchers.active ? b.mealVouchers.faceValue : 0,
  mealDays: b.mealVouchers.daysPerMonth,
  mealEmployer: b.mealVouchers.employerRate,
  healthCost: b.mutuelle.active ? b.mutuelle.totalCost : 0,
  healthEmployer: b.mutuelle.employerRate,
  transportCost: b.navigo.active ? b.navigo.basePrice : 0,
  transportRefund: b.navigo.refundRate,
});
