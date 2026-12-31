// ================================================
// FILE: src/lib/simulator.ts
// Simulateur « Et si… » : projette VOTRE épargne (part propre, jamais le capital des
// parents) mois par mois, avec le plan d'épargne actuel et les taux nets d'aujourd'hui,
// puis la compare à des scénarios combinables (achat, pause, autre montant mensuel, autre
// date de restitution). Une fourchette P10–P50–P90 est tirée de vos propres mois passés
// (bootstrap Monte Carlo à graine). Fonctions pures, testées.
//
// Même moteur que buildSoloPlan / projectSavings (./projectionEngine) : chaque mois,
// intérêts nets (netAnnualRate / 12) sur le solde réel, puis versement réparti par
// computePlacementStrategy (plafonds vérifiés sur le solde réel, part des parents
// comprise tant qu'elle est là). Les intérêts du capital parental vous reviennent
// (accord familial) : ils s'ajoutent à votre part, comme dans projectSavings.
//
// Livret A, LDDS et LEP : les intérêts s'accumulent mois après mois mais ne sont ajoutés
// au solde (et ne rapportent eux-mêmes) qu'une fois par an, au 31 décembre, comme à la
// banque. Ce crédit comprend aussi les intérêts déjà acquis depuis le 1er janvier. Règle et
// sources dans ./yearlyInterest, partagée avec projectSavings et buildSoloPlan. Les
// intérêts acquis mais pas encore versés au dernier mois sont rendus à part
// (`pendingInterest`) : les courbes montrent le solde tel que la banque l'affiche.
//
// La fourchette ne tire au sort que vos montants mis de côté : elle ne reflète PAS les
// variations des marchés (PEA, crypto, unités de compte gardent leur taux net fixe).
// ================================================
import {
  AccountType,
  FiscalConfig,
  PayRecord,
  PayslipRecord,
  SavingsAccount,
  AccountMovement,
  StudentLoan,
} from '../types';
import { cryptoDisposalsOfYear, SavingsSplit } from './finance';
import { must } from './must';
import { netAnnualRate, netMonthlyRateSchedule } from './projection';
import { loanPayments, type LoanOutflows } from './loan';
import { prepayLoan, type LoanPrepay } from './loanPrepay';
import { hasLoanTerms, type LoanWithTerms } from './loanTerms';
import {
  loanRepaid,
  loanReserveMoves,
  payAttribution,
  recentPayWindows,
  savedBetween,
  trackedWindows,
} from './motivation';
import { round2 } from './money';
import { parseISODate, formatISODay } from './dates';
import { pendingInterest } from './yearlyInterest';
import { growthView } from './performance';
import {
  ProjectionSetup,
  accrueMonth,
  idleAccount,
  prepareProjection,
  projectedTotal,
  restituteParentalCapital,
  settleMonth,
  startProjection,
  withdrawFromProjection,
  type ClosedPea,
  type SimulatedWithdrawal,
} from './projectionEngine';

const MIN_HORIZON = 6;
const MAX_HORIZON = 60;
const DEFAULT_RUNS = 1000;
/** En dessous, pas de fourchette : trop peu de mois pour tirer quoi que ce soit. */
const MIN_HISTORY_MONTHS = 3;

// ---------------------------------------------------------------------------
// Générateur pseudo-aléatoire à graine
// ---------------------------------------------------------------------------

/** mulberry32 : petit générateur à graine, résultats reproductibles (tests, écran stable). */
export const mulberry32 = (seed: number): (() => number) => {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// ---------------------------------------------------------------------------
// Scénarios
// ---------------------------------------------------------------------------

/** Dépense ponctuelle de `amount` € au mois `month` (1 = le mois prochain). */
export interface PurchaseScenario {
  kind: 'purchase';
  id: string;
  amount: number;
  month: number;
  label?: string;
}
/** Aucun versement pendant `months` mois à partir du mois `month`. */
export interface PauseScenario {
  kind: 'pause';
  id: string;
  month: number;
  months: number;
}
/** Autre montant mis de côté chaque mois. */
export interface MonthlyScenario {
  kind: 'monthly';
  id: string;
  amount: number;
}
/** Autre date de restitution du capital des parents (sans effet une fois la restitution faite). */
export interface RestitutionScenario {
  kind: 'restitution';
  id: string;
  date: string;
}

/** Rembourser d'avance `amount` € du prêt étudiant au mois `month` : les dernières mensualités disparaissent. */
export interface PrepayScenario {
  kind: 'prepay';
  id: string;
  amount: number;
  month: number;
}

export type Scenario = PurchaseScenario | PauseScenario | MonthlyScenario | RestitutionScenario | PrepayScenario;
export type ScenarioKind = Scenario['kind'];

// ---------------------------------------------------------------------------
// Mois passés (pour la fourchette)
// ---------------------------------------------------------------------------

export interface PastSavings {
  /** Montant mis de côté par mois, du plus ancien au plus récent. */
  amounts: number[];
  /** Mois de paie (jour de paie connu) ou mois civils. */
  source: 'payday' | 'calendar';
}

/**
 * Ce que vous avez mis de côté chacun des derniers mois TERMINÉS (12 au plus) : fenêtres de
 * paie si le jour de paie est connu, sinon mois civils. Écartés : les mois commencés avant
 * « Repartir de zéro » (incomplets) et ceux d'avant le premier versement (trackedWindows).
 */
export const pastMonthlySavings = (input: {
  accounts: { type: AccountType; movements: AccountMovement[] }[];
  today: string;
  paydayDay?: number;
  payslips?: Pick<PayslipRecord, 'addedAt' | 'extracted'>[];
  /** Paies déclarées : début des mois d'épargne et versements rattachés (payId). Obligatoire : un oubli déplacerait un versement d'un mois. */
  pays: Pick<PayRecord, 'id' | 'receivedOn' | 'savingsMonth' | 'kind'>[] | undefined;
  trackingStartDate?: string;
  /** Mensualités déjà remboursées : rajoutées, la simulation retire celles à venir à part (`loanOut`). */
  loan?: StudentLoan;
  /** Montant fixe d'épargne par paie : la paie n'a rien placé de moins, seule la réserve est rajoutée. */
  fixedSavings?: boolean;
  count?: number;
}): PastSavings => {
  const { accounts, today, paydayDay, payslips = [], pays, trackingStartDate, loan, fixedSavings, count = 12 } = input;
  const moves = loanReserveMoves(loan, accounts, today, trackingStartDate);
  const repaid = (w: { start: string; end: string }) => {
    const r = loanRepaid(loan, moves, w, today);
    return r.reserve + (fixedSavings ? 0 : r.pay);
  };
  const windows = recentPayWindows(today, paydayDay, payslips, count + 1, pays)
    .filter(w => w.end <= today)
    .filter(w => !trackingStartDate || w.start >= trackingStartDate)
    .filter(trackedWindows(accounts, trackingStartDate, pays))
    .slice(-count);
  return {
    amounts: windows.map(w =>
      round2(savedBetween(accounts, w.start, w.end, today, trackingStartDate, payAttribution(w.key, pays)) + repaid(w)),
    ),
    source: paydayDay ? 'payday' : 'calendar',
  };
};

// ---------------------------------------------------------------------------
// Moteur
// ---------------------------------------------------------------------------

export interface SimulatorInput {
  accounts: SavingsAccount[];
  fiscal: FiscalConfig;
  /** Plan mensuel actuel (monthPlan de l'app). */
  monthlyPlan: number;
  /** Nombre de mois projetés (6 à 60). */
  horizon: number;
  /** Aujourd'hui, 'YYYY-MM-DD' : le mois 0. */
  today: string;
  restitution?: { plannedDate?: string; done?: boolean };
  /** Mensualités de votre prêt étudiant, par mois (loanOutflows de ./loan) : retirées de chaque trajectoire. */
  loanOut?: LoanOutflows;
  /** Le prêt lui-même, avec son capital et son taux : seulement pour un remboursement d'avance. */
  loan?: StudentLoan;
  split?: SavingsSplit;
  scenarios?: Scenario[];
  /** Objectif facultatif : mois où chaque courbe l'atteint. */
  target?: number;
  /** Montants mis de côté les mois passés (pastMonthlySavings). */
  history?: number[];
  /** Générateur pour la fourchette ; sans lui, mulberry32(seed). Une fonction ne passe pas
   *  dans un Web Worker : l'écran envoie `seed`. */
  rng?: () => number;
  /** Graine de la fourchette (1 par défaut) : même graine, même fourchette. */
  seed?: number;
  runs?: number;
  /** false : pas de fourchette (courbes seules, calcul instantané). */
  band?: boolean;
  /** Rendement supposé (en %) des placements sans taux saisi (withAssumedRates de
   *  ./performance) : leurs intérêts seulement, comme au Rendement. */
  assumedRates?: Readonly<Record<string, number>>;
}

export interface SimPoint {
  /** 0 = aujourd'hui. */
  month: number;
  /** Premier jour du mois, 'YYYY-MM-01'. */
  date: string;
  baseline: number;
  scenario: number;
  p10?: number;
  p50?: number;
  p90?: number;
}

/**
 * Où se place un montant projeté par rapport à la fourchette P10–P90 du même mois
 * (à 50 centimes près) ; null sans fourchette. Sert à dire franchement quand le plan
 * mis en avant sort du résultat probable.
 */
export const positionInBand = (
  value: number,
  point: Pick<SimPoint, 'p10' | 'p90'>,
): 'below' | 'inside' | 'above' | null => {
  if (point.p10 === undefined || point.p90 === undefined) return null;
  if (value > point.p90 + 0.5) return 'above';
  if (value < point.p10 - 0.5) return 'below';
  return 'inside';
};

export interface PurchaseOutcome extends SimulatedWithdrawal {
  id: string;
  month: number;
  amount: number;
}

/** Rembourser d'avance, comparé à garder l'argent placé (lib/loanPrepay). Un écart, pas un conseil. */
export interface PrepayOutcome extends SimulatedWithdrawal, LoanPrepay {
  month: number;
  /** Une fois le prêt fini : votre épargne avec ce remboursement moins votre épargne sans, les mensualités évitées mises de côté. */
  gapAtEnd: number;
  /** Mois où le prêt se serait terminé : le moment de la comparaison. */
  endMonth: number;
}

export interface SimulatorResult {
  horizon: number;
  points: SimPoint[];
  /** Votre épargne aujourd'hui (part propre). */
  start: number;
  baselineEnd: number;
  scenarioEnd: number;
  /** scenarioEnd − baselineEnd. */
  gap: number;
  monthly: { baseline: number; scenario: number };
  restitution: { done: boolean; baselineMonth?: number; scenarioMonth?: number; scenarioIgnored: boolean };
  purchases: PurchaseOutcome[];
  /** PEA que les mensualités du prêt obligent à fermer dans le scénario affiché. */
  closedPeas: ClosedPea[];
  /** Absent : aucun remboursement demandé, ou le prêt sera déjà fini à cette date. */
  prepay?: PrepayOutcome;
  goal?: { target: number; baselineMonth: number | null; scenarioMonth: number | null; p50Month: number | null };
  band: { runs: number; historyMonths: number } | null;
  /** Pourquoi il n'y a pas de fourchette. */
  bandUnavailable?: string;
  /** Intérêts de livrets (Livret A, LDDS, LEP) déjà gagnés au dernier mois mais versés
   *  seulement au 31 décembre suivant : PAS comptés dans les courbes ni dans l'objectif. */
  pendingInterest: { baseline: number; scenario: number };
}

/** Mois entre aujourd'hui et `iso` (même mois = 0). */
export const monthIndex = (todayISO: string, iso: string): number => {
  const a = parseISODate(todayISO),
    b = parseISODate(iso);
  return (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
};

/** Premier jour du mois `m` mois après aujourd'hui. */
export const monthDate = (todayISO: string, m: number): string => {
  const t = parseISODate(todayISO);
  return formatISODay(new Date(t.getFullYear(), t.getMonth() + m, 1));
};

const clampHorizon = (h: number) =>
  Math.min(MAX_HORIZON, Math.max(MIN_HORIZON, Math.round(Number.isFinite(h) ? h : 24)));

interface PathPlan {
  /** Versement du mois m (1…horizon). Négatif = retrait. */
  deposit: (m: number) => number;
  restitutionMonth?: number;
  purchases: PurchaseScenario[];
  prepay?: PrepayScenario;
}

interface PathContext {
  /** Comptes, intérêts déjà acquis et taux de chaque mois : moteur partagé (./projectionEngine). */
  setup: ProjectionSetup;
  fiscal: FiscalConfig;
  split?: SavingsSplit;
  horizon: number;
  /** Taux net mensuel actuel : ordre des retraits (le moins rémunérateur d'abord). */
  rates: Map<string, number>;
  today: string;
  /** Crypto vendue depuis le 1er janvier (retraits notés) : seuil annuel des 305 €. */
  cryptoSoldThisYear: number;
  loanOut?: LoanOutflows;
  loan?: LoanWithTerms;
}

/** Solde (part propre) au début de chaque mois, et intérêts de livrets pas encore versés à la fin. */
interface PathResult {
  series: number[];
  pending: number;
  closedPeas: ClosedPea[];
  prepay?: SimulatedWithdrawal & LoanPrepay;
}

/**
 * Une trajectoire : les étapes du moteur partagé (intérêts du mois, restitution, versement),
 * plus ce qui est propre au simulateur (retraits, achats). L'étape m couvre le mois qui
 * mène au point m (1er du mois m). Une restitution datée du mois m a lieu au point m :
 * APRÈS les intérêts de l'étape (le capital des parents a rapporté jusque-là, et ces
 * intérêts vous sont offerts), AVANT le versement du mois. Déjà passée ou dans le mois en
 * cours (≤ 0) : appliquée tout de suite, avant tout intérêt.
 */
const runPath = (ctx: PathContext, plan: PathPlan, record?: PurchaseOutcome[]): PathResult => {
  const state = startProjection(ctx.setup);
  // Ce que le plan ne peut placer nulle part (livrets pleins, ni AV ni PEA) reste sur le
  // compte courant : sans compte courant saisi, un compte courant virtuel le garde.
  idleAccount(state);
  const cryptoSold = new Map<number, number>([[parseISODate(ctx.today).getFullYear(), ctx.cryptoSoldThisYear]]);
  const at = (m: number) => parseISODate(monthDate(ctx.today, m));
  const out = [projectedTotal(state)];
  let prepaid: PathResult['prepay'];
  /** Case m : mensualités que le prêt ne prélève plus, rendues à l'épargne. */
  const relief = new Map<number, number>();
  if (plan.restitutionMonth !== undefined && plan.restitutionMonth <= 0) restituteParentalCapital(state);
  for (let m = 1; m <= ctx.horizon; m++) {
    // L'étape qui finit le 31 décembre crédite les intérêts de l'année des livrets réglementés,
    // tous à vous (ceux du capital des parents vous sont offerts).
    accrueMonth(state, m);
    if (plan.restitutionMonth === m) restituteParentalCapital(state);
    settleMonth(state, m, plan.deposit(m), {
      rates: ctx.rates,
      fiscal: ctx.fiscal,
      split: ctx.split,
      loanOut: ctx.loanOut,
      cryptoSold,
      relief: relief.get(m),
    });
    for (const p of plan.purchases) {
      if (p.month !== m || !(p.amount > 0)) continue;
      const r = withdrawFromProjection(state, ctx.rates, p.amount, ctx.fiscal, at(m), cryptoSold);
      record?.push({ id: p.id, month: m, amount: p.amount, ...r });
    }
    if (ctx.loan && plan.prepay?.month === m && plan.prepay.amount > 0) {
      const day = monthDate(ctx.today, m);
      const asked = prepayLoan(ctx.loan, day, plan.prepay.amount);
      if (asked) {
        const r = withdrawFromProjection(state, ctx.rates, asked.repaid, ctx.fiscal, at(m), cryptoSold);
        // On ne rembourse que l'argent qu'on a.
        const done = r.shortfall >= 0.005 ? (prepayLoan(ctx.loan, day, asked.repaid - r.shortfall) ?? asked) : asked;
        for (const p of done.relief) {
          const index = monthIndex(ctx.today, p.date) + 1;
          relief.set(index, (relief.get(index) ?? 0) + p.amount);
        }
        prepaid = { ...r, ...done };
      }
    }
    out.push(projectedTotal(state));
  }
  return { series: out, pending: pendingInterest(state.accounts), closedPeas: state.closedPeas, prepay: prepaid };
};

const quantile = (sorted: number[], q: number) => {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos),
    hi = Math.ceil(pos);
  const low = must(sorted[lo], 'un tirage sous le quantile');
  return low + (must(sorted[hi], 'un tirage au-dessus du quantile') - low) * (pos - lo);
};

const firstReach = (series: number[], target: number): number | null => {
  const i = series.findIndex(v => v >= target - 0.005);
  return i >= 0 ? i : null;
};

export const simulate = (input: SimulatorInput): SimulatorResult => {
  const horizon = clampHorizon(input.horizon);
  const scenarios = input.scenarios || [];
  const start = parseISODate(input.today);
  // Un placement sans taux saisi pousse à son rendement supposé, comme au Rendement et au plan solo.
  const grow = (a: SavingsAccount) => growthView(a, input.assumedRates);
  const setup = prepareProjection(input.accounts, start, a => netMonthlyRateSchedule(grow(a), input.fiscal, start));
  const base = setup.base;
  const ctx: PathContext = {
    setup,
    fiscal: input.fiscal,
    split: input.split,
    horizon,
    today: input.today,
    rates: new Map(base.map(a => [a.id, netAnnualRate(grow(a), input.fiscal, start) / 100 / 12])),
    cryptoSoldThisYear: cryptoDisposalsOfYear(base, start.getFullYear(), input.today),
    loanOut: input.loanOut,
    ...(hasLoanTerms(input.loan) ? { loan: input.loan } : {}),
  };

  // Restitution : rien à simuler si elle est faite ou s'il n'y a plus de part parentale.
  const hasParental = base.some(a => a.parentalCapital > 0);
  const done = !!input.restitution?.done || !hasParental;
  const plannedMonth =
    !done && input.restitution?.plannedDate ? monthIndex(input.today, input.restitution.plannedDate) : undefined;
  const restScenario = [...scenarios].reverse().find((s): s is RestitutionScenario => s.kind === 'restitution');
  const scenarioRestMonth = done ? undefined : restScenario ? monthIndex(input.today, restScenario.date) : plannedMonth;

  const planMonthly = Math.max(0, input.monthlyPlan || 0);
  const monthlyScenario = [...scenarios].reverse().find((s): s is MonthlyScenario => s.kind === 'monthly');
  const scenarioMonthly = monthlyScenario ? Math.max(0, monthlyScenario.amount || 0) : planMonthly;
  const pauses = scenarios.filter((s): s is PauseScenario => s.kind === 'pause');
  const paused = (m: number) => pauses.some(p => p.months > 0 && m >= p.month && m < p.month + p.months);
  const purchases = scenarios.filter((s): s is PurchaseScenario => s.kind === 'purchase');
  const prepay = [...scenarios].reverse().find((s): s is PrepayScenario => s.kind === 'prepay');

  const baselinePath = runPath(ctx, { deposit: () => planMonthly, restitutionMonth: plannedMonth, purchases: [] });
  const baseline = baselinePath.series;
  const outcomes: PurchaseOutcome[] = [];
  const scenarioPlan: PathPlan = {
    deposit: m => (paused(m) ? 0 : scenarioMonthly),
    restitutionMonth: scenarioRestMonth,
    purchases,
    prepay,
  };
  const scenarioPath = runPath(ctx, scenarioPlan, outcomes);
  const scenario = scenarioPath.series;

  // Rembourser ou garder placé : le même scénario (achats et pauses compris) avec et sans ce remboursement,
  // jusqu'à la fin du prêt même au-delà de l'horizon choisi, intérêts de livrets pas encore versés compris.
  const prepayOutcome = (): PrepayOutcome | undefined => {
    if (!prepay || !(prepay.amount > 0) || !ctx.loan) return undefined;
    const lastOn = loanPayments(ctx.loan).at(-1)?.date;
    if (!lastOn) return undefined;
    const endMonth = Math.max(prepay.month, monthIndex(input.today, lastOn) + 1);
    const long: PathContext = { ...ctx, horizon: endMonth };
    const repay = runPath(long, scenarioPlan);
    if (!repay.prepay) return undefined;
    const keep = runPath(long, { ...scenarioPlan, prepay: undefined });
    const endOf = (p: PathResult) => must(p.series[endMonth], 'le total à la fin du prêt') + p.pending;
    return { ...repay.prepay, month: prepay.month, endMonth, gapAtEnd: endOf(repay) - endOf(keep) };
  };

  // Fourchette : vos mois passés tirés au sort (avec remise), décalés de l'écart entre le
  // montant du scénario et le plan actuel ; les mois en pause restent à 0.
  const history = (input.history || []).filter(Number.isFinite);
  let bands: { p10: number[]; p50: number[]; p90: number[] } | null = null;
  let bandUnavailable: string | undefined;
  const runs = Math.max(1, Math.round(input.runs ?? DEFAULT_RUNS));
  if (input.band === false) {
    // Courbes seules : la fourchette est calculée à part (écran : après une pause de saisie).
  } else if (history.length < MIN_HISTORY_MONTHS) {
    bandUnavailable =
      history.length === 0
        ? 'Pas encore de mois terminé dans votre suivi : la fourchette apparaîtra après 3 mois.'
        : `Seulement ${history.length} mois terminé${history.length > 1 ? 's' : ''} dans votre suivi : il en faut au moins ${MIN_HISTORY_MONTHS} pour tirer une fourchette.`;
  } else {
    const rng = input.rng ?? mulberry32(input.seed ?? 1);
    const shift = scenarioMonthly - planMonthly;
    const byMonth: number[][] = Array.from({ length: horizon + 1 }, () => []);
    for (let r = 0; r < runs; r++) {
      const draws = Array.from({ length: horizon + 1 }, () =>
        must(history[Math.min(history.length - 1, Math.floor(rng() * history.length))], 'un mois passé tiré'),
      );
      const path = runPath(ctx, {
        ...scenarioPlan,
        deposit: m => (paused(m) ? 0 : must(draws[m], 'le tirage du mois') + shift),
      }).series;
      path.forEach((v, m) => must(byMonth[m], 'les tirages du mois').push(v));
    }
    bands = { p10: [], p50: [], p90: [] };
    for (const vals of byMonth) {
      vals.sort((a, b) => a - b);
      bands.p10.push(quantile(vals, 0.1));
      bands.p50.push(quantile(vals, 0.5));
      bands.p90.push(quantile(vals, 0.9));
    }
  }

  const scenarioAt = (m: number) => must(scenario[m], 'le total du scénario');
  const points: SimPoint[] = baseline.map((b, m) => ({
    month: m,
    date: monthDate(input.today, m),
    baseline: b,
    scenario: scenarioAt(m),
    ...(bands ? { p10: bands.p10[m], p50: bands.p50[m], p90: bands.p90[m] } : {}),
  }));
  const target = input.target && input.target > 0 ? input.target : undefined;
  const inHorizon = (m?: number) => (m !== undefined && m <= horizon ? Math.max(1, m) : undefined);

  const baselineEnd = must(baseline[horizon], "le total à l'horizon");
  const scenarioEnd = scenarioAt(horizon);

  return {
    horizon,
    points,
    start: must(baseline[0], 'le total de départ'),
    baselineEnd,
    scenarioEnd,
    gap: scenarioEnd - baselineEnd,
    monthly: { baseline: planMonthly, scenario: scenarioMonthly },
    restitution: {
      done,
      baselineMonth: inHorizon(plannedMonth),
      scenarioMonth: inHorizon(scenarioRestMonth),
      scenarioIgnored: done && !!restScenario,
    },
    purchases: outcomes,
    closedPeas: scenarioPath.closedPeas,
    prepay: prepayOutcome(),
    goal: target
      ? {
          target,
          baselineMonth: firstReach(baseline, target),
          scenarioMonth: firstReach(scenario, target),
          p50Month: bands ? firstReach(bands.p50, target) : null,
        }
      : undefined,
    band: bands ? { runs, historyMonths: history.length } : null,
    bandUnavailable,
    pendingInterest: { baseline: baselinePath.pending, scenario: scenarioPath.pending },
  };
};
