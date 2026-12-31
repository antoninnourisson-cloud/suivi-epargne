// « J'ai besoin d'argent : où le prendre ? » (phase 8, rituel 2), en fonctions pures testées :
// - les comptes où puiser, le moins cher d'abord (needSources, planNeed) : livrets du plus
//   petit taux au plus grand, le LEP en dernier ; ensuite seulement l'assurance vie, puis le
//   PEA de plus de 5 ans. Jamais PER, PEE, PEL, compte à terme, immobilier (ni compte-titres,
//   crypto ou « Autre »), jamais un PEA qu'un retrait fermerait. Votre part seulement : la part
//   des parents n'est jamais touchée (ownedAmount, comme canWithdrawOwn) ;
// - ce que coûte chaque ligne (withdrawalCost) : intérêts perdus d'ici la fin de l'année (même
//   calcul que le reste de l'app, computeAccruedInterest, quinzaines comprises) et impôt d'un
//   retrait d'assurance vie ou de PEA (computeWithdrawalTax) ;
// - le meilleur jour pour un livret (bestWithdrawalDay, avec quinzaineWithdrawalTip), jamais
//   après le jour du besoin ;
// - la phrase de précaution (precautionAfter), avec le calcul de la jauge de l'Accueil.
// Les retraits prévus (config.plannedWithdrawals) sont dans lib/plannedWithdrawals.
import {
  AccountType,
  type AccountMovement,
  type FiscalConfig,
  type PlannedWithdrawalLine,
  type SavingsAccount,
} from '../types';
import { afterBankTax, computeAccruedInterest, computeWithdrawalTax, quinzaineWithdrawalTip, rateOn } from './finance';
import { must } from './must';
import { emergencySavingsOf } from './planning';
import { formatISODay, parseISODate } from './dates';
import { type Cents, ZERO, atLeastZero, fromCents, minus, plus, smallest, toCents } from './cents';

/** Livrets où l'on puise d'abord (retraits libres, sans impôt au retrait). */
const LIVRET_TYPES: readonly AccountType[] = [
  AccountType.LIVRET_BANCAIRE,
  AccountType.LIVRET_A,
  AccountType.LDDS,
  AccountType.CEL,
  AccountType.LEP,
];

/** Votre part sur ces comptes. */
const ownedIn = (list: readonly SavingsAccount[]): Cents => plus(...list.map(a => toCents(a.ownedAmount)));

/** Rang d'un compte : 0 livret, 1 LEP (dernier des livrets), 2 assurance vie, 3 PEA ; null : jamais proposé. */
const needRank = (account: SavingsAccount, fiscal: FiscalConfig, asOf: Date): 0 | 1 | 2 | 3 | null => {
  if (!(toCents(account.ownedAmount) > ZERO)) return null;
  if (account.type === AccountType.LEP) return 1;
  if (LIVRET_TYPES.includes(account.type)) return 0;
  if (account.type === AccountType.ASSURANCE_VIE) return 2;
  // PEA de moins de 5 ans (ou sans date d'ouverture) : un retrait le fermerait.
  if (account.type === AccountType.PEA) return computeWithdrawalTax(account, 1, fiscal, asOf).closesPea ? null : 3;
  return null;
};

export interface WithdrawalCost {
  /** Intérêts que cet argent aurait encore rapportés d'ici le 31 décembre. */
  lostInterest: number;
  /** Impôt et prélèvements sociaux du retrait (assurance vie, PEA) ; 0 pour un livret. */
  tax: number;
  /** false : impôt inconnu (versements cumulés non renseignés). */
  taxKnown: boolean;
  total: number;
}

/** Ce que coûte un retrait de `amount` sur ce compte, fait le jour `dateISO`. */
export const withdrawalCost = (
  account: SavingsAccount,
  amount: number,
  fiscal: FiscalConfig,
  dateISO: string,
): WithdrawalCost => {
  const at = parseISODate(dateISO);
  const year = at.getFullYear();
  const yearEnd = new Date(year + 1, 0, 1);
  const out: AccountMovement = { id: 'besoin-prevu', date: dateISO, amount, label: 'Retrait', type: 'OUT' };
  const kept = computeAccruedInterest(account, year, yearEnd);
  const after = computeAccruedInterest(
    { ...account, totalAmount: account.totalAmount - amount, movements: [...account.movements, out] },
    year,
    yearEnd,
  );
  const lostInterest = afterBankTax(account, Math.max(0, kept - after), year, fiscal).amount;
  let tax = 0;
  let taxKnown = true;
  if (account.type === AccountType.ASSURANCE_VIE || account.type === AccountType.PEA) {
    const w = computeWithdrawalTax(account, amount, fiscal, at);
    taxKnown = w.known;
    tax = w.known ? w.incomeTax + w.socialCharges : 0;
  }
  return { lostInterest, tax, taxKnown, total: lostInterest + tax };
};

/** Comptes où puiser, dans l'ordre proposé (le moins cher d'abord). */
export const needSources = (accounts: SavingsAccount[], fiscal: FiscalConfig, asOf: Date): SavingsAccount[] =>
  accounts.filter(a => needRank(a, fiscal, asOf) !== null);

export interface NeedPlan {
  lines: PlannedWithdrawalLine[];
  /** Ce que votre épargne disponible ne couvre pas (0 si tout est couvert). */
  missing: number;
}

/**
 * Lignes proposées pour un besoin de `amount` le jour `needISO` : à chaque pas, le compte le
 * moins cher (rang, puis taux pour un livret, coût par euro pour un placement) ; à coût égal,
 * celui qui couvre tout le reste, sinon le plus garni (un seul compte plutôt que plusieurs).
 * `reserved` (prêt étudiant) n'est jamais proposé : il reste d'abord sur les livrets, d'où il
 * sortira sans délai ni impôt, puis sur le reste s'ils n'y suffisent pas.
 */
export const planNeed = (
  accounts: SavingsAccount[],
  fiscal: FiscalConfig,
  amount: number,
  todayISO: string,
  needISO: string,
  reserved = 0,
): NeedPlan => {
  const asOf = parseISODate(todayISO);
  const day = needISO > todayISO ? needISO : todayISO;
  let left = atLeastZero(toCents(amount));
  const kept = toCents(reserved);
  const pool = needSources(accounts, fiscal, asOf);
  const lines: PlannedWithdrawalLine[] = [];
  const isLivret = (a: SavingsAccount) => LIVRET_TYPES.includes(a.type);
  const onLivrets = ownedIn(pool.filter(isLivret));
  const elsewhere = ownedIn(pool.filter(a => !isLivret(a)));
  // Ce qu'on peut encore prendre de chaque côté sans toucher à la somme réservée.
  const free = {
    livrets: atLeastZero(minus(onLivrets, kept)),
    others: atLeastZero(minus(elsewhere, atLeastZero(minus(kept, onLivrets)))),
  };
  const side = (a: SavingsAccount) => (isLivret(a) ? 'livrets' : 'others');
  const takeFrom = (a: SavingsAccount) => smallest(left, toCents(a.ownedAmount), free[side(a)]);
  while (left > ZERO && pool.some(a => free[side(a)] > ZERO)) {
    const scored = pool
      .filter(a => free[side(a)] > ZERO)
      .map(a => {
        const rank = needRank(a, fiscal, asOf)!;
        const take = takeFrom(a);
        const key =
          rank <= 1
            ? rateOn(a, parseISODate(day))
            : withdrawalCost(a, fromCents(take), fiscal, day).total / fromCents(take);
        return { a, rank, key, covers: take >= left };
      });
    scored.sort(
      (x, y) =>
        x.rank - y.rank || x.key - y.key || Number(y.covers) - Number(x.covers) || y.a.ownedAmount - x.a.ownedAmount,
    );
    // Même rang et même coût : un compte qui couvre tout passe devant.
    const first = must(scored[0], 'un compte où puiser');
    const tie = scored.filter(s => s.rank === first.rank && Math.abs(s.key - first.key) < 1e-9);
    const pick = tie.find(s => s.covers) ?? first;
    const take = takeFrom(pick.a);
    lines.push({ accountId: pick.a.id, amount: fromCents(take) });
    left = minus(left, take);
    free[side(pick.a)] = minus(free[side(pick.a)], take);
    pool.splice(pool.indexOf(pick.a), 1);
  }
  return { lines, missing: fromCents(left) };
};

const isQuinzaineStart = (iso: string) => {
  const d = parseISODate(iso).getDate();
  return d === 1 || d === 16;
};
const nextDay = (iso: string) => {
  const d = parseISODate(iso);
  return formatISODay(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1));
};

/**
 * Jour conseillé pour retirer : pour un livret réglementé, le dernier 1er ou 16 qui ne tombe
 * pas après le besoin (retiré ce jour-là, l'argent garde les intérêts de la quinzaine
 * précédente), trouvé de proche en proche avec quinzaineWithdrawalTip ; sinon, et pour les
 * autres comptes, le jour du besoin. Aujourd'hui (ou passé) : aujourd'hui.
 */
export const bestWithdrawalDay = (
  account: Pick<SavingsAccount, 'type' | 'interestRate' | 'rateHistory'>,
  amount: number,
  todayISO: string,
  needISO: string,
): string => {
  if (needISO <= todayISO) return todayISO;
  let day: string | null = null;
  let probe = todayISO;
  for (;;) {
    const tip = quinzaineWithdrawalTip(account, amount, parseISODate(isQuinzaineStart(probe) ? nextDay(probe) : probe));
    if (!tip || tip.waitUntil > needISO) break;
    day = tip.waitUntil;
    probe = tip.waitUntil;
  }
  return day ?? needISO;
};

/** Jour d'un retrait prévu : le plus tôt des jours conseillés de ses lignes (jamais après le besoin). */
export const plannedDay = (
  lines: PlannedWithdrawalLine[],
  accounts: SavingsAccount[],
  todayISO: string,
  needISO: string,
): string =>
  lines.reduce(
    (min, l) => {
      const a = accounts.find(x => x.id === l.accountId);
      const d = a ? bestWithdrawalDay(a, l.amount, todayISO, needISO) : needISO;
      return d < min ? d : min;
    },
    needISO > todayISO ? needISO : todayISO,
  );

/** Ce que ces retraits prennent sur la somme réservée au prêt : vos comptes n'en gardent plus assez. */
export const reserveTouched = (
  accounts: SavingsAccount[],
  fiscal: FiscalConfig,
  lines: PlannedWithdrawalLine[],
  reserved: number,
  todayISO: string,
): number => {
  const sources = needSources(accounts, fiscal, parseISODate(todayISO));
  const before = ownedIn(sources);
  const after = minus(
    before,
    ...lines.filter(l => sources.some(a => a.id === l.accountId)).map(l => toCents(l.amount)),
  );
  return fromCents(atLeastZero(minus(smallest(toCents(reserved), before), after)));
};

/**
 * Épargne de précaution après le retrait (même calcul que la jauge de l'Accueil,
 * emergencySavingsOf) : renvoyée seulement si le retrait la fait baisser sous son objectif.
 * L'argent retiré sert au besoin : il n'est pas compté sur le compte courant.
 */
export const precautionAfter = (
  accounts: SavingsAccount[],
  lines: PlannedWithdrawalLine[],
  emergency: { target: number; cashBuffer?: number; reserved?: number } | null | undefined,
): { after: number; target: number } | null => {
  const p = precautionState(accounts, lines, emergency);
  if (!p) return null;
  const after = toCents(p.after);
  return after < toCents(p.target) && after < toCents(p.before) ? { after: p.after, target: p.target } : null;
};

/** Épargne de précaution avant et après le retrait, face à son objectif ; `null` sans objectif connu. */
export const precautionState = (
  accounts: SavingsAccount[],
  lines: PlannedWithdrawalLine[],
  emergency: { target: number; cashBuffer?: number; reserved?: number } | null | undefined,
): { before: number; after: number; target: number } | null => {
  if (!emergency || !(emergency.target > 0)) return null;
  const buffer = emergency.cashBuffer ?? 0;
  const gauge = (list: SavingsAccount[]) => Math.max(0, emergencySavingsOf(list, buffer) - (emergency.reserved ?? 0));
  const before = gauge(accounts);
  const taken = (id: string) => lines.filter(l => l.accountId === id).reduce((s, l) => s + l.amount, 0);
  const after = gauge(accounts.map(a => ({ ...a, ownedAmount: a.ownedAmount - taken(a.id) })));
  return { before, after, target: emergency.target };
};

/**
 * Ce qu'on peut dépenser sans toucher à l'épargne de précaution : ce qui dépasse son objectif
 * (même jauge que l'Accueil et que precautionAfter : un retrait plus petit que cet excédent ne
 * fait jamais passer la précaution sous son objectif). 0 si l'objectif n'est pas atteint ;
 * `null` quand la jauge est absente (aucune dépense connue : pas d'objectif, donc rien à comparer).
 */
export const spendableBeyondPrecaution = (
  emergency: { target: number; current: number } | null | undefined,
): number | null =>
  emergency && emergency.target > 0
    ? fromCents(atLeastZero(minus(toCents(emergency.current), toCents(emergency.target))))
    : null;
