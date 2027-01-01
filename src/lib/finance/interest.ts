// Intérêts : quinzaines, taux datés, intérêts attendus, relevés annuels.
// Partie de src/lib/finance.ts (qui réexporte tout) : importez depuis '../finance'.
import { clockDate } from '../clock';
import { FiscalConfig, RateChange, AccountType, AccountMovement, SavingsAccount } from '../../types';
import { formatISODay, parseISODate, daysBetween } from '../dates';
import { round2, signedAmount } from '../money';
import {
  computeCapitalGainsTax,
  socialChargesRateFor,
  socialChargesShareAtWithdrawal,
  tracksDeposits,
  YEARLY_TAXED_INTEREST_TYPES,
} from './capitalTax';
import { existedAt } from './availability';
import { balanceAt } from './balanceAt';
import { isBalanceReading, isInitialBalance, isStartingBalance, settledMovements } from './savings';
import { isInterestLabel } from '../labels';

// --- INTÉRÊTS RÉELLEMENT ACQUIS SUR UNE ANNÉE ---
// `taux × solde du jour` est honnête pour un RYTHME annuel ("voilà ce que rapportent mes
// comptes en l'état"), mais faux dès qu'on annonce une ANNÉE précise : 5 000 € déposés en
// novembre recevraient une année pleine d'intérêts. Les gains nets si retrait ("Intérêts
// 2026") et le rappel de décembre sur les intérêts parentaux annoncent une année : ils
// suivent donc le mouvement réel de l'argent, avec ce calcul.

/** Livrets réglementés : seuls comptes soumis à la règle des quinzaines. */
export const REGULATED_TYPES = [AccountType.LIVRET_A, AccountType.LDDS, AccountType.LEP];

/**
 * Comptes dont les intérêts de l'année s'ajoutent au capital le 31 décembre : livrets
 * réglementés, épargne logement et (le plus souvent) livret bancaire. Vérifié le 2026-10-23 :
 * Livret A https://www.service-public.gouv.fr/particuliers/vosdroits/F2365,
 * LDDS https://www.service-public.gouv.fr/particuliers/vosdroits/F2368,
 * LEP https://www.service-public.gouv.fr/particuliers/vosdroits/F2367,
 * CEL https://www.service-public.gouv.fr/particuliers/vosdroits/F16136,
 * PEL https://www.service-public.gouv.fr/particuliers/vosdroits/F16140.
 * Un compte à terme verse ses intérêts selon son contrat (souvent à l'échéance) : pas ici.
 */
export const INTEREST_CREDITED_DEC31_TYPES: readonly AccountType[] = [
  ...REGULATED_TYPES,
  AccountType.LIVRET_BANCAIRE,
  AccountType.CEL,
  AccountType.PEL,
];

/**
 * Taux en vigueur à une date donnée, d'après l'historique.
 * Convention de `rateHistory` (identique à computeWeightedAnnualRate) : une entrée datée du
 * jour J porte l'ANCIEN taux, valable JUSQU'À J. Le taux courant prend le relais après le
 * dernier changement.
 */
const rateAtDate = (currentRate: number, rateHistory: RateChange[] | undefined, at: Date): number => {
  if (!rateHistory || rateHistory.length === 0) return currentRate;
  const lastByDate = new Map<string, number>();
  for (const c of rateHistory) lastByDate.set(c.date, c.rate);
  const sorted = [...lastByDate.entries()]
    // parseISODate (minuit LOCAL) et non Date.parse (minuit UTC) : comparé à des bornes de
    // quinzaine construites en local, un changement daté du 1er juillet tombait 2 h APRÈS
    // la borne du 1er juillet et décalait le nouveau taux d'une quinzaine entière.
    .map(([date, rate]) => ({ t: parseISODate(date).getTime(), rate }))
    .sort((a, b) => a.t - b.t);
  for (const c of sorted) {
    if (c.t > at.getTime()) return c.rate; // ce taux courait encore à `at`
  }
  return currentRate;
};

/** Même taux, à l'écart d'une division près (1,7 et 1,7000000000000002). */
export const sameRate = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;

type Rated = { interestRate?: number; rateHistory?: RateChange[] };
/**
 * Taux en vigueur le jour `day`. `interestRate` garde le DERNIER taux noté, même annoncé pour plus
 * tard : l'afficher ou classer des comptes avec lui avancerait le changement (AUDIT-TIME-03). Seules
 * les projections le lisent directement : elles parlent des mois à venir.
 */
export const rateOn = (a: Rated, day: Date): number =>
  rateAtDate(a.interestRate || 0, a.rateHistory, new Date(day.getFullYear(), day.getMonth(), day.getDate()));

/** Prochain changement déjà noté après le jour `day`, s'il y en a un. */
export const nextRateChange = (a: Rated, day: Date): { rate: number; from: string } | undefined => {
  const today = formatISODay(day);
  const from = (a.rateHistory ?? [])
    .map(c => c.date)
    .filter(d => d > today)
    .sort()[0];
  return from === undefined ? undefined : { rate: rateOn(a, parseISODate(from)), from };
};

/** Le même compte, au taux du jour `day` (tel quel s'il ne change pas). */
export const withRateOn = <T extends Rated>(a: T, day: Date): T => {
  if (a.interestRate === undefined || !a.rateHistory?.length) return a;
  const rate = rateOn(a, day);
  return rate === a.interestRate ? a : { ...a, interestRate: rate };
};

/**
 * Taux annuel moyen d'un compte entre deux jours 'YYYY-MM-DD' (pondéré par le nombre de
 * jours passés à chaque taux), d'après son historique daté. Avant le plus ancien changement
 * noté, le plus ancien taux connu s'applique. Période vide : le taux à `fromISO`.
 */
export const averageRateBetween = (
  account: { interestRate?: number; rateHistory?: RateChange[] },
  fromISO: string,
  toISO: string,
): number => {
  const current = account.interestRate || 0;
  const from = parseISODate(fromISO);
  const to = parseISODate(toISO);
  if (to.getTime() <= from.getTime()) return rateAtDate(current, account.rateHistory, from);
  // Bornes : début, chaque changement dans la période, fin. Calcul en jours civils.
  const cuts = [...new Set((account.rateHistory || []).map(c => c.date))]
    .filter(d => d > fromISO && d < toISO)
    .sort()
    .map(parseISODate);
  let weighted = 0;
  let start = from;
  for (const next of [...cuts, to]) {
    weighted += rateAtDate(current, account.rateHistory, start) * daysBetween(start, next);
    start = next;
  }
  return weighted / daysBetween(from, to);
};

/** Bornes de quinzaine de l'année : les 1er et 16 de chaque mois (24 au total). */
const quinzaineStarts = (year: number): Date[] => {
  const out: Date[] = [];
  for (let m = 0; m < 12; m++) {
    out.push(new Date(year, m, 1));
    out.push(new Date(year, m, 16));
  }
  return out;
};

/**
 * Date à partir de laquelle un mouvement compte, selon la règle des quinzaines :
 * - un VERSEMENT produit des intérêts à compter de la première borne STRICTEMENT après lui
 *   (versé le 3 mars → rapporte à partir du 16 mars) ;
 * - un RETRAIT cesse d'en produire dès la dernière borne à ou avant lui
 *   (retiré le 3 mars → ne rapporte plus depuis le 1er mars).
 */
const quinzaineEffectiveDate = (d: Date, isDeposit: boolean): Date => {
  const y = d.getFullYear(),
    m = d.getMonth(),
    day = d.getDate();
  if (isDeposit) return day < 16 ? new Date(y, m, 16) : new Date(y, m + 1, 1);
  return day >= 16 ? new Date(y, m, 16) : new Date(y, m, 1);
};

/**
 * Intérêts de `year` estimés sur l'année entière : le compte a été ajouté cette année-là sans sa
 * date d'ouverture. À dire à côté du chiffre.
 */
export const isInterestEstimated = (a: Pick<SavingsAccount, 'openingDate' | 'movements'>, year: number): boolean =>
  !a.openingDate && a.movements.some(m => isStartingBalance(m) && m.date.startsWith(`${year}-`));

/** Ce qui accompagne un montant isInterestEstimated, partout où il s'affiche. */
export const ESTIMATED_NOTE = " (estimation : date d'ouverture inconnue)";

/**
 * Vue « part des parents seule » d'un compte, pour computeAccruedInterest : leur capital
 * d'aujourd'hui et leurs mouvements, à leur date.
 */
export const parentalInterestView = (a: {
  type: AccountType;
  interestRate?: number;
  rateHistory?: RateChange[];
  openingDate?: string;
  totalAmount: number;
  ownedAmount: number;
  parentalCapital?: number;
  movements: AccountMovement[];
}) => ({
  type: a.type,
  interestRate: a.interestRate,
  rateHistory: a.rateHistory,
  openingDate: a.openingDate,
  totalAmount: a.parentalCapital ?? Math.max(0, a.totalAmount - a.ownedAmount),
  movements: a.movements.filter(m => m.kind === 'parental').map(m => ({ ...m, kind: undefined })),
});

/**
 * Intérêts RÉELLEMENT acquis sur l'année civile `year`, en tenant compte de la date à
 * laquelle chaque euro est arrivé (ou parti).
 *
 * - Livrets réglementés : règle des quinzaines, exactement comme la banque (24 quinzaines,
 *   taux annuel / 24 par quinzaine).
 * - Autres comptes (AV, PEA...) : prorata journalier — approximation assumée, ces contrats
 *   ont chacun leurs propres règles de valorisation, mais c'est bien plus proche du réel
 *   que de compter une année pleine sur le solde du jour.
 *
 * Année en cours : ne compte que jusqu'à `asOfDate` (livrets : les quinzaines terminées à
 * cette date ; celle qui court n'est pas encore gagnée).
 */
export const computeAccruedInterest = (
  accountIn: {
    type: AccountType;
    totalAmount: number;
    movements: AccountMovement[];
    interestRate?: number;
    rateHistory?: RateChange[];
    openingDate?: string;
  },
  year: number,
  asOfDate: Date = clockDate(),
): number => {
  // Un solde de départ (le vôtre, celui de vos parents) est l'argent présent à la création du
  // compte dans l'app : il rapporte depuis l'ouverture réelle du compte, pas depuis le jour de
  // la saisie. Ouverture inconnue : depuis le 1er janvier de l'année de saisie, une estimation
  // dite comme telle (isInterestEstimated). Sur un compte d'avant ces mouvements de départ, ce
  // que l'historique n'explique pas compte aussi depuis l'ouverture, si elle est connue.
  // Argent des parents gardé : il a changé de propriétaire sans quitter la banque. Lues comme un
  // retrait puis un dépôt, ses deux lignes feraient perdre une quinzaine. (La vue « part des
  // parents », elle, n'a que la première : leur capital s'arrête bien là.)
  const changedHands = accountIn.movements.some(m => m.tag === 'kept' && m.type === 'IN');
  if (changedHands) accountIn = { ...accountIn, movements: accountIn.movements.filter(m => m.tag !== 'kept') };
  const opened = accountIn.openingDate;
  const untraced = opened ? accountIn.totalAmount - sumMovements(accountIn.movements) : 0;
  const hasParental = accountIn.movements.some(m => m.kind === 'parental');
  const departDate = opened
    ? [opened, ...accountIn.movements.filter(m => !hasParental || m.kind === 'parental').map(m => m.date)].sort()[0]
    : undefined;
  const account = {
    ...accountIn,
    movements: [
      ...(departDate && untraced > 0.005
        ? [{ id: 'depart', date: departDate, amount: untraced, label: '', type: 'IN' as const }]
        : []),
      ...accountIn.movements.map(m => {
        if (!isStartingBalance(m)) return m;
        const addedYear = Number(m.date.slice(0, 4));
        const date = !opened
          ? year >= addedYear
            ? `${addedYear - 1}-12-31`
            : m.date
          : opened <= m.date
            ? opened
            : m.date;
        return { ...m, date };
      }),
    ],
  };
  const currentRate = account.interestRate || 0;
  if (currentRate <= 0 && !(account.rateHistory && account.rateHistory.length > 0)) return 0;

  const yearStart = new Date(year, 0, 1);
  const yearEnd = new Date(year + 1, 0, 1);
  const end = asOfDate < yearEnd ? asOfDate : yearEnd;
  if (end <= yearStart) return 0; // année entièrement future

  // Solde au 31/12 de l'année précédente : point de départ, les mouvements de l'année
  // viennent ensuite s'y appliquer à leur date d'effet.
  // Les départs portent déjà leur vraie date (plus haut) : l'ouverture n'a plus rien à dire ici.
  const startBalance = balanceAt({ ...account, openingDate: undefined }, `${year - 1}-12-31`, 'total');
  const yearMovements = settledMovements(account.movements).filter(m => {
    const d = parseISODate(m.date);
    return d >= yearStart && d < yearEnd;
  });

  if (REGULATED_TYPES.includes(account.type)) {
    let interest = 0;
    const starts = quinzaineStarts(year);
    for (const [i, q] of starts.entries()) {
      // Une quinzaine n'est acquise qu'une fois terminée (le 16 ou le 1er suivant) : celle
      // en cours ne compte pas encore, un retrait avant sa fin l'annulerait. Avec `asOfDate`
      // au 1er janvier suivant (« Attendu 31/12 »), les 24 quinzaines comptent.
      const qEnd = starts[i + 1] ?? yearEnd;
      if (qEnd > end) break;
      let balance = startBalance;
      for (const m of yearMovements) {
        const isDeposit = m.type === 'IN';
        if (quinzaineEffectiveDate(parseISODate(m.date), isDeposit) <= q) {
          balance += isDeposit ? m.amount : -m.amount;
        }
      }
      if (balance > 0) interest += (balance * (rateAtDate(currentRate, account.rateHistory, q) / 100)) / 24;
    }
    return interest;
  }

  // Prorata journalier : on avance de mouvement en mouvement.
  const events = [...yearMovements].sort((a, b) => a.date.localeCompare(b.date));
  let balance = startBalance;
  let cursor = yearStart;
  let interest = 0;
  // Un changement de taux daté coupe aussi la période, même sans mouvement ce jour-là.
  const rateBreaks = (account.rateHistory || [])
    .map(c => parseISODate(c.date))
    .filter(d => d > yearStart && d < end)
    .sort((a, b) => a.getTime() - b.getTime());
  const accrueSpan = (from: Date, to: Date, bal: number) => {
    // daysBetween arrondit en jours calendaires entiers : une division brute par MS_PER_DAY
    // renvoie 184,04 jours sur une période traversant le passage à l'heure d'hiver.
    const days = daysBetween(from, to);
    if (days > 0 && bal > 0)
      interest += bal * (rateAtDate(currentRate, account.rateHistory, from) / 100) * (days / 365);
  };
  const accrue = (from: Date, to: Date, bal: number) => {
    let start = from;
    for (const b of rateBreaks) {
      if (b > start && b < to) {
        accrueSpan(start, b, bal);
        start = b;
      }
    }
    accrueSpan(start, to, bal);
  };
  for (const m of events) {
    const at = parseISODate(m.date);
    if (at >= end) break;
    accrue(cursor, at, balance);
    balance += signedAmount(m);
    cursor = at;
  }
  accrue(cursor, end, balance);
  return interest;
};

/**
 * Dernière révision réglementaire des taux (Livret A / LDDS / LEP) à la date donnée.
 * Ces taux sont fixés par arrêté et révisés au 1er février et au 1er août. Un taux périmé
 * saisi dans l'app fausse TOUT l'aval (rendement, projection, stratégie de placement,
 * manque à gagner) sans le moindre signal — d'où ce rappel.
 */
export const lastRateRevision = (asOfDate: Date = clockDate()): { key: string; date: Date; label: string } => {
  const y = asOfDate.getFullYear();
  const feb = new Date(y, 1, 1);
  const aug = new Date(y, 7, 1);
  if (asOfDate >= aug) return { key: `${y}-08`, date: aug, label: `1er août ${y}` };
  if (asOfDate >= feb) return { key: `${y}-02`, date: feb, label: `1er février ${y}` };
  return { key: `${y - 1}-08`, date: new Date(y - 1, 7, 1), label: `1er août ${y - 1}` };
};

/**
 * Comptes réglementés dont le taux n'a pas été retouché depuis la dernière révision.
 * Un `rateHistory` contient une entrée datée du jour où l'ancien taux a été remplacé :
 * une entrée postérieure à la révision prouve donc que l'utilisateur s'en est occupé.
 *
 * `null` si la révision est trop ancienne pour être encore d'actualité (au-delà de la
 * fenêtre de rappel) ou si tous les comptes sont à jour.
 */
export const findStaleRegulatedRates = (
  accounts: {
    id: string;
    name: string;
    type: AccountType;
    interestRate?: number;
    rateHistory?: RateChange[];
    rateReviewedAt?: string;
  }[],
  asOfDate: Date = clockDate(),
  reminderWindowDays = 45,
): { revision: { key: string; date: Date; label: string }; accounts: { id: string; name: string }[] } | null => {
  const revision = lastRateRevision(asOfDate);
  // Passé la fenêtre, on cesse de harceler : si l'utilisateur n'a rien changé après 45
  // jours, c'est vraisemblablement que le taux de son livret n'a pas bougé.
  if (daysBetween(revision.date, asOfDate) > reminderWindowDays) return null;

  const stale = accounts
    .filter(a => REGULATED_TYPES.includes(a.type))
    .filter(a => {
      const touched =
        (a.rateHistory || []).some(c => parseISODate(c.date) >= revision.date) ||
        (!!a.rateReviewedAt && parseISODate(a.rateReviewedAt) >= revision.date);
      return !touched;
    })
    .map(a => ({ id: a.id, name: a.name }));

  return stale.length > 0 ? { revision, accounts: stale } : null;
};

// ---------------------------------------------------------------------------
// Relevés annuels des placements
// ---------------------------------------------------------------------------

/**
 * Placements (PEA, AV…) dont la valeur n'a pas encore été actualisée cette année : en
 * janvier, les relevés au 31/12 arrivent, c'est le moment de reporter valeur et versements.
 */
export const findAccountsAwaitingAnnualStatement = (
  accounts: SavingsAccount[],
  asOfDate: Date = clockDate(),
): SavingsAccount[] => {
  const yearStart = `${asOfDate.getFullYear()}-01-01`;
  return accounts.filter(
    a =>
      tracksDeposits(a.type) &&
      a.totalAmount > 0 &&
      !a.movements.some(m => m.kind === 'valuation' && m.date >= yearStart),
  );
};

// ---------------------------------------------------------------------------
// Intérêts attendus sur l'année, conseil de retrait
// ---------------------------------------------------------------------------

/**
 * Mouvement d'intérêts : marqué comme tel par l'app (`tag`), ou, pour les saisies d'avant cette
 * marque et les libellés libres, une ENTRÉE dont le libellé parle d'intérêts (« Retrait des
 * intérêts » est un retrait). Ni la part des parents, ni un virement entre deux de vos comptes, ni ce
 * que vous avez dit avoir versé (`deposit`).
 */
export const isInterestMovement = (m: Pick<AccountMovement, 'kind' | 'label' | 'tag' | 'type' | 'linkId'>): boolean =>
  m.kind !== 'parental' &&
  (m.tag === 'interest' || (m.tag !== 'deposit' && m.type === 'IN' && !m.linkId && isInterestLabel(m.label)));

/**
 * Le même, pour un total d'intérêts : seulement s'il ne compte pas déjà dans l'épargne. Un versement que
 * rien ne range, hors son libellé, reste de l'épargne tant que vous n'avez pas répondu (asksIfInterest).
 */
export const countsAsInterest = (m: Parameters<typeof isInterestMovement>[0]): boolean =>
  isInterestMovement(m) && (m.tag === 'interest' || m.kind !== undefined);

/** « Ce sont des intérêts, ou de l'argent que vous avez versé ? » : à demander une fois, sur ce mouvement. */
export const asksIfInterest = (m: Parameters<typeof isInterestMovement>[0] & Pick<AccountMovement, 'payId'>): boolean =>
  isInterestMovement(m) && !m.kind && !m.tag && !m.payId;

/**
 * Compte payé en cours d'année (chaque mois ou chaque trimestre) : au moins deux versements
 * d'intérêts notés d'avril à décembre, un seul pour un compte ouvert depuis octobre. Il n'attend pas
 * un crédit unique au 31 décembre. Jamais un livret réglementé, dont les intérêts s'ajoutent
 * toujours ce jour-là.
 */
const paidDuringYear = (
  account: { type: AccountType; openingDate?: string; movements: AccountMovement[] },
  year: number,
): boolean =>
  !REGULATED_TYPES.includes(account.type) &&
  account.movements.filter(m => isInterestMovement(m) && m.date >= `${year}-04-01` && m.date < `${year}-12-31`)
    .length >= (account.openingDate && account.openingDate >= `${year}-10-01` ? 1 : 2);

/** Les intérêts de `year` s'ajoutent à ce compte en une fois, le 31 décembre. */
export const isCreditedAtYearEnd = (account: Parameters<typeof paidDuringYear>[0], year: number): boolean =>
  INTEREST_CREDITED_DEC31_TYPES.includes(account.type) && !paidDuringYear(account, year);

/** Fin de la saison où les intérêts du 31 décembre `year` se constatent : après, la hausse d'un livret est un versement. */
const creditSeasonEnd = (year: number) => `${year + 1}-03-31`;

/**
 * Les intérêts notés sont-ils ceux de `year` ? Jusqu'au 31 mars, oui, sauf si le libellé ne cite
 * que des années plus anciennes : « Intérêts 2027 » ou « Intérêts au 01/01/2027 », notés en janvier
 * 2027, sont ceux de 2026 (l'année citée est celle du crédit). Plus tard, seulement si le
 * libellé cite l'année.
 */
const isInterestOfYear = (m: Pick<AccountMovement, 'date' | 'label'>, year: number): boolean => {
  const years = (m.label.match(/\d+/g) ?? []).filter(n => /^20\d{2}$/.test(n)).map(Number);
  return m.date <= creditSeasonEnd(year) ? years.length === 0 || years.some(y => y >= year) : years.includes(year);
};

/** Parmi les intérêts notés, ceux qui peuvent être le crédit attendu (voir yearEndInterestMovements). */
const plausibleInterest = (noted: AccountMovement[], year: number, expected: number): AccountMovement[] => {
  // Ce que la banque retient (sorties) suit les intérêts gardés.
  const withTax = (test: (m: AccountMovement) => boolean) => {
    const kept = noted.filter(
      m => m.type === 'IN' && (m.date <= `${year}-12-31` || m.label.includes(String(year)) || test(m)),
    );
    return kept.length > 0 ? noted.filter(m => m.type === 'OUT' || kept.includes(m)) : [];
  };
  const near = withTax(m => resemblesInterest(m.amount, expected));
  return (
    [noted, near].find(list => resemblesInterest(sumMovements(list), expected)) ??
    withTax(m => couldBeInterest(m.amount, expected))
  );
};

/** Intérêts de fin d'année notés un peu en avance : dès le 20 décembre. Règle de lecture, pas une date officielle. */
const creditSeasonStart = (year: number) => `${year}-12-20`;

/**
 * Ce qui a été noté de fin décembre `year` à `todayISO` au titre des intérêts de l'année : les
 * intérêts eux-mêmes, et, du 31 décembre au 31 mars, les corrections de solde ou variations de valeur,
 * qui peuvent les contenir (un solde recalé en janvier sur celui de la banque les comprend). Livret
 * bancaire payé chaque mois : une fois ceux de décembre notés, ceux d'après la mi-janvier sont ceux de
 * janvier, sauf s'ils citent l'année. `expected` (intérêts calculés) : si le total noté ne lui ressemble
 * pas, un mouvement d'après le 31 décembre ne compte que s'il pourrait être ces intérêts, ou cite
 * l'année ; ceux d'un autre compte (« VIR INTERETS PEL ») ou d'un autre mois restent à leur date
 * (`others`). SEULE lecture de ces mouvements : « Actualiser », la liste et la feuille de clôture s'en
 * servent toutes.
 */
export const yearEndInterestMovements = (
  account: { type: AccountType; movements: AccountMovement[] },
  year: number,
  todayISO: string,
  expected = 0,
): { interest: AccountMovement[]; corrections: AccountMovement[]; others: AccountMovement[] } => {
  const noted = account.movements.filter(m => m.date >= creditSeasonStart(year) && m.date <= todayISO);
  const all = noted.filter(m => isInterestMovement(m) && isInterestOfYear(m, year));
  const nextMonth = (m: AccountMovement) =>
    !REGULATED_TYPES.includes(account.type) && m.date > `${year + 1}-01-15` && !/20\d{2}/.test(m.label);
  const ofSeason = all.some(m => !nextMonth(m)) ? all.filter(m => !nextMonth(m)) : all;
  const interest = expected > 0.005 ? plausibleInterest(ofSeason, year, expected) : ofSeason;
  return {
    interest,
    others: all.filter(m => !interest.includes(m)),
    corrections: noted.filter(
      m =>
        m.date >= `${year}-12-31` &&
        m.date <= creditSeasonEnd(year) &&
        !isInterestMovement(m) &&
        isBalanceReading(m) &&
        !!m.kind,
    ),
  };
};

/**
 * Marge du calcul de Pécule : la banque ne crédite presque jamais au centime le montant calculé.
 * 10 % des intérêts attendus, ou 5 € pour les petits montants (jamais plus de la moitié). Règle de
 * lecture, pas un chiffre officiel : elle sert à reconnaître des intérêts notés autrement.
 */
export const interestMargin = (expected: number) => Math.max(expected * 0.1, Math.min(5, expected / 2));
/** Ce montant peut être ces intérêts, à la marge du calcul près. */
export const resemblesInterest = (amount: number, expected: number): boolean =>
  Math.abs(amount - expected) <= interestMargin(expected);
/**
 * Un mouvement de ce montant pourrait être ces intérêts, notés sous un autre nom : la moitié en plus
 * ou en moins, 5 € au moins. Au-delà, c'est un versement, même s'il tombe juste.
 */
export const couldBeInterest = (amount: number, expected: number): boolean =>
  Math.abs(amount - expected) <= Math.max(expected / 2, 5);
/** Une correction de ce montant contient sans doute les intérêts attendus. */
export const coversInterest = (corrected: number, expected: number): boolean =>
  corrected > 0.005 && corrected >= expected - interestMargin(expected);

/**
 * Entrées notées depuis le 31 décembre `year` qui pourraient être les intérêts de l'année, sous un
 * autre nom (« Virement banque », « Correction de solde ») : ni virement entre comptes, ni versement
 * d'une paie, ni solde initial, ni mouvement déjà marqué comme intérêts.
 */
export const interestCandidates = (
  account: { movements: AccountMovement[] },
  year: number,
  todayISO: string,
): AccountMovement[] =>
  account.movements.filter(
    m =>
      m.type === 'IN' &&
      !m.linkId &&
      !m.payId &&
      (!m.tag || m.tag === 'reading') &&
      (!m.kind || m.kind === 'adjustment') &&
      !isInitialBalance(m) &&
      !isInterestMovement(m) &&
      m.date >= `${year}-12-31` &&
      m.date <= todayISO &&
      m.date <= creditSeasonEnd(year),
  );

/**
 * Parmi ces entrées, celle qui ressemble le plus à `amount` (intérêts saisis, sinon calculés), à la
 * marge du calcul près : celle du 31 décembre d'abord, puis la plus proche. `null` sinon.
 */
export const likelyInterest = (candidates: AccountMovement[], year: number, amount: number): AccountMovement | null => {
  const rank = (m: AccountMovement) => (m.date === `${year}-12-31` ? 0 : 1);
  const gap = (m: AccountMovement) => Math.abs(m.amount - amount);
  return (
    candidates
      .filter(m => resemblesInterest(m.amount, amount))
      .sort((a, b) => rank(a) - rank(b) || gap(a) - gap(b))[0] ?? null
  );
};

/** Somme signée de mouvements, au centime. */
export const sumMovements = (movements: AccountMovement[]): number =>
  round2(movements.reduce((s, m) => s + signedAmount(m), 0));

const AFTER_TAX = 'après impôt et prélèvements sociaux';
const AFTER_CHARGES = 'après prélèvements sociaux';

/** Cette mention (`taxNote`) dit que la banque ou l'assureur a déjà retenu sa part. */
export const isAfterWithholding = (taxNote: string | null): boolean =>
  taxNote === AFTER_TAX || taxNote === AFTER_CHARGES;

/**
 * Ce qui reste de `gross` € d'intérêts de l'année une fois que la banque a retenu sa part : tout
 * sur un livret exonéré ; moins les prélèvements sociaux et l'impôt sur un compte imposé chaque
 * année (livret bancaire, PEL, CEL…). Même fiscalité que le taux net des projections, toujours
 * jugée au 31 décembre : un PEL ne change pas de régime selon le jour où l'on regarde. `taxNote`
 * le dit ; `taxed` : un impôt sur le revenu est retenu (pas seulement les prélèvements sociaux).
 * Compte tenu à l'étranger : la banque verse tout, l'impôt se déclare à part (voir taxReturn).
 * Assurance vie : l'assureur retient chaque année les prélèvements sociaux de la part en fonds
 * euros (`euroFundPct`), et rien d'autre ; part inconnue, le montant est dit avant prélèvements.
 * Vérifié le 2026-12-31 : https://www.economie.gouv.fr/particuliers/gerer-mon-argent/gerer-mon-budget-et-mon-epargne/quelle-est-la-fiscalite-de-lassurance-vie
 */
export const afterBankTax = (
  account: Parameters<typeof computeCapitalGainsTax>[0] & { heldAbroad?: boolean },
  gross: number,
  year: number,
  fiscalConfig: FiscalConfig,
): { amount: number; taxNote: string | null; taxed: boolean } => {
  const insurance = account.type === AccountType.ASSURANCE_VIE;
  if (!(gross > 0) || !(insurance || YEARLY_TAXED_INTEREST_TYPES.includes(account.type)))
    return { amount: gross, taxNote: null, taxed: false };
  if (account.heldAbroad) return { amount: gross, taxNote: 'avant impôt, à déclarer vous-même', taxed: false };
  if (insurance) {
    if (account.euroFundPct === undefined)
      return { amount: gross, taxNote: 'avant prélèvements sociaux', taxed: false };
    const withheld =
      gross *
      (1 - socialChargesShareAtWithdrawal(account)) *
      socialChargesRateFor(account, fiscalConfig, new Date(year, 11, 31));
    return { amount: gross - withheld, taxNote: withheld > 0 ? AFTER_CHARGES : null, taxed: false };
  }
  const tax = computeCapitalGainsTax(account, gross, fiscalConfig, new Date(year, 11, 31));
  const taxed = tax.incomeTax > 0;
  return {
    amount: tax.netInterest,
    taxNote: taxed ? AFTER_TAX : AFTER_CHARGES,
    taxed,
  };
};

/**
 * Intérêts de l'année que la banque crédite (afterBankTax), acquis à la date `asOfDate` : l'année
 * entière par défaut. C'est le montant à afficher partout ; le montant avant impôt
 * (computeAccruedInterest) ne sert qu'à la déclaration et aux calculs intermédiaires.
 */
export const computeCreditedInterest = (
  account: Parameters<typeof computeAccruedInterest>[0] & { heldAbroad?: boolean },
  year: number,
  fiscalConfig: FiscalConfig,
  asOfDate: Date = new Date(year + 1, 0, 1),
) => afterBankTax(account, computeAccruedInterest(account, year, asOfDate), year, fiscalConfig);

/**
 * Les mêmes intérêts pour plusieurs comptes, et ce que le capital des parents y a produit.
 *
 * La part des parents est reconstituée par ses propres mouvements (`kind: 'parental'` : ajouts,
 * corrections, restitution), datés : une restitution en cours d'année ne s'applique qu'à partir de
 * sa date. Sans mouvement parental, leur capital est supposé constant. Elle porte sa part de
 * l'impôt retenu : jamais plus que les intérêts du compte.
 */
export const computeCreditedParentalInterest = (
  accounts: (Parameters<typeof computeAccruedInterest>[0] & {
    ownedAmount: number;
    parentalCapital?: number;
    heldAbroad?: boolean;
  })[],
  year: number,
  fiscalConfig: FiscalConfig,
  asOfDate: Date = new Date(year + 1, 0, 1),
): { total: number; parental: number; own: number } => {
  let total = 0,
    parental = 0;
  for (const a of accounts) {
    const gross = computeAccruedInterest(a, year, asOfDate);
    if (!(gross > 0)) continue;
    const credited = afterBankTax(a, gross, year, fiscalConfig).amount;
    total += credited;
    parental += credited * (Math.min(gross, computeAccruedInterest(parentalInterestView(a), year, asOfDate)) / gross);
  }
  return { total, parental, own: Math.max(0, total - parental) };
};

/**
 * Intérêts à proposer quand un solde remonte (« Actualiser ») : ceux de l'année précédente,
 * crédités au 31 décembre (livrets réglementés, la plupart des livrets bancaires, fonds
 * euros) et visibles en début d'année, après impôt quand la banque le retient, moins les
 * corrections de solde notées depuis le 1er janvier (celle du 31 décembre même est antérieure au
 * crédit). Rien dès que des intérêts de l'année sont enregistrés, même sous un autre nom si le dépôt
 * est marqué « Pas de l'épargne » : l'écart avec le calcul serait un intérêt fictif.
 * Proposés du 1er janvier au 31 mars seulement (en cours d'année, la hausse d'un livret est un
 * versement : ses intérêts ne tombent qu'au 31 décembre), et pour un relevé daté du 31 décembre
 * saisi après cette date (`today`) : le jour même, la banque n'a en général encore rien crédité.
 * `answered` : la clôture tient les intérêts de cette année pour réglés (« Déjà enregistrés »,
 * 0 € crédité). `null` si rien à proposer. `account` : le compte AVANT l'actualisation. La hausse
 * constatée doit pouvoir les contenir (coversInterest) pour être comptée comme telle d'office. Rien
 * pour un compte ajouté à l'app après le 31 décembre : son solde initial les comprend déjà (existedAt).
 */
export const suggestCreditedInterest = (
  account: Parameters<typeof computeAccruedInterest>[0] & Parameters<typeof existedAt>[0],
  dateISO: string,
  fiscalConfig: FiscalConfig,
  { today = dateISO, answered }: { today?: string; answered?: (year: number) => boolean } = {},
): { year: number; amount: number; taxNote?: string; estimated?: boolean } | null => {
  const d = parseISODate(dateISO);
  if (Number.isNaN(d.getTime())) return null;
  const yearEndStatement = dateISO.endsWith('-12-31') && today > dateISO;
  if (d.getMonth() > 2 && !yearEndStatement) return null;
  const year = yearEndStatement ? d.getFullYear() : d.getFullYear() - 1;
  if (answered?.(year) || paidDuringYear(account, year) || !existedAt(account, `${year}-12-31`)) return null;
  const expected = computeCreditedInterest(account, year, fiscalConfig);
  if (!(expected.amount > 0.005)) return null;
  const until = today > dateISO ? today : dateISO;
  const { interest, corrections } = yearEndInterestMovements(account, year, until, expected.amount);
  const corrected = Math.max(0, sumMovements(corrections.filter(m => m.date > `${year}-12-31`)));
  if (sumMovements(interest) > 0 || coversInterest(corrected, expected.amount)) return null;
  if (
    likelyInterest(
      interestCandidates(account, year, until).filter(m => m.kind === 'adjustment'),
      year,
      expected.amount,
    )
  )
    return null;
  const amount = round2(expected.amount - corrected);
  return amount > 0.005
    ? {
        year,
        amount,
        ...(expected.taxNote ? { taxNote: expected.taxNote } : {}),
        ...(isInterestEstimated(account, year) ? { estimated: true } : {}),
      }
    : null;
};

/**
 * Retrait d'un livret réglementé en cours de quinzaine : il ne rapporte déjà plus rien
 * depuis le 1er ou le 16. Attendre la prochaine borne garde la quinzaine en cours.
 * `null` si sans objet (autre compte, ou retrait pile le 1er ou le 16).
 */
export const quinzaineWithdrawalTip = (
  account: { type: AccountType; interestRate?: number; rateHistory?: RateChange[] },
  amount: number,
  date: Date,
): { waitUntil: string; gain: number } | null => {
  if (!REGULATED_TYPES.includes(account.type) || amount <= 0) return null;
  const day = date.getDate();
  if (day === 1 || day === 16) return null;
  const gain = (amount * (rateOn(account, date) / 100)) / 24;
  if (gain < 0.5) return null;
  const next =
    day < 16 ? new Date(date.getFullYear(), date.getMonth(), 16) : new Date(date.getFullYear(), date.getMonth() + 1, 1);
  return { waitUntil: formatISODay(next), gain };
};

// ---------------------------------------------------------------------------
// Taux servi de l'Assurance Vie (publié chaque début d'année)
// ---------------------------------------------------------------------------

/**
 * Assurances Vie dont le taux n'a pas été revu depuis le 1er janvier : le taux servi du
 * fonds euros de l'année écoulée est publié par l'assureur en janvier. Signalé du 15
 * janvier au 31 mars. Revu = nouveau taux daté de l'année, ou « Taux inchangé »
 * (`rateReviewedAt`, posé par l'Accueil comme par la clôture de l'année : une seule trace).
 */
export const findAvRateUpdatesDue = (accounts: SavingsAccount[], asOfDate: Date = clockDate()): SavingsAccount[] => {
  const m = asOfDate.getMonth(),
    d = asOfDate.getDate();
  if (!((m === 0 && d >= 15) || m === 1 || m === 2)) return [];
  const yearStart = `${asOfDate.getFullYear()}-01-01`;
  return accounts.filter(
    a => a.type === AccountType.ASSURANCE_VIE && a.totalAmount > 0 && !isRateReviewedSince(a, yearStart),
  );
};

/** Taux revu depuis `fromISO` : nouveau taux daté de ce jour ou d'après, ou « taux inchangé ». */
export const isRateReviewedSince = (
  a: { rateHistory?: RateChange[]; rateReviewedAt?: string },
  fromISO: string,
): boolean => (a.rateHistory || []).some(r => r.date >= fromISO) || (!!a.rateReviewedAt && a.rateReviewedAt >= fromISO);

/**
 * « Taux inchangé » : les comptes `ids` sont notés comme revus le `todayISO` (le taux ne
 * bouge pas). Même liste rendue si rien ne change.
 */
export const confirmRatesUnchanged = (
  accounts: SavingsAccount[],
  ids: readonly string[],
  todayISO: string,
): SavingsAccount[] => {
  if (!accounts.some(a => ids.includes(a.id) && !(a.rateReviewedAt && a.rateReviewedAt >= todayISO))) return accounts;
  return accounts.map(a =>
    ids.includes(a.id) && !(a.rateReviewedAt && a.rateReviewedAt >= todayISO) ? { ...a, rateReviewedAt: todayISO } : a,
  );
};

// ---------------------------------------------------------------------------
// Changement de taux daté
// ---------------------------------------------------------------------------

/** Livrets dont le taux est fixé ensemble par l'État (Livret A et LDDS ont toujours le même). */
export const REGULATED_RATE_GROUPS: { key: string; label: string; types: AccountType[] }[] = [
  { key: 'livretA', label: 'Livret A et LDDS', types: [AccountType.LIVRET_A, AccountType.LDDS] },
  { key: 'lep', label: 'LEP', types: [AccountType.LEP] },
];

/**
 * Nouveau taux à partir de `effectiveISO` (ex. 1,7 % au 1er août 2025), même saisi plus
 * tard. Convention de `rateHistory` : une entrée { date, rate } = « `rate` courait
 * jusqu'à `date` ». Les entrées postérieures à la date d'effet sont remplacées (le nouveau
 * taux s'applique depuis cette date).
 */
export const applyRateChange = <
  T extends { interestRate?: number; rateHistory?: RateChange[]; rateReviewedAt?: string },
>(
  account: T,
  newRate: number,
  effectiveISO: string,
): T => {
  const effective = parseISODate(effectiveISO);
  const before = rateAtDate(account.interestRate || 0, account.rateHistory, new Date(effective.getTime() - 1));
  const kept = (account.rateHistory || []).filter(c => c.date < effectiveISO);
  const rateHistory = Math.abs(before - newRate) > 1e-9 ? [...kept, { date: effectiveISO, rate: before }] : kept;
  // Taux vérifié (même inchangé) : le rappel de révision est éteint.
  const reviewed = formatISODay(clockDate()) > effectiveISO ? formatISODay(clockDate()) : effectiveISO;
  return {
    ...account,
    interestRate: newRate,
    rateHistory: rateHistory.length > 0 ? rateHistory : undefined,
    rateReviewedAt: reviewed,
  };
};

/**
 * Taux relevé (veille, rituel des taux, clôture) à partir de `effectiveISO`. Un changement déjà
 * annoncé pour plus tard reste noté : « 1,7 % depuis août » n'efface pas « 1,5 % le 1er février ».
 * Daté lui-même du futur, le taux remplace ce qui était annoncé à partir de ce jour (applyRateChange).
 */
export const applyRateFrom = <T extends { interestRate?: number; rateHistory?: RateChange[]; rateReviewedAt?: string }>(
  account: T,
  newRate: number,
  effectiveISO: string,
): T => {
  const changed = applyRateChange(account, newRate, effectiveISO);
  const today = clockDate();
  const next = effectiveISO <= formatISODay(today) ? nextRateChange(account, today) : undefined;
  if (!next) return changed;
  const later = (account.rateHistory ?? []).filter(c => c.date > next.from);
  // L'annonce ne change plus rien si le nouveau taux est déjà le sien.
  const announced = Math.abs(next.rate - newRate) > 1e-9 ? [{ date: next.from, rate: newRate }] : [];
  const rateHistory = [...(changed.rateHistory ?? []), ...announced, ...later];
  return {
    ...changed,
    interestRate: account.interestRate,
    rateHistory: rateHistory.length > 0 ? rateHistory : undefined,
  };
};
