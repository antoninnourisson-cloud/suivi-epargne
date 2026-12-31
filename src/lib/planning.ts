// Planification : épargne de précaution, plan « solo » après la restitution du capital des
// parents, aide à la déclaration de revenus, revue des abonnements. Fonctions pures, testées.
import { clockDate } from './clock';
import { AccountType, FiscalConfig, PayslipRecord, SavingsAccount, Subscription, WorkBenefits } from '../types';
import { accountCeiling, depositRoom, subscriptionMonthlyCost, isMonthlyCharge, SavingsSplit, monthsUntilRestitution } from './finance';
import { netMonthlyRateSchedule } from './projection';
import { parseISODate, formatISODay } from './dates';
import type { LoanOutflows } from './loan';
import { planDeposits, prepareProjection, projectedTotal, runProjection, underCeiling, type ClosedPea } from './projectionEngine';
import { currentAccountBuffer } from './idleCash';
import { growthView } from './performance';
import { sumEuros } from './money';
import { payslipMonths } from './payslipChecks';

// ---------------------------------------------------------------------------
// Épargne de précaution
// ---------------------------------------------------------------------------

/**
 * Comptes disponibles sans délai ni impôt : ce qui compte pour la précaution. Livret
 * bancaire et CEL aussi : retraits libres (garder 300 € sur un CEL).
 */
const EMERGENCY_TYPES = [AccountType.LIVRET_A, AccountType.LDDS, AccountType.LEP, AccountType.LIVRET_BANCAIRE, AccountType.CEL, AccountType.COMPTE_COURANT];
export const DEFAULT_EMERGENCY_MONTHS = 3;

export interface EmergencyFund {
  months: number;
  monthlySpending: number; // charges fixes + argent plaisir
  target: number;
  current: number;         // votre part seulement (le capital des parents n'est pas à vous)
  /** Gardé sur le compte courant pour les dépenses du quotidien : pas compté dans `current` (toujours renseigné par computeEmergencyFund). */
  cashBuffer?: number;
  /** Réservé au prêt étudiant (lib/loan, loanReserveOf) : pas compté dans `current` non plus. */
  reserved?: number;
  missing: number;
  pct: number;
  reached: boolean;
  /**
   * Durée de survie (ex-carte du Pilotage, même chiffre) : l'épargne disponible, placements
   * compris (availableSavingsOf, PAS la base de la jauge), en mois de charges fixes seules
   * (virements fixes, abonnements compris), sans revenu. Absente sans charge fixe.
   */
  survival?: { fixedCharges: number; savings: number; months: number };
}

/**
 * Épargne disponible de la durée de survie, comme l'ancienne carte du Pilotage : votre part sur
 * tous les comptes (placements, assurance vie et comptes courants compris), sauf l'immobilier,
 * l'épargne retraite et salariale bloquée (PER, PEE) et les contrats à échéance.
 */
const availableSavingsOf = (accounts: Pick<SavingsAccount, 'type' | 'ownedAmount' | 'contractEndDate'>[]): number =>
  accounts
    .filter(a => !a.contractEndDate && ![AccountType.IMMOBILIER, AccountType.PER, AccountType.PEE, AccountType.A_RECUPERER].includes(a.type))
    .reduce((s, a) => s + a.ownedAmount, 0);

/**
 * Épargne de précaution disponible (votre part) : livrets et comptes sans délai, plus ce qui
 * dépasse sur les comptes courants le coussin des dépenses du quotidien (`cashBuffer`, un mois
 * et demi de dépenses, le même que l'alerte « argent qui dort ») : un même euro ne sert pas
 * deux fois, aux dépenses du mois et à l'imprévu.
 */
export const emergencySavingsOf = (accounts: Pick<SavingsAccount, 'type' | 'ownedAmount'>[], cashBuffer: number): number => {
  const current = accounts.filter(a => a.type === AccountType.COMPTE_COURANT).reduce((s, a) => s + Math.max(0, a.ownedAmount), 0);
  const others = accounts.filter(a => a.type !== AccountType.COMPTE_COURANT && EMERGENCY_TYPES.includes(a.type)).reduce((s, a) => s + Math.max(0, a.ownedAmount), 0);
  return others + Math.max(0, current - Math.max(0, cashBuffer));
};

export const computeEmergencyFund = (
  accounts: SavingsAccount[],
  monthlySpending: number,
  months: number = DEFAULT_EMERGENCY_MONTHS,
  /** Charges fixes seules (sans le plaisir) : base de la durée de survie. */
  fixedCharges?: number,
  /** Somme réservée au prêt étudiant : elle a déjà un usage. */
  reserved: number = 0
): EmergencyFund | null => {
  if (!(monthlySpending > 0) || !(months > 0)) return null;
  const target = Math.round(monthlySpending * months);
  const cashBuffer = currentAccountBuffer(monthlySpending);
  const current = Math.max(0, emergencySavingsOf(accounts, cashBuffer) - reserved);
  const missing = Math.max(0, target - current);
  const savings = fixedCharges !== undefined && fixedCharges > 0 ? Math.max(0, availableSavingsOf(accounts) - reserved) : 0;
  const survival = fixedCharges !== undefined && fixedCharges > 0 ? { fixedCharges, savings, months: savings / fixedCharges } : undefined;
  return {
    months, monthlySpending, target, current, cashBuffer, missing, pct: Math.min(100, (current / target) * 100), reached: missing <= 0,
    ...(reserved > 0 ? { reserved } : {}),
    ...(survival ? { survival } : {}),
  };
};

/** Durée en toutes lettres, au mois entier inférieur : « moins d'un mois », « 7 mois », « 1 an et 2 mois ». */
export const survivalLabel = (months: number): string => {
  if (!Number.isFinite(months)) return "plus de 10 ans";
  const whole = Math.floor(months);
  if (whole < 1) return "moins d'un mois";
  if (whole >= 120) return "plus de 10 ans";
  const years = Math.floor(whole / 12);
  const rest = whole % 12;
  if (years === 0) return `${whole} mois`;
  const y = `${years} an${years > 1 ? "s" : ""}`;
  return rest === 0 ? y : `${y} et ${rest} mois`;
};

// ---------------------------------------------------------------------------
// Plan « solo » : année par année, après la restitution
// ---------------------------------------------------------------------------

export interface SoloPlanYear {
  year: number;
  total: number;                       // votre épargne au 31 décembre
  byAccount: { accountId: string; name: string; amount: number }[];
}
export interface SoloMilestone { date: string; label: string }
export interface SoloPlan {
  years: SoloPlanYear[]; milestones: SoloMilestone[]; startTotal: number;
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
    years?: number; split?: SavingsSplit; emergencyTarget?: number; cashBuffer?: number;
    /** Rendement supposé des placements sans taux saisi (withAssumedRates), comme au Rendement. */
    assumedRates?: Readonly<Record<string, number>>;
    /** Mensualités de votre prêt étudiant, par mois (loanOutflows de ./loan). */
    loanOut?: LoanOutflows;
    /** Ce qu'il reste à placer ce mois-ci, sa paie déclarée (depositLeftThisMonth de ./payRecords). */
    depositLeft?: number;
    /** Ce qui reste réservé au prêt à la fin du mois `m` (loanReserveAhead de ./loan) : hors de la précaution. */
    reservedAt?: (m: number) => number;
    now?: Date;
  } = {}
): SoloPlan => {
  const years = opts.years ?? 4;
  const now = opts.now ?? clockDate();
  // Mois de la restitution : 0 = déjà passée (le capital part tout de suite).
  const restitutionMonth = monthsUntilRestitution({ plannedDate: restitutionISO }, now) ?? 0;
  // Même moteur que projectSavings et le simulateur (./projectionEngine) : intérêts nets
  // du mois, puis versement réparti. Livret A, LDDS, LEP : intérêts versés au 31 décembre,
  // y compris ceux acquis depuis le 1er janvier, part des parents comprise jusqu'à la
  // restitution (offerts).
  const setup = prepareProjection(accounts, now, a => netMonthlyRateSchedule(growthView(a, opts.assumedRates), fiscal, now));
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
        if (emergencySavingsOf(s.accounts.map(a => ({ ...a, ownedAmount: a.own })), opts.cashBuffer ?? 0) - (opts.reservedAt?.(m) ?? 0) >= opts.emergencyTarget) {
          emergencyNoted = true; milestones.push({ date: formatISODay(date), label: 'Épargne de précaution atteinte' });
        }
      }
      if (m > restitutionMonth && date.getMonth() === 11) {
        out.push({
          year: date.getFullYear(),
          total: Math.round(projectedTotal(s)),
          byAccount: s.accounts.filter(a => a.own > 0.5).map(a => ({ accountId: a.id, name: a.name, amount: Math.round(a.own) })),
        });
      }
    },
  });
  return { years: out, milestones, startTotal: Math.round(startTotal), unplaced: Math.round(state.unplaced), closedPeas: state.closedPeas };
};

// ---------------------------------------------------------------------------
// Revue des abonnements
// ---------------------------------------------------------------------------

export interface SubscriptionReviewRow {
  sub: Subscription;
  yearly: number;
  shareOfPay?: number;          // % de la paie mensuelle
  priceIncrease?: { from: number; to: number; date: string };
  reviewDue: boolean;           // pas confirmé « toujours utile » depuis 6 mois
  cancelBy?: string;            // abonnement annuel : date limite de résiliation
}

const REVIEW_EVERY_DAYS = 182;

export const reviewSubscriptions = (subs: Subscription[], monthlyPay: number, asOf: Date = clockDate()): SubscriptionReviewRow[] => {
  const today = formatISODay(asOf);
  // Un paiement en plusieurs fois s'arrête tout seul : rien à revoir.
  return subs.filter(s => s.active && s.amount > 0 && !s.payments).map(s => {
    const yearly = subscriptionMonthlyCost(s) * 12;
    const hist = s.priceHistory || [];
    const last = hist[hist.length - 1];
    const priceIncrease = last && last.amount < s.amount ? { from: last.amount, to: s.amount, date: last.date } : undefined;
    const reviewedAt = s.reviewedAt ? parseISODate(s.reviewedAt) : undefined;
    const reviewDue = !reviewedAt || (asOf.getTime() - reviewedAt.getTime()) / 86_400_000 >= REVIEW_EVERY_DAYS;
    let cancelBy: string | undefined;
    if (!isMonthlyCharge(s) && s.noticeDays) {
      const anchor = parseISODate(s.anchorDate);
      let next = new Date(anchor);
      const step = s.frequency === 'yearly' ? 12 : s.frequency === 'semiannual' ? 6 : 3;
      while (formatISODay(next) < today) next = new Date(next.getFullYear(), next.getMonth() + step, next.getDate());
      cancelBy = formatISODay(new Date(next.getFullYear(), next.getMonth(), next.getDate() - s.noticeDays));
    }
    return { sub: s, yearly, shareOfPay: monthlyPay > 0 ? (subscriptionMonthlyCost(s) / monthlyPay) * 100 : undefined, priceIncrease, reviewDue, cancelBy };
  }).sort((a, b) => b.yearly - a.yearly);
};

// ---------------------------------------------------------------------------
// Avantages salariaux : chiffres réels des fiches de paie
// ---------------------------------------------------------------------------

export interface BenefitsFromPayslips {
  benefits: WorkBenefits;
  months: number;          // nombre de mois utilisés (les 3 plus récents au plus)
  navigoRefund?: number;   // moyennes mensuelles relevées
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
  const nav = avg('navigoRefund'), meal = avg('mealVouchers'), mut = avg('mutuelleCost');
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const face = current.mealVouchers.faceValue > 0 ? current.mealVouchers.faceValue : 10;
  return {
    months: recent.length,
    navigoRefund: nav, mealVouchersEmployee: meal, mutuelleEmployee: mut,
    benefits: {
      navigo: nav ? { active: true, basePrice: r2(nav / (navigoRate / 100)), refundRate: navigoRate } : { ...current.navigo, active: false },
      // Part salariale constatée : coût = montant retenu (la part patronale n'apparaît pas).
      mutuelle: mut ? { active: true, totalCost: r2(mut), employerRate: 0 } : { ...current.mutuelle, active: false },
      mealVouchers: meal
        ? { active: true, faceValue: face, employerRate: mealRate, daysPerMonth: Math.max(1, Math.round(meal / (face * (1 - mealRate / 100)))) }
        : { ...current.mealVouchers, active: false },
    },
  };
};
