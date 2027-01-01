// ================================================
// FILE: src/lib/freshness.ts
// Fraîcheur des soldes, compte par compte : date du dernier solde constaté et comptes à
// revérifier, avec un délai adapté à chaque type de compte. Un versement prévu (liste de la
// paie, mouvement régulier, ajout rapide) ne compte PAS comme un constat : seul un solde lu à
// la banque (« Actualiser », fiche du compte, « Confirmer le solde ») le fait. Fonctions pures,
// partagées par l'app (À faire, Mes comptes, alertes) et le serveur de notifications.
// ================================================
import { clockDate } from './clock';
import { AccountMovement, AccountType, SavingsAccount } from '../types';
import { AVG_DAYS_PER_MONTH, MS_PER_DAY, formatISODay, parseISODate } from './dates';
import { isBalanceReading, isStartingBalance } from './finance';
import { countBefore, movementsByDate } from './movementIndex';

/**
 * Délai, en jours, au-delà duquel le solde d'un compte est à revérifier (`null` : jamais).
 * - compte courant : un mois (il bouge tous les jours et sert aux alertes « argent qui dort ») ;
 * - livrets, crypto, « Autre » : trois mois ;
 * - placements à relevé annuel (assurance vie, PEA, compte-titres, PER, PEE) et comptes dont
 *   les intérêts tombent une fois par an (PEL, compte à terme) : treize mois, le temps du relevé ;
 * - immobilier : pas de rappel (valeur estimée, rarement revue).
 */
export const freshnessLimitDays = (type: AccountType): number | null => {
  switch (type) {
    case AccountType.COMPTE_COURANT:
      return 30;
    case AccountType.ASSURANCE_VIE:
    case AccountType.PEA:
    case AccountType.CTO:
    case AccountType.PER:
    case AccountType.PEE:
    case AccountType.PEL:
    case AccountType.COMPTE_A_TERME:
      return 400;
    case AccountType.IMMOBILIER:
    case AccountType.A_RECUPERER:
      return null;
    default:
      return 90;
  }
};

/**
 * Mouvement qui reflète un solde lu (fichiers d'avant `balanceCheckedAt`) : solde initial, ou
 * écart constaté à la banque (isBalanceReading). Un versement ou un retrait ordinaire n'en est
 * pas un, même marqué « Pas de l'épargne » ; des intérêts notés non plus : on peut les connaître
 * sans avoir lu le solde (quand il l'a été, l'enregistrement date lui-même `balanceCheckedAt`).
 */
const isObservation = (m: AccountMovement): boolean => isStartingBalance(m) || isBalanceReading(m);

/** Dernier solde constaté ('YYYY-MM-DD', jamais après `todayISO`), ou `undefined` s'il n'y en a aucun. */
export const lastBalanceCheck = (
  account: Pick<SavingsAccount, 'balanceCheckedAt' | 'movements'>,
  todayISO: string,
): string | undefined => {
  const checked = account.balanceCheckedAt;
  const told = checked && checked > todayISO ? todayISO : checked;
  // Du plus récent au plus ancien : le premier solde lu est le dernier en date.
  const sorted = movementsByDate(account.movements);
  for (let i = countBefore(sorted, todayISO, true) - 1; i >= 0; i--) {
    const m = sorted[i];
    if (!m || (told && m.date <= told)) break;
    if (isObservation(m)) return m.date;
  }
  return told || undefined;
};

export interface BalanceFreshness {
  /** Dernier solde constaté, ou `undefined` (jamais). */
  checkedOn?: string;
  /** Jours écoulés depuis, ou `null` (jamais). */
  days: number | null;
  /** Délai du type de compte (`null` : pas de rappel). */
  limit: number | null;
  stale: boolean;
}

export const balanceFreshness = (account: SavingsAccount, now: Date = clockDate()): BalanceFreshness => {
  const today = formatISODay(now);
  const checkedOn = lastBalanceCheck(account, today);
  const days = checkedOn
    ? Math.round((parseISODate(today).getTime() - parseISODate(checkedOn).getTime()) / MS_PER_DAY)
    : null;
  const limit = freshnessLimitDays(account.type);
  return { checkedOn, days, limit, stale: limit !== null && (days === null || days >= limit) };
};

export interface StaleBalance extends BalanceFreshness {
  id: string;
  name: string;
  type: AccountType;
}

/**
 * Comptes dont le solde est à revérifier, le plus en retard d'abord (jamais vérifié en tête).
 * Un compte vide est ignoré, même avec des mouvements (livret vidé à la restitution, compte
 * fermé) : il n'y a rien à vérifier, et le rappel ne doit pas revenir tous les trois mois.
 */
export const findStaleBalances = (accounts: SavingsAccount[], now: Date = clockDate()): StaleBalance[] =>
  accounts
    .filter(a => a.totalAmount > 0.005)
    .map(a => ({ id: a.id, name: a.name, type: a.type, ...balanceFreshness(a, now) }))
    .filter(s => s.stale)
    .sort(
      (x, y) =>
        (y.days === null ? Infinity : y.days - (y.limit ?? 0)) -
          (x.days === null ? Infinity : x.days - (x.limit ?? 0)) || x.name.localeCompare(y.name),
    );

/** « vérifié aujourd'hui », « vérifié il y a 41 jours », « vérifié il y a 14 mois », « jamais vérifié ». */
export const describeCheckAge = (days: number | null): string => {
  if (days === null) return 'jamais vérifié';
  if (days <= 0) return "vérifié aujourd'hui";
  if (days === 1) return 'vérifié hier';
  if (days < 60) return `vérifié il y a ${days} jours`;
  const months = Math.round(days / AVG_DAYS_PER_MONTH);
  return `vérifié il y a ${months} mois`;
};

/**
 * Phrase de rappel qui nomme les comptes à revérifier (trois au plus, puis « et N autres »),
 * ou `null` s'il n'y en a aucun. `checked` : comment dire le dernier constat (un message lu plus tard donne
 * une date plutôt qu'un âge).
 */
export const describeStaleBalances = (
  stale: StaleBalance[],
  checked = (s: StaleBalance) => describeCheckAge(s.days),
): string | null => {
  if (stale.length === 0) return null;
  const shown = stale.slice(0, 3).map(s => `${s.name} (${checked(s)})`);
  const rest = stale.length - shown.length;
  const list =
    rest > 0
      ? `${shown.join(', ')} et ${rest} autre${rest > 1 ? 's' : ''}`
      : shown.length > 1
        ? `${shown.slice(0, -1).join(', ')} et ${shown[shown.length - 1]}`
        : shown[0];
  return `${stale.length > 1 ? 'Soldes à vérifier' : 'Solde à vérifier'} : ${list}.`;
};

/**
 * Âge maximal (jours) du solde du compte courant pour chiffrer l'argent qui « dort » dessus
 * (alerte de l'Accueil, manque à gagner de Rendement) : au-delà, il a pu fondre depuis.
 */
export const CURRENT_ACCOUNT_FRESH_DAYS = 15;

/**
 * Proposer « Confirmer le solde » (un solde inchangé, en un geste) : solde à revérifier,
 * ou compte courant constaté il y a plus de CURRENT_ACCOUNT_FRESH_DAYS jours. Sans cela,
 * l'argent qui dort ne serait plus chiffré pendant la moitié du mois (« Actualiser » le
 * propose aussi, sous le nom « Inchangé »).
 */
export const offersBalanceCheck = (type: AccountType, f: Pick<BalanceFreshness, 'days' | 'stale'>): boolean =>
  f.stale || (type === AccountType.COMPTE_COURANT && (f.days === null || f.days > CURRENT_ACCOUNT_FRESH_DAYS));

/**
 * Ordre de l'écran « Actualiser » : le solde vérifié il y a le plus longtemps d'abord (jamais
 * vérifié en tête), les comptes vides à la fin ; à égalité, l'ordre de l'utilisateur.
 */
export const oldestCheckFirst = (accounts: SavingsAccount[], now: Date = clockDate()): SavingsAccount[] => {
  const age = new Map(
    accounts.map(a => [a.id, a.totalAmount > 0.005 ? (balanceFreshness(a, now).days ?? Infinity) : -1]),
  );
  return [...accounts].sort((a, b) => (age.get(a.id) === age.get(b.id) ? 0 : age.get(b.id)! - age.get(a.id)!));
};

/**
 * Comptes que « Tout est inchangé » peut confirmer d'un geste : ceux qui ne bougent que si vous
 * y touchez (livrets, compte courant), pas encore vérifiés aujourd'hui. Un placement ou un bien
 * change de valeur tout seul : il n'en est que si son solde est à revérifier.
 */
export const canConfirmInBulk = (account: SavingsAccount, now: Date = clockDate()): boolean => {
  if (!(account.totalAmount > 0.005)) return false;
  const f = balanceFreshness(account, now);
  if (f.days === 0) return false;
  return f.stale || (f.limit !== null && f.limit < 400);
};

/** Solde constaté il y a `maxDays` jours au plus. */
export const isRecentlyChecked = (
  account: Pick<SavingsAccount, 'balanceCheckedAt' | 'movements'>,
  maxDays: number,
  now: Date = clockDate(),
): boolean => {
  const today = formatISODay(now);
  const checked = lastBalanceCheck(account, today);
  return (
    !!checked && Math.round((parseISODate(today).getTime() - parseISODate(checked).getTime()) / MS_PER_DAY) <= maxDays
  );
};
