// Plan « solo » : année par année, après la restitution du capital des parents. Fonction pure, testée.
import type { FiscalConfig, SavingsAccount } from '../types';
import { clockDate } from './clock';
import { formatISODay } from './dates';
import { accountCeiling, depositRoom, monthsUntilRestitution, type SavingsSplit } from './finance';
import type { LoanOutflows } from './loan';
import { growthView } from './performance';
import { emergencySavingsOf } from './planning';
import { netMonthlyRateSchedule } from './projection';
import {
  planDeposits,
  prepareProjection,
  projectedTotal,
  runProjection,
  underCeiling,
  type ClosedPea,
} from './projectionEngine';

export interface SoloPlanYear {
  year: number;
  total: number; // votre épargne au 31 décembre
  byAccount: { accountId: string; name: string; amount: number }[];
}
export interface SoloMilestone {
  date: string;
  label: string;
}
export interface SoloPlan {
  years: SoloPlanYear[];
  milestones: SoloMilestone[];
  startTotal: number;
  /** Versé sans compte où le placer (livrets pleins, ni AV ni PEA) : resté sur le compte courant. */
  unplaced: number;
  /** PEA que les mensualités du prêt étudiant obligent à fermer. */
  closedPeas: ClosedPea[];
}

/**
 * Simule mois par mois à partir d'aujourd'hui, la restitution (capital des parents retiré) ayant
 * lieu à son mois : les intérêts de l'année et les versements d'ici là comptent, comme au Rendement
 * et dans « Et si… » (même moteur). Versement mensuel réparti selon le plan de placement ou votre
 * répartition, plafonds respectés, intérêts nets (taux mûr dès la maturité fiscale d'un PEA ou d'une
 * assurance vie ; ceux du Livret A, du LDDS et du LEP versés au 31 décembre). Ce que
 * le plan ne peut placer nulle part reste sur le compte courant, compté. Une ligne par vrai
 * 31 décembre qui suit la restitution. Repère les étapes : précaution atteinte, chaque livret plein.
 */
export const buildSoloPlan = (
  accounts: SavingsAccount[],
  fiscal: FiscalConfig,
  monthly: number,
  restitutionISO: string,
  opts: {
    years?: number;
    split?: SavingsSplit;
    emergencyTarget?: number;
    cashBuffer?: number;
    /** Rendement supposé des placements sans taux saisi (withAssumedRates), comme au Rendement. */
    assumedRates?: Readonly<Record<string, number>>;
    /** Mensualités de votre prêt étudiant, par mois (loanOutflows de ./loan). */
    loanOut?: LoanOutflows;
    /** Ce qu'il reste à placer ce mois-ci, sa paie déclarée (depositLeftThisMonth de ./payRecords). */
    depositLeft?: number;
    /** Ce qui reste réservé au prêt à la fin du mois `m` (loanReserveAhead de ./loan) : hors de la précaution. */
    reservedAt?: (m: number) => number;
    now?: Date;
  } = {},
): SoloPlan => {
  const years = opts.years ?? 4;
  const now = opts.now ?? clockDate();
  // Mois de la restitution : 0 = déjà passée (le capital part tout de suite).
  const restitutionMonth = monthsUntilRestitution({ plannedDate: restitutionISO }, now) ?? 0;
  // Même moteur que projectSavings et le simulateur (./projectionEngine) : intérêts nets
  // du mois, puis versement réparti. Livret A, LDDS, LEP : intérêts versés au 31 décembre,
  // y compris ceux acquis depuis le 1er janvier, part des parents comprise jusqu'à la
  // restitution (offerts).
  const setup = prepareProjection(accounts, now, a =>
    netMonthlyRateSchedule(growthView(a, opts.assumedRates), fiscal, now),
  );
  // L'étape m est le mois qui commence `m − 1` mois après aujourd'hui ; le premier décembre après la restitution clôt la première ligne.
  const firstDecember = restitutionMonth + 1 + (11 - ((now.getMonth() + restitutionMonth) % 12));
  const months = firstDecember + (years - 1) * 12;
  const milestones: SoloMilestone[] = [];
  const fullNoted = new Set<string>();
  let emergencyNoted = false;
  let startTotal = setup.base.reduce((s, a) => s + a.ownedAmount, 0);
  const out: SoloPlanYear[] = [];

  const state = runProjection(setup, fiscal, {
    months,
    deposit: planDeposits(monthly, opts.depositLeft, opts.loanOut),
    split: opts.split,
    restitutionMonth,
    loanOut: opts.loanOut,
    onMonth: (s, m) => {
      if (m === restitutionMonth) startTotal = projectedTotal(s);
      if (m < restitutionMonth) return;
      const date = new Date(now.getFullYear(), now.getMonth() + m - 1, 1);
      for (const a of s.accounts) {
        if (!fullNoted.has(a.id) && accountCeiling(a, fiscal) > 0 && depositRoom(underCeiling(a), fiscal) <= 1) {
          fullNoted.add(a.id);
          milestones.push({ date: formatISODay(date), label: `${a.name} plein` });
        }
      }
      if (opts.emergencyTarget && !emergencyNoted) {
        // Même règle que computeEmergencyFund : ni le coussin du compte courant, ni la réserve du prêt.
        if (
          emergencySavingsOf(
            s.accounts.map(a => ({ ...a, ownedAmount: a.own })),
            opts.cashBuffer ?? 0,
          ) -
            (opts.reservedAt?.(m) ?? 0) >=
          opts.emergencyTarget
        ) {
          emergencyNoted = true;
          milestones.push({ date: formatISODay(date), label: 'Épargne de précaution atteinte' });
        }
      }
      if (m > restitutionMonth && date.getMonth() === 11) {
        out.push({
          year: date.getFullYear(),
          total: Math.round(projectedTotal(s)),
          byAccount: s.accounts
            .filter(a => a.own > 0.5)
            .map(a => ({ accountId: a.id, name: a.name, amount: Math.round(a.own) })),
        });
      }
    },
  });
  return {
    years: out,
    milestones,
    startTotal: Math.round(startTotal),
    unplaced: Math.round(state.unplaced),
    closedPeas: state.closedPeas,
  };
};
