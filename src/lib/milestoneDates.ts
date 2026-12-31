// « Vers mars 2028 » : quand les jalons en euros seraient atteints en gardant l'épargne mensuelle
// prévue. Même moteur que les autres projections (lib/projectionEngine). Fonction pure.
import { AccountType, type FiscalConfig, type SavingsAccount, type StudentLoan } from '../types';
import { formatISODay } from './dates';
import { loanMilestoneDates, loanReserveAhead, type LoanOutflows } from './loan';
import { depositRoom, type SavingsSplit } from './finance';
import type { Milestone } from './motivation';
import { growthView } from './performance';
import { computeEmergencyFund } from './planning';
import { netMonthlyRateSchedule } from './projection';
import {
  planDeposits,
  prepareProjection,
  projectedTotal,
  runProjection,
  type ProjectionState,
} from './projectionEngine';

export interface MilestoneForecast {
  accounts: SavingsAccount[];
  fiscalConfig: FiscalConfig;
  /** Épargne prévue chaque mois (celle du Pilotage). */
  monthPlan: number;
  /** Votre épargne affichée sur l'Accueil, comptes hors projection compris. */
  mySavings: number;
  monthlySpending: number;
  split?: SavingsSplit;
  restitutionInMonths?: number;
  /** Somme réservée au prêt étudiant aujourd'hui, hors de l'épargne de précaution. */
  reserved?: number;
  /** Prêt étudiant : son échéancier date ses jalons et vide sa réserve ; vos mensualités à venir (loanOutflows). */
  loan?: StudentLoan;
  loanOut?: LoanOutflows;
  /** Ce qu'il reste à placer ce mois-ci, sa paie déclarée (depositLeftThisMonth de ./payRecords). */
  depositLeft?: number;
  /** Rendement supposé des placements sans taux saisi (%). */
  rates?: Readonly<Record<string, number>>;
}
/** Au-delà de dix ans, une date ne veut plus rien dire. */
const MONTHS = 120;
const LIVRETS = [AccountType.LIVRET_A, AccountType.LDDS, AccountType.LEP];

/** Identifiant du jalon → 'YYYY-MM' estimé. Absent : déjà atteint, sans montant, ou trop loin. */
export const milestoneDates = (milestones: Milestone[], f: MilestoneForecast, now: Date): Record<string, string> => {
  // Prêt étudiant : son échéancier est connu, même sans épargne prévue.
  const dates: Record<string, string> = Object.fromEntries(
    Object.entries(f.loan ? loanMilestoneDates(f.loan) : {}).filter(([id]) =>
      milestones.some(m => m.id === id && !m.achieved),
    ),
  );
  if (!(f.monthPlan > 0)) return dates;
  const setup = prepareProjection(f.accounts, now, a =>
    netMonthlyRateSchedule(growthView(a, f.rates), f.fiscalConfig, now),
  );
  const aside = f.mySavings - setup.base.reduce((s, a) => s + a.ownedAmount, 0);
  const reservedAt = loanReserveAhead(f.loan, now, f.reserved ?? 0);
  const reached = (id: string, state: ProjectionState, m: number): boolean => {
    const [kind, n] = id.split('-');
    if (kind === 'savings') return projectedTotal(state) + aside >= Number(n);
    if (kind === 'emergency')
      return !!computeEmergencyFund(
        state.accounts.map(a => ({ ...a, ownedAmount: a.own })),
        f.monthlySpending,
        Number(n),
        undefined,
        reservedAt(m),
      )?.reached;
    return state.accounts.some(a => LIVRETS.includes(a.type) && depositRoom(a, f.fiscalConfig) <= 0.5);
  };
  const open = milestones.filter(
    m => !m.achieved && (/^(savings|emergency)-\d+$/.test(m.id) || m.id === 'livret-full'),
  );
  if (open.length === 0) return dates;
  runProjection(setup, f.fiscalConfig, {
    months: MONTHS,
    deposit: planDeposits(f.monthPlan, f.depositLeft, f.loanOut),
    split: f.split,
    restitutionMonth: f.restitutionInMonths,
    loanOut: f.loanOut,
    onMonth: (state, m) => {
      for (const { id } of open)
        if (!dates[id] && reached(id, state, m))
          dates[id] = formatISODay(new Date(now.getFullYear(), now.getMonth() + m - 1, 1)).slice(0, 7);
    },
  });
  return dates;
};
