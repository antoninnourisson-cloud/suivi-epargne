// ================================================
// FILE: src/lib/motivation.ts
// Motivation : bons mois, séries, jalons, point de paie et contrôle des fiches
// de paie. Fonctions pures, partagées par l'app et le serveur de notifications.
//
// Garde-fous voulus par l'utilisateur : rien ne récompense un comportement risqué (crypto,
// nombre d'opérations), pas de pression du type « vous allez perdre votre série », pas de
// classement, et tout se désactive (config.gamification === false).
// ================================================
import { accountCeiling } from './finance/ceilings';
import {
  AccountMovement,
  AccountType,
  FiscalConfig,
  PayRecord,
  PayslipRecord,
  SavingsAccount,
  StudentLoan,
} from '../types';
import { isDepositFlow, isSavingsAccount, isSavingsFlow, isWithdrawalFlow, settledMovements } from './finance/savings';
import { round2, signedAmount, sumEuros } from './money';
import { allLoanPayments, loanPaidByPay, type LoanProgress, type LoanReserveMove } from './loan';
import { payWindows, paySavingsMonths, savingsMonthOf, PayCalendarData, PayWindow } from './payCalendar';
import { frozenSavings } from './payRecords';
import { computeEmergencyFund } from './planning';
import { plainEUR } from './format';
import { hasParentalCapital } from './parentalMode';
import { ZERO, plus, signedCents, fromCents, minus, toCents } from './cents';
import { median } from './median';
import { addDays } from './dates';
import { movementsBetween, movementsByDate, movementsWithPay } from './movementIndex';

export const DEFAULT_GOOD_MONTH_THRESHOLD = 500;

/** Mois de répit par année d'épargne, en plus du joker. */
export const RESPITES_PER_YEAR = 2;

/** Mois de répit retenus : lisibles, deux par an au plus (les premiers pris). */
export const validRespites = (months: unknown): string[] => {
  const seen = new Map<string, number>();
  return [...new Set(Array.isArray(months) ? months : [])]
    .filter((k): k is string => typeof k === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(k))
    .sort()
    .filter(k => {
      const n = (seen.get(k.slice(0, 4)) ?? 0) + 1;
      seen.set(k.slice(0, 4), n);
      return n <= RESPITES_PER_YEAR;
    });
};

/** Répits encore disponibles l'année du mois d'épargne `key`. */
export const respitesLeft = (months: unknown, key: string): number =>
  RESPITES_PER_YEAR - validRespites(months).filter(k => k.startsWith(key.slice(0, 4))).length;

/** Rappels qui poussent à épargner ou à mettre à jour : muets pendant un mois de répit. */
const RESPITE_QUIET = ['behind', 'payday-followup', 'stale'];
export const quietInRespite = (reminderKey: string): boolean => {
  const [prefix = ''] = reminderKey.split(':');
  return RESPITE_QUIET.includes(prefix);
};

export interface MotivationConfig {
  gamification?: boolean;
  goodMonthThreshold?: number;
}

export const motivationSettings = (config: MotivationConfig | undefined) => ({
  enabled: config?.gamification !== false,
  threshold:
    config?.goodMonthThreshold && config.goodMonthThreshold > 0
      ? config.goodMonthThreshold
      : DEFAULT_GOOD_MONTH_THRESHOLD,
});

// ---------------------------------------------------------------------------
// Fenêtres de paie : un mois d'épargne, de la paie à la paie suivante (lib/payCalendar)
// ---------------------------------------------------------------------------

/**
 * Les `count` derniers mois d'épargne (le plus ancien d'abord), celui en cours compris : voir
 * payWindows (lib/payCalendar), dont c'est la forme historique.
 */
export const recentPayWindows = (
  today: string,
  paydayDay: number | undefined,
  payslips: Pick<PayslipRecord, 'addedAt' | 'extracted'>[] = [],
  count = 12,
  pays: PayCalendarData['pays'] = [],
): PayWindow[] => payWindows({ paydayDay, payslips, pays }, today, count);

// ---------------------------------------------------------------------------
// Bons mois
// ---------------------------------------------------------------------------

/**
 * Rattachement des versements à un mois d'épargne : `key` est le mois de la fenêtre et
 * `payMonths` le mois d'épargne de chaque paie déclarée (paySavingsMonths).
 */
export interface PayAttribution {
  key: string;
  payMonths: ReadonlyMap<string, string>;
}

/**
 * Le mouvement compte-t-il dans la fenêtre `[start, end)` ? Un versement fait au titre d'une
 * paie connue (`payId`) compte dans le mois d'épargne de cette paie, quelle que soit sa date ;
 * les autres (et tous, sans `attribution`) sont rattachés par leur date.
 */
const inPayWindow = (m: AccountMovement, start: string, end: string, attribution?: PayAttribution): boolean => {
  const payMonth = attribution && m.payId ? attribution.payMonths.get(m.payId) : undefined;
  if (attribution && payMonth !== undefined) return payMonth === attribution.key;
  return m.date >= start && m.date < end;
};
/** Seuls mouvements à regarder pour la fenêtre `[start, end)` : ses jours, et les versements d'une paie faits hors d'elle. */
const windowCandidates = (movements: AccountMovement[], start: string, end: string, attribution?: PayAttribution) => {
  const inside = movementsBetween(movements, start, end);
  const paid = attribution ? movementsWithPay(movements).filter(m => m.date < start || m.date >= end) : [];
  return paid.length > 0 ? [...inside, ...paid] : inside;
};

/** Rattachement des versements de `pays` pour la fenêtre `key` (undefined sans paie déclarée). */
export const payAttribution = (
  key: string,
  pays: Pick<PayRecord, 'id' | 'receivedOn' | 'savingsMonth'>[] | undefined,
): PayAttribution | undefined => (pays && pays.length > 0 ? { key, payMonths: paySavingsMonths(pays) } : undefined);

/**
 * Les fenêtres où l'épargne était suivie : depuis le premier versement (ou « Repartir de zéro »),
 * ou depuis le mois d'épargne de la première paie dont un versement est noté (il peut être daté
 * d'après la fin de ce mois). Avant, rien n'était enregistré : ce ne sont pas des mois à 0 €.
 */
export const trackedWindows = (
  accounts: { type: AccountType; movements: AccountMovement[] }[],
  trackingStartISO: string | undefined,
  pays: Pick<PayRecord, 'id' | 'receivedOn' | 'savingsMonth'>[] | undefined,
): ((w: { key: string; end: string }) => boolean) => {
  const from = savingsTrackingFrom(accounts, trackingStartISO);
  const payMonths = paySavingsMonths(pays);
  const firstKey = accounts
    .filter(a => isSavingsAccount(a.type))
    .flatMap(a =>
      movementsWithPay(a.movements).flatMap(m =>
        m.payId && isSavingsFlow(m, trackingStartISO) ? (payMonths.get(m.payId) ?? []) : [],
      ),
    )
    .sort()[0];
  return w => (from !== undefined && w.end > from) || (firstKey !== undefined && w.key >= firstKey);
};

/**
 * Argent mis de côté (part propre) entre `start` inclus et `end` exclu, sans dépasser `today`.
 * Avec `attribution`, les versements faits au titre d'une paie comptent dans son mois
 * d'épargne (voir inPayWindow).
 */
export const savedBetween = (
  accounts: { type: AccountType; movements: AccountMovement[] }[],
  start: string,
  end: string,
  today: string,
  trackingStartISO?: string,
  attribution?: PayAttribution,
): number => {
  let total = ZERO;
  for (const a of accounts) {
    if (!isSavingsAccount(a.type)) continue;
    for (const m of windowCandidates(a.movements, start, end, attribution)) {
      if (!isSavingsFlow(m, trackingStartISO) || m.date > today || !inPayWindow(m, start, end, attribution)) continue;
      total = plus(total, signedCents(m));
    }
  }
  return fromCents(total);
};

/** Dès dix jours avant le prélèvement, un retrait de l'épargne est celui de la réserve (le rappel part trois jours avant). */
const RESERVE_LEAD_DAYS = 10;

/**
 * Argent réellement sorti de l'épargne pour chaque mensualité payée par la réserve, daté du jour où il
 * est sorti : souvent quelques jours avant le prélèvement, donc parfois le mois d'épargne d'avant.
 * Jamais plus que la mensualité ; un virement pas encore noté ne compte pas.
 */
export const loanReserveMoves = (
  loan: StudentLoan | undefined,
  accounts: { type: AccountType; movements: AccountMovement[] }[],
  today: string,
  trackingStartISO?: string,
): LoanReserveMove[] => {
  // Chaque retrait n'a qu'une mensualité : la période de l'une finit où commence celle de la suivante.
  const due = (loan ? allLoanPayments(loan) : [])
    .map((p, i, all) => ({
      p,
      from: addDays(p.date, -RESERVE_LEAD_DAYS),
      to: addDays(all[i + 1]?.date ?? addDays(p.date, 31), -RESERVE_LEAD_DAYS),
    }))
    .filter(d => d.p.by === 'reserve' && d.from <= today);
  if (due.length === 0) return [];
  // Un virement entre deux comptes d'épargne ne sort pas : ses deux moitiés s'annulent.
  const flows = new Map<string, { date: string; out: number }>();
  for (const a of accounts) {
    if (!isSavingsAccount(a.type)) continue;
    for (const m of a.movements) {
      if (
        !isSavingsFlow(m, trackingStartISO) ||
        m.date > today ||
        (!m.linkId && !isWithdrawalFlow(m, trackingStartISO))
      )
        continue;
      const key = m.linkId ?? m.id;
      flows.set(key, { date: m.date, out: round2((flows.get(key)?.out ?? 0) - signedAmount(m)) });
    }
  }
  const withdrawals = [...flows.values()].filter(f => f.out > 0).sort((x, y) => x.date.localeCompare(y.date));
  return due.flatMap(({ p, from, to }) => {
    let left = p.amount;
    return withdrawals
      .filter(w => w.date >= from && w.date < to)
      .flatMap(w => {
        const amount = Math.min(left, w.out);
        left = round2(left - amount);
        return amount > 0 ? [{ date: w.date, amount, dueOn: p.date }] : [];
      });
  });
};

/** Prêt étudiant remboursé par vous pendant une fenêtre : pris sur la paie, ou sorti de la réserve (`moves`). */
export const loanRepaid = (
  loan: StudentLoan | undefined,
  moves: readonly LoanReserveMove[],
  w: { start: string; end: string },
  today: string,
): { pay: number; reserve: number } => ({
  pay: loan ? loanPaidByPay(loan, w.start, w.end, today) : 0,
  reserve: sumEuros(moves.filter(m => m.date >= w.start && m.date < w.end).map(m => m.amount)),
});

/** Cinquante ans de mois d'épargne : une date folle ne fait pas tourner le calcul sans fin. */
const MAX_WINDOWS = 600;

/**
 * Épargne de chaque mois d'épargne de `fromKey` à `toKey` ('YYYY-MM', inclus), déjà ouvert à
 * `today`, le plus ancien d'abord : « Votre année » (mois par mois, meilleur mois) et « Demander
 * à Pécule ». Une paie reçue le 27 décembre ouvre l'épargne de janvier de l'année suivante ; sans
 * jour de paie ni paie déclarée, ce sont les mois civils. Les mois d'avant le suivi n'y sont pas
 * (trackedWindows) ; un mois suivi sans versement y est, à 0 €.
 */
export const savingsByMonth = (input: {
  accounts: { type: AccountType; movements: AccountMovement[] }[];
  today: string;
  paydayDay?: number;
  payslips?: Pick<PayslipRecord, 'addedAt' | 'extracted'>[];
  pays?: PayCalendarData['pays'];
  trackingStartISO?: string;
  fromKey: string;
  toKey: string;
}): { key: string; start: string; end: string; saved: number }[] => {
  const [fy = NaN, fm = NaN] = input.fromKey.split('-').map(Number);
  const [ty = NaN, tm = NaN] = input.today.split('-').map(Number);
  // Assez de fenêtres pour remonter jusqu'à `fromKey` (une de plus : le mois d'épargne en cours
  // peut avoir la clé du mois suivant).
  const count = Math.min(MAX_WINDOWS, Math.max(1, (ty - fy) * 12 + (tm - fm) + 2));
  const tracked = trackedWindows(input.accounts, input.trackingStartISO, input.pays);
  return payWindows({ paydayDay: input.paydayDay, payslips: input.payslips, pays: input.pays }, input.today, count)
    .filter(w => w.key >= input.fromKey && w.key <= input.toKey && tracked(w))
    .map(w => ({
      key: w.key,
      start: w.start,
      end: w.end,
      saved: savedBetween(
        input.accounts,
        w.start,
        w.end,
        input.today,
        input.trackingStartISO,
        payAttribution(w.key, input.pays),
      ),
    }));
};

export interface MonthResult extends PayWindow {
  saved: number;
  /** Prêt étudiant remboursé pendant cette fenêtre (loanRepaid) : compte pour le bon mois. */
  loan?: number;
  good: boolean;
  /** Fenêtre en cours (pas encore terminée). */
  inProgress: boolean;
  /** Fenêtre ratée couverte par le joker de l'année : elle ne casse pas la série. */
  joker?: boolean;
  /** Mois de répit choisi : il ne compte pas comme un bon mois, mais ne casse pas la série. */
  respite?: boolean;
}

export interface GoodMonthsSummary {
  threshold: number;
  /** Les derniers mois d'épargne suivis (`count`), le plus ancien d'abord. Tout le reste porte sur TOUT le suivi. */
  months: MonthResult[];
  current?: MonthResult;
  /** Série en cours : fenêtres terminées réussies d'affilée (le mois en cours compte dès qu'il est acquis). */
  streak: number;
  bestStreak: number;
  goodCount: number;
  /** Clé du dernier bon mois. */
  lastGood?: string;
  /** Années dont le joker a déjà servi. */
  jokersUsed: string[];
}

/**
 * Début du suivi de l'épargne : premier versement d'épargne, ou « Repartir de zéro » s'il est
 * plus récent (undefined : rien encore). Avant cette date, rien n'était enregistré.
 */
export const savingsTrackingFrom = (
  accounts: { type: AccountType; movements: AccountMovement[] }[],
  trackingStartISO?: string,
): string | undefined => {
  const firstFlow = accounts
    .filter(a => isSavingsAccount(a.type))
    .flatMap(a => movementsByDate(a.movements).find(m => isSavingsFlow(m, trackingStartISO))?.date ?? [])
    .sort()[0];
  return [firstFlow, trackingStartISO]
    .filter((d): d is string => !!d)
    .sort()
    .pop();
};

/**
 * Bons mois (« Novembre : bon mois »). Série, record et jokers se calculent sur tout le suivi, seuls
 * les `count` derniers mois sont rendus : une année qui sort de l'affichage ne rend ni un joker déjà
 * utilisé, ni un record. Les fenêtres d'avant le suivi ne comptent pas (trackedWindows) : on
 * ne pénalise pas les mois d'avant l'app. Un mois raté par an est couvert par un joker : l'année
 * est celle du mois d'épargne (la paie du 27 décembre, épargne de janvier, compte l'année d'après).
 */
export const computeGoodMonths = (input: {
  accounts: { type: AccountType; movements: AccountMovement[] }[];
  today: string;
  paydayDay?: number;
  payslips?: Pick<PayslipRecord, 'addedAt' | 'extracted'>[];
  /** Paies déclarées : début des mois d'épargne et rattachement des versements (payId). */
  pays?: PayCalendarData['pays'];
  threshold?: number;
  trackingStartISO?: string;
  /** Mois de répit (config.respiteMonths). */
  respite?: string[];
  /** Prêt étudiant : le rembourser compte comme mettre de côté. */
  loan?: StudentLoan;
  count?: number;
}): GoodMonthsSummary => {
  const threshold = input.threshold ?? DEFAULT_GOOD_MONTH_THRESHOLD;
  const trackingFrom = savingsTrackingFrom(input.accounts, input.trackingStartISO);
  const [ty = NaN, tm = NaN] = input.today.split('-').map(Number);
  const [fy = NaN, fm = NaN] = (trackingFrom ?? input.today).split('-').map(Number);
  // Un versement peut compter pour la paie d'avant (payId) : deux mois de marge.
  const all = Math.min(MAX_WINDOWS, Math.max(1, (ty - fy) * 12 + (tm - fm) + 3));
  const windows = payWindows(
    { paydayDay: input.paydayDay, payslips: input.payslips, pays: input.pays },
    input.today,
    all,
  ).filter(trackedWindows(input.accounts, input.trackingStartISO, input.pays));

  const respites = new Set(validRespites(input.respite));
  const moves = loanReserveMoves(input.loan, input.accounts, input.today, input.trackingStartISO);
  const months: MonthResult[] = windows.map(w => {
    const saved = savedBetween(
      input.accounts,
      w.start,
      w.end,
      input.today,
      input.trackingStartISO,
      payAttribution(w.key, input.pays),
    );
    const repaid = loanRepaid(input.loan, moves, w, input.today);
    const loan = round2(repaid.pay + repaid.reserve);
    const good = saved + loan >= threshold - 0.004;
    return {
      ...w,
      saved,
      good,
      inProgress: input.today < w.end,
      ...(loan > 0 ? { loan } : {}),
      ...(!good && respites.has(w.key) ? { respite: true } : {}),
    };
  });

  let streak = 0,
    bestStreak = 0;
  const jokersUsed: string[] = [];
  for (const m of months) {
    if (m.good) {
      streak++;
      bestStreak = Math.max(bestStreak, streak);
      continue;
    }
    if (m.inProgress || m.respite) continue; // pas encore joué, ou répit : ne casse rien
    const year = m.key.slice(0, 4);
    if (!jokersUsed.includes(year) && streak > 0) {
      jokersUsed.push(year);
      m.joker = true;
      continue;
    }
    streak = 0;
  }
  const good = months.filter(m => m.good);
  const lastGood = good.at(-1);
  return {
    threshold,
    months: months.slice(-(input.count ?? 12)),
    current: months.find(m => m.inProgress),
    streak,
    bestStreak,
    goodCount: good.length,
    ...(lastGood ? { lastGood: lastGood.key } : {}),
    jokersUsed,
  };
};

// ---------------------------------------------------------------------------
// Jalons
// ---------------------------------------------------------------------------

export interface Milestone {
  id: string;
  title: string;
  detail: string;
  achieved: boolean;
  /** Avancement vers le jalon, de 0 à 1 (absent si sans objet). */
  progress?: number;
}

export const SAVINGS_TIERS = [10_000, 25_000, 50_000, 100_000];
const STREAK_TIERS = [3, 6, 12];
const LIVRETS = [AccountType.LIVRET_A, AccountType.LDDS, AccountType.LEP];

const eur = plainEUR;

export const computeMilestones = (input: {
  /** Pour le plafond légal des livrets. */
  fiscalConfig: Pick<FiscalConfig, 'ceilings'>;
  accounts: SavingsAccount[];
  /** Épargne nette affichée sur l'Accueil (part propre). */
  mySavings: number;
  monthlySpending: number;
  goodMonths: GoodMonthsSummary;
  rfrByYear?: Record<string, number>;
  restitutionDoneOn?: string;
  /** Avancement du prêt étudiant (lib/loan, loanProgress). */
  loan?: LoanProgress;
  /** Somme réservée au prêt étudiant : hors de l'épargne de précaution, comme sur sa jauge. */
  reserved?: number;
}): Milestone[] => {
  const { accounts, mySavings, goodMonths } = input;
  const list: Milestone[] = [];

  list.push({
    id: 'good-month-1',
    title: 'Premier bon mois',
    detail: `Au moins ${eur(goodMonths.threshold)} mis de côté sur une paie.`,
    achieved: goodMonths.goodCount > 0,
    progress: Math.min(1, Math.max(0, monthEffort(goodMonths.current) / goodMonths.threshold)),
  });
  for (const n of STREAK_TIERS) {
    list.push({
      id: `streak-${n}`,
      title: `${n} bons mois d'affilée`,
      detail: 'Un joker par an couvre un mois plus difficile.',
      achieved: goodMonths.bestStreak >= n,
      progress: Math.min(1, goodMonths.streak / n),
    });
  }
  for (const months of [3, 6]) {
    const fund = computeEmergencyFund(accounts, input.monthlySpending, months, undefined, input.reserved);
    if (!fund) continue;
    list.push({
      id: `emergency-${months}`,
      title: `Épargne de précaution : ${months} mois`,
      detail: `${eur(fund.target)} disponibles tout de suite pour faire face à l'imprévu.`,
      achieved: fund.reached,
      progress: Math.min(1, fund.pct / 100),
    });
  }
  const livrets = accounts
    .filter(a => LIVRETS.includes(a.type))
    .map(a => ({ name: a.name, amount: a.totalAmount, ceiling: accountCeiling(a, input.fiscalConfig) }));
  if (livrets.length > 0) {
    const best = livrets.reduce((b, a) => (a.amount / a.ceiling > b.amount / b.ceiling ? a : b));
    list.push({
      id: 'livret-full',
      title: 'Un livret au plafond',
      detail: `${best.name} : ${eur(best.amount)} sur ${eur(best.ceiling)}.`,
      achieved: livrets.some(a => a.amount >= a.ceiling - 0.5),
      progress: Math.min(1, best.amount / best.ceiling),
    });
  }
  for (const tier of SAVINGS_TIERS) {
    list.push({
      id: `savings-${tier}`,
      title: `${eur(tier)} d'épargne`,
      // Mode solo (après la restitution) : plus de mention des parents.
      detail: hasParentalCapital(accounts) ? 'Votre part, hors capital de vos parents.' : 'Le total de vos comptes.',
      achieved: mySavings >= tier,
      progress: Math.min(1, Math.max(0, mySavings / tier)),
    });
  }
  if (input.loan && input.loan.total > 1) {
    const { paid, total } = input.loan;
    const half = Math.ceil(total / 2);
    const detail = `${paid} mensualité${paid > 1 ? 's' : ''} sur ${total} depuis que Pécule suit votre prêt.`;
    list.push({
      id: 'loan-half',
      title: 'Prêt étudiant : la moitié',
      detail,
      achieved: paid >= half,
      progress: Math.min(1, paid / half),
    });
    list.push({
      id: 'loan-done',
      title: 'Prêt étudiant remboursé',
      detail,
      achieved: paid >= total,
      progress: paid / total,
    });
  }
  list.push({
    id: 'tax-notice',
    title: "Avis d'imposition importé",
    detail: "Pécule vérifie votre droit au LEP d'après votre revenu fiscal de référence.",
    achieved: Object.values(input.rfrByYear || {}).some(v => v > 0),
  });
  if (input.restitutionDoneOn) {
    // Premier mois d'épargne « solo » : celui que la règle du 15 donne à la date de restitution.
    // Restitution le 1er janvier 2027 : l'épargne de janvier (paie du 27 décembre) compte déjà,
    // même si sa fenêtre s'est ouverte quelques jours avant.
    const soloFrom = savingsMonthOf(input.restitutionDoneOn);
    list.push({
      id: 'solo-month',
      title: 'Premier bon mois en solo',
      detail: "Un bon mois depuis que toute l'épargne de l'app est à vous.",
      achieved: goodMonths.lastGood !== undefined && goodMonths.lastGood >= soloFrom,
    });
  }
  return list;
};

/** Prochain jalon à viser : le plus avancé parmi ceux qui ne sont pas atteints. */
export const nextMilestone = (milestones: Milestone[]): Milestone | undefined =>
  milestones
    .filter(m => !m.achieved && m.progress !== undefined)
    .sort((a, b) => (b.progress ?? 0) - (a.progress ?? 0))[0];

// ---------------------------------------------------------------------------
// Point de paie : bilan du mois d'épargne précédent (« Bilan d'octobre »)
// ---------------------------------------------------------------------------

/** Mis de côté et prêt remboursé : ce que le seuil d'un bon mois regarde. */
export const monthEffort = (m: Pick<MonthResult, 'saved' | 'loan'> | undefined): number =>
  round2((m?.saved ?? 0) + (m?.loan ?? 0));

export interface PayReview {
  /** Mois d'épargne ('YYYY-MM') : clé des points de paie validés (config.payReviewsDone). */
  key: string;
  /** Mois de versement de la paie (clés `recap:` des notifications du serveur). */
  payMonth: string;
  start: string;
  end: string;
  saved: number;
  /** Prêt étudiant remboursé ce mois-là, compté pour le bon mois. */
  loan?: number;
  threshold: number;
  good: boolean;
  joker: boolean;
  respite?: boolean;
  plan?: number;
  deposits: number;
  withdrawals: number;
  /** Variations de valeur des placements (hors épargne versée). */
  valuation: number;
  byAccount: { accountId: string; name: string; net: number }[];
  /** Moyenne des mois terminés d'avant (six au plus), dès trois mois. */
  usual?: { average: number; months: number };
  insight: string;
  action?: { label: string; view: 'pilot' | 'accounts' | 'update' };
}

/**
 * Bilan de la dernière fenêtre de paie terminée, à proposer une fois (jusqu'à ce que
 * l'utilisateur le valide). `undefined` s'il n'y a pas encore de paie terminée.
 */
export const computePayReview = (input: {
  accounts: SavingsAccount[];
  goodMonths: GoodMonthsSummary;
  today: string;
  /** Ce que le prêt a pris dans la réserve ce mois-là (loanReserveOut) : l'objectif baisse d'autant. */
  reserveOut?: (month: string) => number;
  trackingStartISO?: string;
  /** Paies déclarées : leurs versements (payId) comptent dans leur mois d'épargne, et leur plan figé donne l'objectif. */
  pays?: (Pick<PayRecord, 'id' | 'receivedOn' | 'savingsMonth'> & Partial<Pick<PayRecord, 'kind' | 'lines'>>)[];
}): PayReview | undefined => {
  const done = input.goodMonths.months.filter(m => !m.inProgress);
  const last = done[done.length - 1];
  if (!last) return undefined;
  let deposits = ZERO,
    withdrawals = ZERO,
    valuation = ZERO;
  const byAccount: PayReview['byAccount'] = [];
  const attribution = payAttribution(last.key, input.pays);
  for (const a of input.accounts) {
    if (!isSavingsAccount(a.type)) continue;
    let net = ZERO;
    for (const m of settledMovements(a.movements)) {
      if (m.kind === 'valuation') {
        if (m.date >= last.start && m.date < last.end) valuation = plus(valuation, signedCents(m));
        continue;
      }
      if (
        !isSavingsFlow(m, input.trackingStartISO) ||
        m.date > input.today ||
        !inPayWindow(m, last.start, last.end, attribution)
      )
        continue;
      const v = signedCents(m);
      net = plus(net, v);
      // Versement noté en trop : il diminue les versements, ce n'est pas un retrait.
      if (isDepositFlow(m)) deposits = plus(deposits, v);
      else withdrawals = minus(withdrawals, v);
    }
    if (net !== ZERO) byAccount.push({ accountId: a.id, name: a.name, net: fromCents(net) });
  }
  // Correction plus grande que les versements du mois : le reste a bien fait baisser l'épargne.
  if (deposits < ZERO) {
    withdrawals = minus(withdrawals, deposits);
    deposits = ZERO;
  }
  byAccount.sort((x, y) => y.net - x.net);
  const before = done.slice(0, -1).slice(-6);
  const usual =
    before.length >= 3
      ? { average: before.reduce((s, m) => s + m.saved, 0) / before.length, months: before.length }
      : undefined;
  const threshold = input.goodMonths.threshold;
  // L'objectif de ce mois-là, figé avec sa paie : le plan d'aujourd'hui a pu changer depuis.
  const goal = round2((frozenSavings(input.pays, last.key) ?? 0) - (input.reserveOut?.(last.key) ?? 0));
  const plan = goal > 0 ? goal : undefined;
  let insight: string;
  let action: PayReview['action'];
  if (last.respite)
    insight = `Mois de répit${last.saved >= 1 ? ` : ${eur(last.saved)} mis de côté quand même` : ''}. La série continue.`;
  else if (last.good && last.loan)
    insight =
      last.saved >= 1
        ? `Bon mois : ${eur(last.saved)} mis de côté et ${eur(last.loan)} de prêt remboursés.`
        : last.saved > -1
          ? `Bon mois : ${eur(last.loan)} de prêt remboursés.`
          : `Bon mois : ${eur(monthEffort(last))} mis de côté, avant la mensualité du prêt.`;
  else if (last.good && plan && last.saved >= plan)
    insight = `Objectif tenu : ${eur(last.saved - plan)} de plus que prévu.`;
  else if (last.good) insight = `Bon mois : ${eur(last.saved)} mis de côté.`;
  else if (withdrawals > ZERO && deposits >= toCents(threshold))
    insight = `Les retraits (${eur(fromCents(withdrawals))}) ont fait passer ce mois sous ${eur(threshold)}.`;
  else insight = `Il a manqué ${eur(Math.max(0, threshold - monthEffort(last)))} pour un bon mois.`;
  if (!last.good && !last.respite) action = { label: 'Voir quoi placer', view: 'pilot' };
  return {
    key: last.key,
    payMonth: last.payMonth,
    start: last.start,
    end: last.end,
    saved: last.saved,
    ...(last.loan ? { loan: last.loan } : {}),
    threshold,
    good: last.good,
    joker: !!last.joker,
    ...(last.respite ? { respite: true } : {}),
    plan,
    deposits: fromCents(deposits),
    withdrawals: fromCents(withdrawals),
    valuation: fromCents(valuation),
    byAccount,
    ...(usual ? { usual } : {}),
    insight,
    action,
  };
};

// ---------------------------------------------------------------------------
// Contrôle des fiches de paie
// ---------------------------------------------------------------------------

export interface PayslipAnomaly {
  payslipId: string;
  period: string;
  field: 'netPaid' | 'netAmount' | 'grossAmount';
  label: string;
  value: number;
  median: number;
  /** Écart relatif, signé (0,18 = +18 %). */
  delta: number;
}

const FIELDS: { field: PayslipAnomaly['field']; label: string }[] = [
  { field: 'netPaid', label: 'Net payé' },
  { field: 'netAmount', label: 'Net à payer avant impôt' },
  { field: 'grossAmount', label: 'Salaire brut' },
];
/** Seuils d'alerte : plus de 15 % ET plus de 50 € d'écart avec la médiane. */
const ANOMALY_RATIO = 0.15;
const ANOMALY_MIN_EUR = 50;

/**
 * Fiches qui s'écartent nettement des six précédentes (médiane), champ par champ : un seul
 * signalement par fiche, sur le premier champ en écart (net payé d'abord). Il faut au moins
 * trois fiches précédentes pour juger. Prime, heures supplémentaires ou absence expliquent
 * souvent l'écart : c'est une invitation à vérifier, pas une erreur. Une fiche qui « s'ajoute » (rappel
 * de salaire, deuxième employeur) n'est pas la paie habituelle : ni jugée, ni prise pour repère.
 */
export const detectPayslipAnomalies = (payslips: PayslipRecord[]): PayslipAnomaly[] => {
  const sorted = payslips
    .filter(p => p.reviewed && !p.addsToPeriod && p.extracted?.period)
    .sort((a, b) => (a.extracted.period as string).localeCompare(b.extracted.period as string));
  const out: PayslipAnomaly[] = [];
  sorted.forEach((p, i) => {
    const previous = sorted.slice(Math.max(0, i - 6), i);
    for (const { field, label } of FIELDS) {
      const value = p.extracted[field];
      const history = previous.map(q => q.extracted[field]).filter((v): v is number => typeof v === 'number' && v > 0);
      if (typeof value !== 'number' || value <= 0 || history.length < 3) continue;
      const med = median(history);
      const gap = value - med;
      if (Math.abs(gap) >= ANOMALY_MIN_EUR && Math.abs(gap) / med > ANOMALY_RATIO) {
        out.push({
          payslipId: p.id,
          period: p.extracted.period as string,
          field,
          label,
          value,
          median: round2(med),
          delta: gap / med,
        });
        break;
      }
    }
  });
  return out;
};
