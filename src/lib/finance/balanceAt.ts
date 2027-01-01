// Solde d'un compte à une date passée. SEULE reconstruction de l'app : « Votre année », archive et
// clôture, courbe et ses repères, rendement, intérêts, rappels du serveur (AUDIT-FIN-23).
// Partie de src/lib/finance.ts (qui réexporte tout) : importez depuis '../finance'.
import type { AccountMovement } from '../../types';
import { round2, signedAmount, sumEuros } from '../money';
import { isOldISODay } from '../dates';
import { countBefore, movementsByDate, movementsSince } from '../movementIndex';
import { isInitialBalance, isStartingBalance } from './savings';

/** Votre part, celle des parents, ou les deux. */
export type BalancePart = 'own' | 'parental' | 'total';
interface Dated {
  openingDate?: string;
  movements: AccountMovement[];
}
interface Amounts {
  own: { ownedAmount: number };
  parental: { parentalCapital: number };
  total: { totalAmount: number };
}

const IN_PART: Record<BalancePart, (m: AccountMovement) => boolean> = {
  own: m => m.kind !== 'parental',
  parental: m => m.kind === 'parental',
  total: () => true,
};
const amountOf = (a: Partial<Amounts['own'] & Amounts['parental'] & Amounts['total']>, part: BalancePart): number =>
  (part === 'own' ? a.ownedAmount : part === 'parental' ? a.parentalCapital : a.totalAmount) ?? 0;

/** Date d'ouverture, si elle est lisible : un vieux fichier peut porter « mars 2015 », un livret peut dater de 1995. */
const openedOn = ({ openingDate: d }: Dated): string | undefined => (d && isOldISODay(d) ? d : undefined);

/** Le plus ancien de `day` et du premier mouvement. */
const earliest = (a: Dated, day: string): string => {
  const first = movementsByDate(a.movements)[0]?.date;
  return first !== undefined && first < day ? first : day;
};

/**
 * Jour depuis lequel un mouvement compte dans un solde. Un solde de départ dit ce qu'il y avait sur
 * le compte à son ajout dans l'app : il y est depuis l'ouverture du compte, si elle est connue, ou
 * depuis un mouvement plus ancien, qui prouve que le compte existait ; sinon depuis le jour de l'ajout.
 */
export const countsFrom = (a: Dated, m: AccountMovement): string =>
  isStartingBalance(m) ? earliest(a, openedOn(a) ?? m.date) : m.date;

/** Premier jour du compte : avant, il valait 0 €. Ouverture inconnue : `undefined`, rien n'est supposé. */
export const accountStart = (a: Dated): string | undefined => {
  const opened = openedOn(a);
  return opened && earliest(a, opened);
};

interface Later {
  /** À chaque rang de la liste rangée : la somme de ce rang jusqu'au dernier, hors soldes de départ. */
  own: number[];
  parental: number[];
  starting: AccountMovement[];
}
/** Une entrée par liste rangée, qui change dès que le compte change (movementIndex). */
const laterSums = new WeakMap<readonly AccountMovement[], Later>();

/**
 * Ce qui est arrivé après chaque mouvement, additionné une fois pour toutes : la courbe et ses repères
 * demandent le solde de chaque mois, et relire à chaque fois tous les mouvements d'après figeait l'écran.
 */
const laterOf = (sorted: readonly AccountMovement[]): Later => {
  const known = laterSums.get(sorted);
  if (known) return known;
  const later: Later = { own: [0], parental: [0], starting: [] };
  let own = 0;
  let parental = 0;
  for (const m of [...sorted].reverse()) {
    if (isStartingBalance(m)) later.starting.push(m);
    else if (IN_PART.parental(m)) parental += signedAmount(m);
    else own += signedAmount(m);
    later.own.push(own);
    later.parental.push(parental);
  }
  later.own.reverse();
  later.parental.reverse();
  laterSums.set(sorted, later);
  return later;
};

/** Montant d'aujourd'hui (`now`) moins ce qui est arrivé après `iso` : `countsFrom` n'est jamais après la date du mouvement. */
const rewind = (a: Dated, now: number, iso: string, part: BalancePart): number => {
  const sorted = movementsByDate(a.movements);
  const later = laterOf(sorted);
  const rank = countBefore(sorted, iso, true);
  const own = part === 'parental' ? 0 : (later.own[rank] ?? 0);
  const parental = part === 'own' ? 0 : (later.parental[rank] ?? 0);
  const starting = later.starting.filter(m => IN_PART[part](m) && countsFrom(a, m) > iso);
  return round2(starting.reduce((s, m) => s - signedAmount(m), now - own - parental));
};

/**
 * Solde d'un compte à la FIN du jour `iso`, mouvements du jour compris. Ce que l'historique
 * n'explique pas (vieux compte) y est depuis toujours, sauf avant une ouverture connue. Peut être
 * négatif si les mouvements ne collent pas au solde : à l'appelant de le refuser ou de le borner.
 */
export const balanceAt = <P extends BalancePart = 'own'>(
  account: Dated & Amounts[P],
  iso: string,
  part?: P,
): number => {
  const start = accountStart(account);
  return start && start > iso ? 0 : rewind(account, amountOf(account, part ?? 'own'), iso, part ?? 'own');
};

/**
 * Solde d'AUJOURD'HUI, mouvements à venir retirés. Même calcul, sans la date d'ouverture : saisie
 * dans le futur par erreur, elle ne doit pas faire disparaître de l'argent de l'écran.
 */
export const currentBalance = <P extends BalancePart = 'own'>(
  account: Dated & Amounts[P],
  today: string,
  part?: P,
): number => rewind({ movements: account.movements }, amountOf(account, part ?? 'own'), today, part ?? 'own');

/** Votre part, tous comptes confondus, à la fin du jour `iso`. */
export const ownedTotalAt = (accounts: (Dated & Amounts['own'])[], iso: string): number =>
  sumEuros(accounts.map(a => balanceAt(a, iso)));

/**
 * De combien votre part a changé entre deux jours : `from` exclu, `to` inclus. Autre question que le
 * solde : ajouter à Pécule un compte qui existait déjà n'est pas une hausse.
 */
export const ownedChange = (accounts: Pick<Dated, 'movements'>[], from: string, to: string): number =>
  sumEuros(
    accounts.flatMap(a =>
      movementsSince(a.movements, from, to)
        .filter(m => IN_PART.own(m) && !isInitialBalance(m))
        .map(signedAmount),
    ),
  );

/**
 * Hausse de votre épargne en %, entre deux dates : `start` exclue, `end` incluse. L'argent de vos
 * parents que vous gardez (`kept`) devient le vôtre, sans que ce soit une hausse. 0 si vous partiez de rien.
 */
export const ownedGrowthPct = (accounts: (Dated & Amounts['own'])[], start: string, end: string): number => {
  const change = ownedChange(accounts, start, end);
  const before = round2(ownedTotalAt(accounts, end) - change);
  if (!(before > 0)) return 0;
  const kept = ownedChange(
    accounts.map(a => ({ movements: a.movements.filter(m => m.tag === 'kept') })),
    start,
    end,
  );
  return ((change - kept) / before) * 100;
};
