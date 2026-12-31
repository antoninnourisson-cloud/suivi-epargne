// Objectif annuel (`config.yearGoals`), fixé à la clôture de l'année d'avant : une ligne dans
// la carte de l'objectif du mois de l'Accueil (« Objectif 2027 : 1 200 € sur 9 000 € »). Le mis
// de côté depuis le 1er janvier se compte comme dans « Votre année » (computeYearReview).
// Chargé à part avec les calculs datés de l'Accueil (app/seasonal).
import { clockDate } from './clock';
import type { GlobalAppData } from '../types';
import { computeYearReview } from './agenda';
import { computeMonthlySavingsCapacity } from './finance';
import { loanYearOutflows } from './loan';
import { round2 } from './money';
import { depositAfterLoan } from './projectionEngine';

/**
 * Rythme d'épargne prévu par le plan de l'app, en euros par mois : le montant du plan de paie
 * (Pilotage) s'il existe, sinon la capacité d'épargne calculée. 0 : pas de plan. Même source
 * que la page « Cap sur » de « Votre année » (lib/yearReview) et que l'objectif proposé à la
 * clôture de l'année (lib/yearClosingSheet).
 */
export const plannedMonthlySaving = (data: GlobalAppData): number => {
  const plan = data.config?.paydayAmount ?? computeMonthlySavingsCapacity(data);
  return Number.isFinite(plan) && plan > 0 ? plan : 0;
};

/**
 * Épargne prévue par le plan sur une année civile, et ce que votre prêt étudiant lui enlève. Mois par mois : une
 * mensualité plus grande que le plan ramène ce mois à rien, jamais en dessous (depositAfterLoan).
 */
export const plannedYearSaving = (
  data: GlobalAppData,
  year: number,
): { monthly: number; loan: number; total: number } => {
  const monthly = plannedMonthlySaving(data);
  const out = loanYearOutflows(data.loan, year, data.config?.paydayAmount !== undefined);
  const total = round2(
    Math.max(
      0,
      Array.from({ length: 12 }, (_, i) => depositAfterLoan(monthly, out, i + 1)).reduce((sum, v) => sum + v, 0),
    ),
  );
  return { monthly, loan: round2(monthly * 12 - total), total };
};

export interface YearGoalProgress {
  year: number;
  goal: number;
  saved: number;
}

/** Objectif de l'année en cours et mis de côté depuis le 1er janvier ; `null` sans objectif. */
export const yearGoalProgress = (data: GlobalAppData, now: Date = clockDate()): YearGoalProgress | null => {
  const year = now.getFullYear();
  const goal = data.config?.yearGoals?.[String(year)];
  if (!(typeof goal === 'number' && goal > 0)) return null;
  return { year, goal, saved: Math.round(computeYearReview(data, year, now).saved) };
};
