// ================================================
// FILE: src/lib/projectionEngine.ts
// Moteur unique des projections « selon votre plan », mois par mois. La projection du
// Rendement (projectSavings), le plan solo (buildSoloPlan) et le simulateur « Et si… »
// (simulate) font avancer leurs comptes avec ces mêmes fonctions : à données égales, ils
// donnent le même solde au même mois. La projection de l'Accueil répond à une autre
// question (ce qui a été placé ces 90 derniers jours, lib/home) et le dit à l'écran.
//
// Un mois (étape m, m = 1 pour le mois qui commence) :
// 1. intérêts nets du mois sur le solde réel (part des parents comprise : leurs intérêts
//    vous sont offerts), crédités tout de suite, sauf Livret A, LDDS et LEP : au 31 décembre,
//    intérêts déjà acquis depuis le 1er janvier compris (./yearlyInterest) ;
// 2. restitution du capital des parents si elle tombe ce mois-là : après les intérêts du
//    mois (leur capital les a produits), avant le versement (qui profite de la place libérée) ;
// 3. versement, moins la mensualité du prêt étudiant à votre charge (./loan), réparti par le plan de placement (computePlacementStrategy, plafonds vérifiés
//    sur le solde réel) ; ce qui n'a pas de destination reste sur le compte courant (virtuel
//    s'il n'y en a pas) : compté, jamais perdu.
// Fonctions pures sur un état local (aucun accès au stockage ni à l'horloge), testées.
// ================================================
import { AccountType, FiscalConfig, SavingsAccount } from '../types';
import { computePlacementStrategy, computeWithdrawalTax, depositsAfterWithdrawal, SavingsSplit } from './finance';
import type { LoanOutflows } from './loan';
import { accruedSinceJanuary, applyMonthlyInterest, creditsInterestYearly } from './yearlyInterest';

/** Identifiant du compte courant « virtuel » qui garde l'argent sans destination. */
export const IDLE_ACCOUNT_ID = '__current';

/** Compte projeté : `own` = votre part ; `accrued` = intérêts de livret acquis, pas encore versés. */
export type ProjectedAccount = SavingsAccount & { own: number; accrued: number };

/** Ce qui ne change pas d'une projection à l'autre (calculé une fois, réutilisé par le simulateur). */
export interface ProjectionSetup {
  base: SavingsAccount[];
  accrued: Map<string, number>;
  /** Taux net mensuel (fraction) de chaque compte au mois m (0 = premier mois projeté). */
  rateAt: Map<string, (m: number) => number>;
  /** Mois civil (0-11) du premier mois projeté. */
  firstMonth: number;
  start: Date;
}

export interface ProjectionState {
  accounts: ProjectedAccount[];
  setup: ProjectionSetup;
  /** Versé sans compte où le placer : resté sur le compte courant. */
  unplaced: number;
  /** Versé moins retiré pour le prêt étudiant (runProjection) : le reste de l'écart est des intérêts. */
  deposited: number;
}

/**
 * Prépare une projection qui commence au mois de `start` : immobilier et argent à récupérer
 * exclus (pas de versement possible), intérêts de livrets déjà acquis cette année, taux net de chaque mois
 * (`rateOf`, en pratique netMonthlyRateSchedule de ./projection).
 */
export const prepareProjection = (
  accounts: SavingsAccount[],
  start: Date,
  rateOf: (a: SavingsAccount) => (m: number) => number,
): ProjectionSetup => {
  const base = accounts.filter(a => a.type !== AccountType.IMMOBILIER && a.type !== AccountType.A_RECUPERER);
  return {
    base,
    accrued: accruedSinceJanuary(base, start),
    rateAt: new Map(base.map(a => [a.id, rateOf(a)])),
    firstMonth: start.getMonth(),
    start,
  };
};

/** Nouvel état de départ (copie : les comptes de l'app ne sont jamais modifiés). */
export const startProjection = (setup: ProjectionSetup): ProjectionState => ({
  setup,
  unplaced: 0,
  deposited: 0,
  accounts: setup.base.map(a => ({ ...a, own: a.ownedAmount, accrued: setup.accrued.get(a.id) ?? 0 })),
});

/** Le compte courant qui garde l'argent sans destination (créé, vide, s'il n'y en a pas). */
export const idleAccount = (state: ProjectionState): ProjectedAccount => {
  let cc = state.accounts.find(a => a.type === AccountType.COMPTE_COURANT);
  if (!cc) {
    cc = { id: IDLE_ACCOUNT_ID, name: 'Compte courant', type: AccountType.COMPTE_COURANT, institution: '', totalAmount: 0, ownedAmount: 0, parentalCapital: 0, movements: [], own: 0, accrued: 0 };
    state.accounts.push(cc);
  }
  return cc;
};

/** Étape 1 du mois `m` (1 = premier mois projeté) : intérêts nets, versés au 31/12 pour les livrets. */
export const accrueMonth = (state: ProjectionState, m: number): void => {
  const december = (state.setup.firstMonth + m - 1) % 12 === 11;
  for (const a of state.accounts) {
    if (a.type === AccountType.COMPTE_COURANT) continue;
    const credited = applyMonthlyInterest(a, state.setup.rateAt.get(a.id)?.(m - 1) ?? 0, december);
    a.own += credited;
    // Intérêts déjà NETS de l'impôt de sortie (netAnnualRate) : comptés avec les versements
    // pour qu'un retrait simulé ne les impose pas une seconde fois.
    if (!creditsInterestYearly(a.type) && a.totalDeposits !== undefined) a.totalDeposits += credited;
  }
};

/** Restitution : le capital des parents quitte les comptes (place libérée sous les plafonds). */
export const restituteParentalCapital = (state: ProjectionState): void => {
  for (const a of state.accounts) a.totalAmount = a.own;
};

/** Étape 3 : versement de `amount` réparti par le plan de placement (ou votre répartition). */
export const placeDeposit = (state: ProjectionState, amount: number, fiscal: FiscalConfig, split?: SavingsSplit): void => {
  if (!(amount > 0)) return;
  for (const st of computePlacementStrategy(amount, state.accounts, fiscal, split)) {
    if (st.infoOnly) continue;
    const target = st.accountId ? state.accounts.find(x => x.id === st.accountId) : undefined;
    const a = target || idleAccount(state);
    if (!target) state.unplaced += st.fillAmount;
    a.totalAmount += st.fillAmount; a.own += st.fillAmount;
    if (a.totalDeposits !== undefined) a.totalDeposits += st.fillAmount;
  }
};

const LIQUID_ORDER: AccountType[] = [AccountType.COMPTE_COURANT, AccountType.LDDS, AccountType.LIVRET_A, AccountType.LEP];

/** Épargne bloquée (retraite, salariale) : jamais mobilisée pour un retrait simulé. */
const BLOCKED_TYPES: readonly AccountType[] = [AccountType.PER, AccountType.PEE];

export interface SimulatedWithdrawal {
  /** Comptes d'où l'argent sort (votre part seulement). */
  takenFrom: { accountId: string; name: string; type: AccountType; amount: number }[];
  /** Ce qui manquait : votre part disponible ne suffisait pas (PER/PEE bloqués exclus). */
  shortfall: number;
  /** Impôt sur les gains des placements vendus (inclus dans `takenFrom`). */
  tax: number;
}

/**
 * Versement du mois `m` une fois le prêt étudiant payé (loanOutflows de ./loan) : la paie place d'autant
 * moins, jamais moins que rien ; la réserve sort de l'épargne. Négatif : un retrait.
 */
export const depositAfterLoan = (deposit: number, out: Pick<LoanOutflows, 'pay' | 'reserve'> | undefined, m: number): number =>
  (deposit > 0 ? Math.max(0, deposit - (out?.pay[m] ?? 0)) : deposit) - (out?.reserve[m] ?? 0);

/** Au-delà, un délai n'est plus une prévision. */
const MAX_FILL_MONTHS = 120;

/** Nombre de versements mensuels pour placer `amount` à partir du mois `from`, prêt étudiant déduit ; `null` : jamais, ou trop loin. */
export const monthsToPlace = (amount: number, monthly: number, loanOut?: LoanOutflows, from = 0): number | null => {
  let left = amount;
  for (let n = 1; n <= MAX_FILL_MONTHS; n++) {
    left -= depositAfterLoan(monthly, loanOut, from + n);
    if (left < 0.005) return n;
  }
  return null;
};

/**
 * Retire `amount` NET de VOTRE part : compte courant puis livrets (le moins rémunérateur
 * d'abord), puis les placements disponibles. Jamais la part des parents ni un PER/PEE
 * bloqué. Sur un placement imposable (PEA, AV, crypto), l'impôt sur la part de gains
 * (computeWithdrawalTax) s'ajoute : on retire assez pour que `amount` arrive net.
 */
export const withdrawFromProjection = (
  state: ProjectionState, rates: Map<string, number>, amount: number, fiscal: FiscalConfig, at: Date, cryptoSold: Map<number, number>,
): SimulatedWithdrawal => {
  const rank = (a: ProjectedAccount) => {
    const i = LIQUID_ORDER.indexOf(a.type);
    return i >= 0 ? i : LIQUID_ORDER.length;
  };
  const order = state.accounts.filter(a => !BLOCKED_TYPES.includes(a.type))
    .sort((x, y) => rank(x) - rank(y) || (rates.get(x.id) || 0) - (rates.get(y.id) || 0));
  let left = amount;
  let tax = 0;
  const takenFrom: SimulatedWithdrawal['takenFrom'] = [];
  for (const a of order) {
    if (left <= 0.005) break;
    const own = Math.max(0, a.own);
    if (own <= 0.005) continue;
    const probe = Math.min(left, own);
    // Crypto : l'exonération des 305 € porte sur le total des ventes de l'année civile.
    const year = at.getFullYear();
    const t = computeWithdrawalTax(a, probe, fiscal, at, { cryptoDisposalsThisYear: cryptoSold.get(year) ?? 0 });
    const taxRatio = t.known && probe > 0 ? Math.min(0.99, Math.max(0, 1 - t.net / probe)) : 0;
    const gross = Math.min(own, left / (1 - taxRatio));
    const net = gross * (1 - taxRatio);
    if (a.type === AccountType.CRYPTO) cryptoSold.set(year, (cryptoSold.get(year) ?? 0) + gross);
    if (a.totalDeposits !== undefined) a.totalDeposits = depositsAfterWithdrawal(a.totalDeposits, a.totalAmount, gross);
    a.own -= gross; a.totalAmount -= gross; left -= net; tax += gross - net;
    takenFrom.push({ accountId: a.id, name: a.name, type: a.type, amount: gross });
  }
  return { takenFrom, shortfall: Math.max(0, left), tax };
};

/** Votre épargne projetée (part propre, intérêts de livrets pas encore versés non compris). */
export const projectedTotal = (state: ProjectionState): number => state.accounts.reduce((s, a) => s + a.own, 0);

/**
 * Projection la plus courante : `months` mois de versement `deposit(m)`, restitution au
 * mois `restitutionMonth` (≤ 0 : tout de suite, avant tout intérêt), mensualités du prêt étudiant
 * retirées du versement ou de la réserve (depositAfterLoan). `onMonth` est appelé à
 * la fin de chaque mois (repères du plan solo). Renvoie l'état final.
 */
export const runProjection = (
  setup: ProjectionSetup,
  fiscal: FiscalConfig,
  opts: {
    months: number; deposit: (m: number) => number; split?: SavingsSplit; restitutionMonth?: number;
    /** Mensualités de votre prêt étudiant, par mois (loanOutflows de ./loan). */
    loanOut?: LoanOutflows;
    onMonth?: (state: ProjectionState, m: number) => void;
  },
): ProjectionState => {
  const state = startProjection(setup);
  const rates = new Map(setup.base.map(a => [a.id, setup.rateAt.get(a.id)?.(0) ?? 0]));
  const cryptoSold = new Map<number, number>();
  if (opts.restitutionMonth !== undefined && opts.restitutionMonth <= 0) restituteParentalCapital(state);
  for (let m = 1; m <= opts.months; m++) {
    accrueMonth(state, m);
    if (opts.restitutionMonth === m) restituteParentalCapital(state);
    const net = depositAfterLoan(opts.deposit(m), opts.loanOut, m);
    if (net < 0) {
      const { shortfall } = withdrawFromProjection(state, rates, -net, fiscal, new Date(setup.start.getFullYear(), setup.start.getMonth() + m, 1), cryptoSold);
      state.deposited += net + shortfall;
    } else {
      placeDeposit(state, net, fiscal, opts.split);
      state.deposited += net;
    }
    opts.onMonth?.(state, m);
  }
  return state;
};
