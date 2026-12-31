// Restitution du capital des parents.
// Partie de src/lib/finance.ts (qui réexporte tout) : importez depuis '../finance'.
import { clockDate } from '../clock';
import { AccountType, AccountMovement, FiscalConfig, ParentalRestitution, SavingsAccount } from '../../types';
import { daysBetween, formatISODay, parseISODate } from '../dates';
import { round2 } from '../money';
import { existedAt } from './availability';
import { afterBankTax, computeAccruedInterest, parentalInterestView } from './interest';
import { SavingsSplit } from './placement';

// ---------------------------------------------------------------------------
// Restitution du capital parental
// ---------------------------------------------------------------------------

export interface RestitutionRow {
  accountId: string;
  name: string;
  type: AccountType;
  amount: number; // capital parental à rendre
  interest: number; // intérêts produits par ce capital et offerts, années de `interests` réunies
  lostVsBest: number; // intérêts perdus par rapport à `bestDate`
}

export interface RestitutionPlan {
  /** Intérêts offerts, année par année : la dernière année entière (créditée au 31 décembre), puis celle du retrait jusqu'à sa date. Jamais une année à 0 €. */
  interests: { year: number; amount: number }[];
  /** 1er janvier suivant, seulement s'il est proche : l'année en cours sera acquise en entier. */
  bestDate?: string;
  rows: RestitutionRow[];
  total: number;
  totalInterest: number;
  totalLost: number;
}

/** Au-delà d'environ trois mois, on ne conseille plus d'attendre le 1er janvier. */
const WORTH_WAITING_DAYS = 100;

/** Date conseillée : le 1er janvier qui suit (les livrets créditent l'année au 31/12), s'il est proche ; sinon aucune. */
export const suggestedRestitutionDate = (asOfDate: Date = clockDate()): string | undefined => {
  const next = new Date(asOfDate.getFullYear() + 1, 0, 1);
  return daysBetween(asOfDate, next) <= WORTH_WAITING_DAYS ? formatISODay(next) : undefined;
};

/**
 * Restitution faite, prévue, ou à prévoir : la date choisie, sinon celle conseillée tant que les parents ont du
 * capital ici. Sans rien à rendre : `undefined`.
 */
export const expectedRestitution = (
  accounts: readonly Pick<SavingsAccount, 'parentalCapital'>[],
  restitution: ParentalRestitution | undefined,
  today: Date,
): { done?: boolean; plannedDate?: string } | undefined => {
  if (restitution?.done?.date) return { done: true };
  const plannedDate =
    restitution?.plannedDate ??
    (accounts.some(a => a.parentalCapital > 0) ? suggestedRestitutionDate(today) : undefined);
  return plannedDate ? { plannedDate } : undefined;
};

/**
 * Ce que rapporte le capital parental jusqu'à la date de retrait, et ce qu'un retrait juste
 * avant le 1er janvier ferait perdre. La dernière année entière est acquise dès le 1er janvier,
 * que l'argent parte le 1er, le 4 ou en mars ; celle du retrait s'y ajoute. Une année où l'app ne
 * suivait pas encore le compte n'est pas chiffrée. Même calcul que le reste de l'app
 * (computeAccruedInterest) sur la seule part des parents : taux datés (rateHistory),
 * mouvements parentaux à leur date, règle des quinzaines pour les livrets (un retrait ne
 * rapporte plus rien depuis le dernier 1er ou 16), prorata journalier sinon, après ce que la
 * banque retient sur un compte imposé chaque année (afterBankTax). Ce montant est figé dans le
 * relevé de restitution : il ne doit pas dépendre du seul taux du jour.
 */
export const computeRestitutionPlan = (
  accounts: SavingsAccount[],
  plannedDateISO: string,
  fiscalConfig: FiscalConfig,
): RestitutionPlan => {
  const planned = parseISODate(plannedDateISO);
  const year = planned.getFullYear();
  const bestDate = suggestedRestitutionDate(planned);
  // Intérêts d'une année produits par la part des parents, avec ou sans le retrait prévu.
  const parentalInterest = (a: SavingsAccount, of: number, withdrawal: boolean) => {
    const yearEnd = new Date(of + 1, 0, 1);
    const out: AccountMovement[] = withdrawal
      ? [
          {
            id: 'restitution-prevue',
            date: plannedDateISO,
            amount: a.parentalCapital,
            label: RESTITUTION_LABEL,
            type: 'OUT',
          },
        ]
      : [];
    const view = parentalInterestView(a);
    const parental = computeAccruedInterest(
      {
        ...view,
        totalAmount: withdrawal ? 0 : view.totalAmount,
        movements: [...view.movements, ...out],
      },
      of,
      yearEnd,
    );
    // Garde-fou, comme computeCreditedParentalInterest : jamais plus que le compte entier.
    const whole = computeAccruedInterest(
      {
        ...a,
        totalAmount: withdrawal ? a.totalAmount - a.parentalCapital : a.totalAmount,
        movements: [...a.movements, ...out],
      },
      of,
      yearEnd,
    );
    return afterBankTax(a, Math.max(0, Math.min(parental, whole)), of, fiscalConfig).amount;
  };
  const detailed = accounts
    .filter(a => a.parentalCapital > 0)
    .map(a => {
      const before = existedAt(a, `${year - 1}-12-31`) ? parentalInterest(a, year - 1, true) : 0;
      const current = parentalInterest(a, year, true);
      const lostVsBest = bestDate ? Math.max(0, parentalInterest(a, year, false) - current) : 0;
      return {
        before,
        current,
        row: {
          accountId: a.id,
          name: a.name,
          type: a.type,
          amount: a.parentalCapital,
          interest: before + current,
          lostVsBest,
        },
      };
    });
  const rows: RestitutionRow[] = detailed.map(d => d.row);
  return {
    interests: [
      { year: year - 1, amount: detailed.reduce((s, d) => s + d.before, 0) },
      { year, amount: detailed.reduce((s, d) => s + d.current, 0) },
    ].filter(i => i.amount >= 0.005),
    ...(bestDate ? { bestDate } : {}),
    rows,
    total: rows.reduce((s, r) => s + r.amount, 0),
    totalInterest: rows.reduce((s, r) => s + r.interest, 0),
    totalLost: rows.reduce((s, r) => s + r.lostVsBest, 0),
  };
};

/** Libellé des mouvements de restitution (reconnus pour l'annulation). */
export const RESTITUTION_LABEL = 'Restitution aux parents';
/** Libellés des deux lignes d'un argent des parents gardé : leur part qui finit, la vôtre qui monte. */
export const KEPT_LABEL = 'Argent de vos parents, gardé';
export const KEPT_END_LABEL = 'Fin de la part de vos parents';

/**
 * Comptes tels qu'ils seront après la restitution : part parentale retirée, avec un
 * mouvement « part des parents » daté du retrait. Sans ce mouvement, l'app « oublierait »
 * que ce capital a existé et sous-estimerait les intérêts passés.
 */
export const accountsAfterRestitution = <
  T extends { ownedAmount: number; parentalCapital: number; totalAmount: number; movements: AccountMovement[] },
>(
  accounts: T[],
  dateISO?: string,
): T[] =>
  accounts.map(a => ({
    ...a,
    parentalCapital: 0,
    totalAmount: round2(a.ownedAmount),
    movements:
      dateISO && a.parentalCapital > 0
        ? [
            ...a.movements,
            {
              id: `restitution-${dateISO}-${Math.random().toString(36).slice(2, 8)}`,
              date: dateISO,
              amount: round2(a.parentalCapital),
              label: RESTITUTION_LABEL,
              type: 'OUT' as const,
              kind: 'parental' as const,
              tag: 'restitution' as const,
            },
          ]
        : a.movements,
  }));

/** Comptes d'une répartition personnalisée qui n'existent plus (supprimés depuis). */
export const missingSplitAccounts = (split: SavingsSplit | undefined, accounts: { id: string }[]) =>
  (split || []).filter(s => !accounts.some(a => a.id === s.accountId));

/**
 * Mois calendaires avant la restitution prévue (projection du Rendement) ; undefined si
 * aucune n'est prévue ou si elle est faite. Date passée mais restitution pas encore notée :
 * 0 (le capital part tout de suite), comme dans le simulateur, pour que les deux écrans
 * donnent le même solde. Date lue en heure locale (parseISODate) : `new Date('2027-01-01')`
 * tombe le 31 décembre dans un fuseau négatif.
 */
export const monthsUntilRestitution = (
  r: { plannedDate?: string; done?: unknown } | undefined,
  now: Date = clockDate(),
): number | undefined => {
  if (!r?.plannedDate || r.done) return undefined;
  const d = parseISODate(r.plannedDate);
  if (Number.isNaN(d.getTime())) return undefined;
  const months = (d.getFullYear() - now.getFullYear()) * 12 + d.getMonth() - now.getMonth();
  return Math.max(0, months);
};
