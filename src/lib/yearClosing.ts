// ================================================
// FILE: src/lib/yearClosing.ts
// Clôture de l'année : une seule liste ordonnée au lieu d'une dizaine de rappels épars en
// janvier. Proposée du 1er janvier à fin février (Accueil, agenda, une notification), et à
// tout moment depuis l'Historique, pour l'année écoulée :
//   1. soldes vérifiés au 31 décembre (fraîcheur compte par compte, lib/freshness) ;
//   2. intérêts crédités au 31 décembre, enregistrés hors épargne (lib/finance/interest : les
//      mêmes règles qu'« Actualiser ») ;
//   3. relevés annuels des placements (valeur, versements, taux servi du fonds euros) ;
//   4. restitution du capital des parents, tant qu'il en reste (sinon l'étape disparaît) ;
//   5. « Votre année » ; 6. ce qu'il faut préparer pour la déclaration du printemps ;
//   7. paramètres fiscaux de la nouvelle année (barème, plafond LEP, abattement) ;
//   8. archive de l'année sur l'appareil (JSON + CSV) ; 9. clôture.
// Chaque étape est « faite » d'après les données quand l'app peut le constater, sinon cochée à
// la main ; coches et date de clôture vivent dans le fichier (`config.yearClosings`), donc sur
// tous les appareils. Fonctions pures, testées, partagées par l'app et le serveur de
// notifications.
// ================================================
import { clockDate } from './clock';
import {
  AccountType,
  type AccountMovement,
  type GlobalAppData,
  type SavingsAccount,
  type YearClosingRecord,
} from '../types';
import { withClosedAccounts } from './closedAccounts';
import { CLOSING_CHECKS, noInterestCheck, withClosingRecord, type YearClosings } from './closingChecks';
import {
  computeCreditedParentalInterest,
  computeDonationSummary,
  findFiscalReview,
  pendingTaxScale,
  isInitialBalance,
  isInterestEstimated,
  isRateReviewedSince,
  balanceAt,
  countsFrom,
  existedAt,
  isBalanceReading,
  isStartingBalance,
  tracksDeposits,
} from './finance';
import {
  computeCreditedInterest,
  coversInterest,
  interestCandidates,
  isCreditedAtYearEnd,
  sumMovements,
  yearEndInterestMovements,
  countsAsInterest,
} from './finance/interest';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { freshnessLimitDays, lastBalanceCheck } from './freshness';
import { buildTaxReturnChecklist, taxReturnTopics } from './taxReturn';
import { hasParentalCapital } from './parentalMode';
import { formatISODay, parseISODate } from './dates';
import { formatEUR, frenchDay, listFr, longDay } from './format';
import { csvAmount, type CsvCell } from './csv';
import { EPS, round2, signedAmount } from './money';

export type YearClosingStepId =
  | 'balances'
  | 'interest'
  | 'statements'
  | 'restitution'
  | 'review'
  | 'tax-return'
  | 'fiscal-params'
  | 'archive'
  | 'close';
type Config = GlobalAppData['config'];
export { CLOSING_CHECKS, addClosingChecks, noInterestCheck, setClosingCheck } from './closingChecks';

/** Ce que fait un bouton de la clôture ; l'écran relie chaque action à son gestionnaire. */
export type YearClosingAction =
  | { type: 'navigate'; view: 'update' | 'accounts' | 'parental' | 'settings' }
  | { type: 'show-tax-return' }
  /** Taux servi de l'assurance vie inchangé : noté sur le compte (`rateReviewedAt`). */
  | { type: 'confirm-rate'; accountId: string }
  | { type: 'apply-tax-scale' }
  /** Paramètres fiscaux de la nouvelle année vérifiés (`paramsReviewedYear`). */
  | { type: 'confirm-fiscal-params'; year: number }
  | { type: 'open-review' }
  | { type: 'download-json' }
  | { type: 'download-csv' }
  | { type: 'close' }
  | { type: 'reopen' };

export interface YearClosingButton {
  label: string;
  action: YearClosingAction;
}

export interface YearClosingItem {
  key: string;
  label: string;
  detail: string;
  done: boolean;
  /** Bouton propre à la ligne (« Taux inchangé », « Appliquer », téléchargement). */
  button?: YearClosingButton;
}

export interface YearClosingStep {
  id: YearClosingStepId;
  title: string;
  detail: string;
  done: boolean;
  /** Coche à la main proposée (étape que l'app ne peut pas, ou pas toujours, constater). */
  check?: { key: string; label: string; checked: boolean; /** Une phrase qui explique la case. */ hint?: string };
  items: YearClosingItem[];
  buttons: YearClosingButton[];
}

export interface YearClosing {
  year: number;
  closedOn?: string;
  steps: YearClosingStep[];
  /** Étapes faites et à faire, hors la clôture elle-même. */
  done: number;
  total: number;
}

// ---------------------------------------------------------------------------
// Saison, enregistrement
// ---------------------------------------------------------------------------

/** Du 1er janvier à la fin de février : la clôture est proposée sur l'Accueil. */
export const isClosingSeason = (now: Date): boolean => now.getMonth() <= 1;

/** Année à clôturer : toujours l'année écoulée. */
export const closingYearOf = (now: Date): number => now.getFullYear() - 1;

const closingRecordOf = (config: Pick<Config, 'yearClosings'> | undefined, year: number): YearClosingRecord =>
  config?.yearClosings?.[String(year)] ?? {};

export const isYearClosed = (config: Pick<Config, 'yearClosings'> | undefined, year: number): boolean =>
  !!closingRecordOf(config, year).closedOn;

/** Clôture (`closedOn` = 'AAAA-MM-JJ') ou réouverture (`null`) de l'année. */
export const setYearClosed = (
  closings: YearClosings | undefined,
  year: number,
  closedOn: string | null,
): YearClosings => withClosingRecord(closings, year, r => ({ ...r, closedOn: closedOn ?? undefined }));

// ---------------------------------------------------------------------------
// Étapes
// ---------------------------------------------------------------------------

const eur0 = (n: number) => formatEUR(n, 0);
const eur2 = (n: number) => formatEUR(n, 2);
const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
/** « 5 janvier », avec l'année si ce n'est pas celle de `refYear`. */
const dayLabel = (iso: string, refYear: number) => {
  const d = parseISODate(iso);
  return d.getFullYear() === refYear ? frenchDay(d) : `${frenchDay(d)} ${d.getFullYear()}`;
};

// Placements à relevé annuel (valeur au 31/12 et versements) : étape 3. Les autres comptes
// (livrets, compte courant, PEL, crypto…) sont à l'étape 1.
const STATEMENT_TYPES = [AccountType.ASSURANCE_VIE, AccountType.PEA, AccountType.CTO, AccountType.PER, AccountType.PEE];

/**
 * La clôture a un sens : un compte au moins existait au 31 décembre de l'année (ou un relevé
 * mensuel date de l'année). Un tout nouvel utilisateur n'a pas d'année à clôturer.
 */
export const closingApplies = (data: Pick<GlobalAppData, 'accounts' | 'history'>, year: number): boolean => {
  const yearEnd = `${year}-12-31`;
  return (data.accounts || []).some(a => existedAt(a, yearEnd)) || (data.history || []).some(s => s.date <= yearEnd);
};

const checkedLabel = (checkedOn: string | undefined, yearEnd: string, refYear: number) =>
  checkedOn && checkedOn >= yearEnd
    ? `vérifié le ${dayLabel(checkedOn, refYear)}`
    : checkedOn
      ? `dernier solde constaté le ${dayLabel(checkedOn, refYear)}`
      : 'jamais vérifié';

/**
 * Comptes de la clôture : ceux à vérifier au 31 décembre (étape 1) et les placements à relevé
 * annuel (étape 3). Partagé par la liste et la feuille de clôture.
 */
export const closingScope = (
  data: Pick<GlobalAppData, 'accounts'>,
  year: number,
): { balanceAccounts: SavingsAccount[]; placements: SavingsAccount[] } => {
  const inScope = (data.accounts || []).filter(a => existedAt(a, `${year}-12-31`));
  return {
    balanceAccounts: inScope.filter(a => !STATEMENT_TYPES.includes(a.type) && freshnessLimitDays(a.type) !== null),
    placements: inScope.filter(a => STATEMENT_TYPES.includes(a.type) && a.totalAmount > 0.005),
  };
};

/**
 * En décembre, l'année qui se finit : sa clôture s'ouvre le 1er janvier, il n'y a rien à saisir avant. Sans
 * cette annonce, l'Historique proposait encore, un 31 décembre, de clôturer l'année d'avant. `null` le reste
 * de l'année, ou sans compte à clôturer.
 */
export const upcomingClosing = (data: Pick<GlobalAppData, 'accounts' | 'history'>, now: Date): number | null =>
  now.getMonth() === 11 && closingApplies(data, now.getFullYear()) ? now.getFullYear() : null;

export interface ClosingInterestRow {
  /** Part des intérêts reconnus comme tels (réponse donnée ou nature enregistrée) : elle seule entre dans les totaux. */
  counted: number;
  account: SavingsAccount;
  /** Intérêts de l'année que la banque a dû créditer, après impôt quand elle le retient. */
  expected: number;
  /** Ce qui reste à enregistrer (`null` : plus rien). */
  pending: { year: number; amount: number } | null;
  /** Intérêts enregistrés : le montant saisi, quel qu'il soit ; 0 si aucun. */
  recorded: number;
  /** Une partie de ces intérêts compte encore comme un versement (mouvement renommé « Intérêts » après coup). */
  asDeposit: boolean;
  /** « La banque n'a rien crédité » : 0 € saisi dans la clôture. */
  none: boolean;
  /** Entrées notées depuis le 31 décembre, sous un autre nom : l'une pourrait être ces intérêts (jamais comptée d'office). */
  candidates: AccountMovement[];
  /** « après impôt et prélèvements sociaux », pour un compte imposé chaque année. */
  taxNote: string | null;
  /** Un impôt sur le revenu est retenu par la banque. */
  taxed: boolean;
  /** Calcul sur l'année entière, faute de date d'ouverture (isInterestEstimated). */
  estimated?: boolean;
}

/**
 * Intérêts crédités au 31 décembre (étape 2), pour les comptes crédités ce jour-là (livrets,
 * épargne logement) : un compte à terme, ou un livret payé chaque mois, suit son contrat. La ligne
 * est faite dès que des intérêts de l'année sont enregistrés (`recorded` : l'écart avec le calcul de
 * Pécule n'est jamais reproposé, ce seraient des intérêts fictifs), ou quand la banque n'a rien
 * crédité (`none`). Une correction de solde ne règle rien à elle seule : notée le 31 décembre, elle
 * date d'avant le crédit ; notée en janvier, elle vient d'un solde relu, qui ne bougera plus quand
 * les intérêts seront notés au 31 décembre (voir LaterReading).
 */
export const closingInterestRows = (
  data: Pick<GlobalAppData, 'accounts' | 'fiscalConfig'> & { config?: Pick<Config, 'yearClosings'> },
  year: number,
  now: Date = clockDate(),
): ClosingInterestRow[] => {
  const yearEnd = `${year}-12-31`;
  const todayISO = formatISODay(now);
  const seen = todayISO > yearEnd;
  const fiscal = data.fiscalConfig ?? DEFAULT_FISCAL_CONFIG;
  const checked = data.config?.yearClosings?.[String(year)]?.checked ?? [];
  return (data.accounts || [])
    .filter(a => existedAt(a, yearEnd) && isCreditedAtYearEnd(a, year))
    .map(a => ({ a, credited: computeCreditedInterest(a, year, fiscal) }))
    .filter(r => r.credited.amount > 0.005)
    .map(({ a, credited }) => {
      const expected = credited.amount;
      const none = checked.includes(noInterestCheck(a.id));
      const { interest: noted, others } = seen
        ? yearEndInterestMovements(a, year, todayISO, expected)
        : { interest: [], others: [] };
      const recorded = Math.max(0, sumMovements(noted));
      const open = recorded === 0 && !none;
      return {
        account: a,
        expected,
        recorded,
        counted: Math.max(0, sumMovements(noted.filter(countsAsInterest))),
        none,
        asDeposit: noted.some(m => !m.kind),
        taxNote: credited.taxNote,
        taxed: credited.taxed,
        ...(isInterestEstimated(a, year) ? { estimated: true } : {}),
        candidates:
          open && seen ? [...interestCandidates(a, year, todayISO), ...others.filter(m => m.type === 'IN')] : [],
        pending: open ? { year, amount: round2(expected) } : null,
      };
    });
};

/** Où en sont les intérêts d'un compte, en quelques mots (liste et feuille de clôture). */
export const closingInterestText = (
  row: Pick<ClosingInterestRow, 'pending' | 'recorded' | 'none'>,
  byHand: boolean,
): string => {
  if (row.recorded > 0) return `${eur2(row.recorded)} enregistrés`;
  if (row.none) return "aucun intérêt crédité, d'après votre saisie";
  return byHand
    ? "déjà enregistrés, d'après votre coche"
    : `${eur2(row.pending?.amount ?? 0)} attendus : à enregistrer`;
};

/** L'étape des intérêts une fois faite, en une phrase : jamais « enregistrés » quand aucun ne l'est. */
export const closingInterestSummary = (rows: ClosingInterestRow[], byHand: boolean): string => {
  if (rows.some(r => r.asDeposit))
    return "Intérêts enregistrés, mais encore comptés comme un versement : ils sortiront de l'épargne quand vous confirmerez le solde au 31 décembre.";
  if (rows.some(r => r.recorded > 0)) return 'Intérêts enregistrés, hors épargne.';
  return byHand ? "Déjà enregistrés, d'après votre coche." : "Aucun intérêt crédité, d'après votre saisie.";
};

/**
 * Solde lu à la banque après la date d'un relevé : il fait foi pour aujourd'hui. Ce qu'on apprend
 * ensuite sur le 31 décembre s'inscrit à cette date et se reprend sur la relecture (BalanceUpdate,
 * `reread`), sinon le solde du jour deviendrait faux.
 */
export interface LaterReading {
  date: string;
  label: string;
  kind?: 'adjustment' | 'valuation';
  /**
   * Un écart a été constaté ce jour-là : la banque avait déjà crédité les intérêts du 31 décembre.
   * Un solde seulement confirmé tel quel (aucun écart) ne les comprenait pas encore.
   */
  withInterest: boolean;
  /** Cet écart (0 : solde confirmé tel quel). */
  gap: number;
}

/**
 * Solde relu plusieurs fois en janvier : la relecture dont la hausse peut contenir les intérêts
 * (`expected`), que la banque n'affiche parfois que quelques jours plus tard ; sinon la première.
 */
const laterReading = (a: SavingsAccount, yearEnd: string, todayISO: string, expected: number): LaterReading | null => {
  const readings = a.movements
    .filter(m => m.date > yearEnd && m.date <= todayISO && isBalanceReading(m) && m.tag !== 'reread')
    .sort((x, y) => x.date.localeCompare(y.date));
  const gapOf = (m: AccountMovement) => sumMovements(readings.filter(r => r.date === m.date && r.kind === m.kind));
  const first = (expected >= EPS ? readings.find(m => coversInterest(gapOf(m), expected)) : undefined) ?? readings[0];
  const confirmed =
    a.balanceCheckedAt && a.balanceCheckedAt > yearEnd && a.balanceCheckedAt <= todayISO
      ? a.balanceCheckedAt
      : undefined;
  const date = first?.date ?? confirmed;
  if (!date) return null;
  // La reprise a la nature de la lecture qu'elle compense (un placement corrigé depuis sa fiche est une
  // correction, pas une variation de cours) ; sans lecture, celle que « Actualiser » aurait donnée.
  const kind = first ? first.kind : tracksDeposits(a.type) ? 'valuation' : undefined;
  const nature =
    kind === 'valuation'
      ? { label: 'Valorisation', kind: 'valuation' as const }
      : kind === 'adjustment'
        ? { label: 'Correction de solde', kind: 'adjustment' as const }
        : { label: 'Actualisation' };
  return { date, ...nature, withInterest: !!first, gap: first ? gapOf(first) : 0 };
};

export interface ClosingBalance {
  /** Solde total au 31 décembre, comme la banque l'affiche. */
  atYearEnd: number;
  /** Solde relu depuis, qui ne bougera plus. */
  reread: LaterReading | null;
  /** Part des parents ce jour-là : le solde ne peut pas être plus petit. */
  parental: number;
  /** Intérêts de l'année notés après le 31 décembre : compris dans `atYearEnd`, à remettre à cette date. */
  lateInterest: AccountMovement[];
  /** Intérêts à ranger avec le solde : ceux-là, et ceux du 31 décembre encore comptés comme un versement. */
  interestToFile: AccountMovement[];
  /** Le solde du 31 décembre lui-même a été constaté (relevé, clôture) : seule une nouvelle lecture le change. */
  checked: boolean;
}

/**
 * Solde d'un compte au 31 décembre : celui de Pécule, plus les intérêts de l'année notés après cette
 * date (vus et saisis en janvier, ils y sont déjà chez la banque). Seulement pour les comptes qui les
 * reçoivent ce jour-là, et l'assurance vie : ceux d'un compte à terme ou d'un compte payé chaque
 * mois appartiennent au mois où ils sont versés. Assurance vie : un versement qui s'appelle
 * « Intérêts » reste un versement, ses versements cumulés le comprennent. `expected` : intérêts calculés.
 */
export const closingBalance = (a: SavingsAccount, year: number, now: Date, expected = 0): ClosingBalance => {
  const yearEnd = `${year}-12-31`;
  const todayISO = formatISODay(now);
  const credited = isCreditedAtYearEnd(a, year);
  const noted =
    credited || a.type === AccountType.ASSURANCE_VIE
      ? yearEndInterestMovements(a, year, todayISO, expected).interest.filter(m => credited || m.kind)
      : [];
  const lateInterest = noted.filter(m => m.date > yearEnd);
  const parental = Math.max(0, balanceAt(a, yearEnd, 'parental'));
  return {
    atYearEnd: round2(balanceAt(a, yearEnd) + parental + sumMovements(lateInterest)),
    parental,
    reread: laterReading(a, yearEnd, todayISO, expected),
    lateInterest,
    interestToFile: noted.filter(m => m.date > yearEnd || !m.kind),
    checked: a.balanceCheckedAt === yearEnd || a.movements.some(m => m.date === yearEnd && isBalanceReading(m)),
  };
};

export interface AccountYearInterest {
  account: SavingsAccount;
  /** Intérêts de l'année : le montant noté quand il existe, 0 € si la banque n'a rien crédité, sinon le calcul. */
  amount: number;
  /** Ceux que le capital des parents a produits. */
  parental: number;
  /** Montant noté par vous, ou « rien crédité » : plus une estimation. */
  noted: boolean;
}

/**
 * Intérêts de l'année, compte par compte, tels que la banque les verse. SEULE lecture : « Votre
 * année », clôture et carte « Intérêts de 2026 » du Rendement. Un montant noté compte même quand
 * Pécule ne sait pas calculer les intérêts du compte (pas de taux). Un compte supprimé depuis y est encore.
 */
export const yearInterestByAccount = (
  data: Pick<GlobalAppData, 'accounts' | 'closedAccounts' | 'fiscalConfig'> & { config?: Pick<Config, 'yearClosings'> },
  year: number,
  now: Date = clockDate(),
): AccountYearInterest[] => {
  const fiscal = data.fiscalConfig ?? DEFAULT_FISCAL_CONFIG;
  const todayISO = formatISODay(now);
  const accounts = withClosedAccounts(data);
  const rows = new Map(closingInterestRows({ ...data, accounts }, year, now).map(r => [r.account.id, r]));
  return accounts.map(account => {
    const expected = computeCreditedParentalInterest([account], year, fiscal);
    const row = rows.get(account.id);
    const recorded = row
      ? row.counted
      : todayISO > `${year}-12-31` && isCreditedAtYearEnd(account, year)
        ? Math.max(0, sumMovements(yearEndInterestMovements(account, year, todayISO).interest.filter(countsAsInterest)))
        : 0;
    // Au centime, compte par compte, comme la banque les verse : les lignes écrites font le total écrit.
    const amount = round2(recorded > 0 ? recorded : row?.none ? 0 : expected.total);
    return {
      account,
      amount,
      parental: expected.total > 0 ? amount * (expected.parental / expected.total) : 0,
      noted: recorded > 0 || !!row?.none,
    };
  });
};

/**
 * Le total de ces intérêts (yearInterestByAccount). `parental` : ceux que le capital des parents a
 * produits, et qu'ils offrent ; le montant noté à la restitution fait foi. Jamais plus que le total :
 * ils en font partie.
 */
export const yearInterest = (
  data: Pick<GlobalAppData, 'accounts' | 'closedAccounts' | 'fiscalConfig' | 'parentalRestitution'> & {
    config?: Pick<Config, 'yearClosings'>;
  },
  year: number,
  now: Date = clockDate(),
): { total: number; parental: number } => {
  let total = 0,
    parental = 0;
  for (const r of yearInterestByAccount(data, year, now)) {
    total += r.amount;
    parental += r.parental;
  }
  const offered = data.parentalRestitution?.done?.interestsOffered.find(i => i.year === year)?.amount;
  total = round2(total);
  return { total, parental: Math.min(total, offered ?? parental) };
};

/**
 * Liste de clôture de `year`, à la date `now` (l'année suivante en principe). Les étapes sans
 * objet sont absentes : pas de compte concerné, plus de capital des parents ni de restitution
 * dans l'année.
 */
export const buildYearClosing = (data: GlobalAppData, year: number, now: Date = clockDate()): YearClosing => {
  const accounts = data.accounts || [];
  const record = closingRecordOf(data.config, year);
  const checked = new Set(record.checked ?? []);
  const todayISO = formatISODay(now);
  const yearEnd = `${year}-12-31`;
  const nextYearStart = `${year + 1}-01-01`;
  const refYear = year + 1;
  const steps: YearClosingStep[] = [];
  const { balanceAccounts, placements } = closingScope(data, year);

  // 1. Soldes au 31 décembre : constatés depuis (Actualiser, fiche, « Confirmer le solde »).
  if (balanceAccounts.length > 0) {
    const items = balanceAccounts.map(a => {
      const on = lastBalanceCheck(a, todayISO);
      return { key: a.id, label: a.name, detail: checkedLabel(on, yearEnd, refYear), done: !!on && on >= yearEnd };
    });
    const left = items.filter(i => !i.done).length;
    steps.push({
      id: 'balances',
      title: 'Vérifier les soldes au 31 décembre',
      done: left === 0,
      items,
      detail:
        left === 0
          ? 'Tous vos soldes ont été vérifiés depuis le 31 décembre.'
          : `${plural(left, 'compte à vérifier', 'comptes à vérifier')} : comparez avec votre banque, puis Actualiser (même sans changement, le solde est noté comme vérifié).`,
      buttons: [{ label: 'Actualiser', action: { type: 'navigate', view: 'update' } }],
    });
  }

  // 2. Intérêts crédités au 31 décembre (closingInterestRows : la proposition d'« Actualiser »).
  const interestRows = closingInterestRows(data, year, now);
  if (interestRows.length > 0) {
    const byHand = checked.has(CLOSING_CHECKS.interest);
    const items = interestRows.map(row => ({
      key: row.account.id,
      label: row.account.name,
      done: !row.pending || byHand,
      detail: closingInterestText(row, byHand),
    }));
    const offered = yearInterest(data, year, now).parental;
    const parents =
      offered >= 1
        ? ` Dont environ ${eur0(offered)} produits par le capital de vos parents : ils vous sont offerts.`
        : '';
    const done = byHand || items.every(i => i.done);
    steps.push({
      id: 'interest',
      title: `Enregistrer les intérêts ${year}`,
      done,
      items,
      detail:
        (done
          ? closingInterestSummary(interestRows, byHand)
          : "Ces comptes ont reçu leurs intérêts le 31 décembre. Notez ce que la banque a crédité (0 si elle n'a rien versé) : Pécule ne les compte pas comme de l'argent mis de côté.") +
        parents,
      check: {
        key: CLOSING_CHECKS.interest,
        checked: byHand,
        label: interestRows.length > 1 ? 'Tous déjà enregistrés' : 'Déjà enregistrés',
        hint: `Cochez si vous avez déjà saisi ces intérêts dans un mouvement${interestRows.length > 1 ? ', pour chacun de ces comptes' : ''}`,
      },
      buttons: [{ label: 'Actualiser', action: { type: 'navigate', view: 'update' } }],
    });
  }

  // 3. Relevés annuels des placements : valeur au 31/12 et versements ; taux servi du fonds
  //    euros de l'assurance vie (publié par l'assureur en janvier).
  if (placements.length > 0) {
    const items: YearClosingItem[] = placements.map(a => {
      const on = lastBalanceCheck(a, todayISO);
      const done = !!on && on >= yearEnd;
      return {
        key: a.id,
        label: a.name,
        done,
        detail: done
          ? `valeur reportée le ${dayLabel(on as string, refYear)}`
          : "valeur au 31 décembre et versements de l'année à reporter",
      };
    });
    const lifeInsurance = placements.filter(a => a.type === AccountType.ASSURANCE_VIE);
    for (const a of lifeInsurance) {
      // Même trace que la tâche « Taux servi » de l'Accueil (lib/finance : findAvRateUpdatesDue).
      const done = isRateReviewedSince(a, nextYearStart);
      items.push({
        key: `rate:${a.id}`,
        label: `${a.name} : taux servi ${year}`,
        done,
        detail: done ? 'taux vérifié' : "à reporter dans Mes comptes, ou à confirmer s'il n'a pas changé",
        button: done ? undefined : { label: 'Taux inchangé', action: { type: 'confirm-rate', accountId: a.id } },
      });
    }
    steps.push({
      id: 'statements',
      title: 'Relevés annuels des placements',
      done: items.every(i => i.done),
      items,
      detail: `Reportez la valeur au 31 décembre et les versements de chaque relevé : les plus-values restent justes.${lifeInsurance.length > 0 ? ` Le taux servi ${year} du fonds euros est publié par l'assureur en janvier.` : ''}`,
      buttons: [
        { label: 'Actualiser', action: { type: 'navigate', view: 'update' } },
        ...(lifeInsurance.length > 0
          ? [{ label: 'Mes comptes', action: { type: 'navigate', view: 'accounts' } } as YearClosingButton]
          : []),
      ],
    });
  }

  // 4. Restitution du capital des parents, quand elle appartient à cette clôture : faite dans
  //    l'année (un 1er janvier clôt l'année d'avant, dont il garde les intérêts), ou encore à
  //    faire, sans date ou prévue d'ici la fin de la saison de clôture. Une restitution prévue
  //    des années plus tard ne bloque pas les clôtures d'avant. Logique de restitution
  //    inchangée : Part parentale.
  const restitution = data.parentalRestitution;
  const restituted = restitution?.done;
  const ofThisYear = (iso: string) => iso >= `${year}-03-01` && iso < `${year + 1}-03-01`;
  if (restituted?.kept) {
    // Argent gardé : rien à rendre, donc aucune étape.
  } else if (restituted && ofThisYear(restituted.date)) {
    const total = restituted.accounts.reduce((s, r) => s + r.amount, 0);
    steps.push({
      id: 'restitution',
      title: 'Restitution du capital de vos parents',
      done: true,
      items: [],
      detail: `${eur0(total)} rendus le ${dayLabel(restituted.date, refYear)}. Vous continuez en solo.`,
      buttons: [{ label: 'Part parentale', action: { type: 'navigate', view: 'parental' } }],
    });
  } else if (
    !restituted &&
    hasParentalCapital(accounts) &&
    (!restitution?.plannedDate || restitution.plannedDate < `${year + 1}-03-01`)
  ) {
    const total = accounts.reduce((s, a) => s + a.parentalCapital, 0);
    const planned = restitution?.plannedDate;
    steps.push({
      id: 'restitution',
      title: 'Restitution du capital de vos parents',
      done: false,
      items: [],
      detail:
        planned && planned < todayISO
          ? // Date passée et restitution pas enregistrée : on en parle au passé.
            `Elle était prévue le ${dayLabel(planned, refYear)} : rendez l'argent (${eur0(total)}), puis enregistrez-la dans Part parentale.`
          : planned
            ? `Prévue le ${dayLabel(planned, refYear)} : ${eur0(total)} à rendre. Une fois les virements faits, enregistrez-la dans Part parentale.`
            : `${eur0(total)} de capital de vos parents sur vos comptes : préparez la restitution dans Part parentale.`,
      buttons: [{ label: 'Part parentale', action: { type: 'navigate', view: 'parental' } }],
    });
  }

  // 5. « Votre année » : cochée quand on l'ouvre depuis la clôture.
  steps.push({
    id: 'review',
    title: `Votre année ${year}`,
    done: checked.has(CLOSING_CHECKS.review),
    items: [],
    detail: 'Votre année en quelques chiffres : mis de côté, intérêts, ce qui a compté.',
    buttons: [{ label: `Voir votre année ${year}`, action: { type: 'open-review' } }],
  });

  // 6. Déclaration du printemps : les points de l'aide à la déclaration qui vous concernent,
  //    et les reçus fiscaux des dons encore manquants.
  const topics = taxReturnTopics(buildTaxReturnChecklist(data, year));
  const donations = computeDonationSummary(data.donations || [], year);
  const taxItems: YearClosingItem[] =
    donations.count > 0
      ? [
          {
            key: 'receipts',
            label: 'Reçus fiscaux des dons',
            done: donations.missingReceipts.length === 0,
            detail:
              donations.missingReceipts.length === 0
                ? 'tous les reçus sont là'
                : `${plural(donations.missingReceipts.length, 'reçu manquant', 'reçus manquants')} : ${listFr(donations.missingReceipts.map(d => d.organization))}`,
          },
        ]
      : [];
  const taxByHand = checked.has(CLOSING_CHECKS.taxReturn);
  steps.push({
    id: 'tax-return',
    title: `Préparer la déclaration des revenus ${year}`,
    done: taxByHand,
    items: taxItems,
    detail: `${topics.length > 0 ? `À vérifier au printemps : ${listFr(topics)}.` : 'Rien de particulier repéré : comparez vos salaires avec vos fiches de paie.'} La déclaration en ligne ouvre en avril.`,
    check: { key: CLOSING_CHECKS.taxReturn, label: "C'est noté", checked: taxByHand },
    buttons: [{ label: 'Voir les cases', action: { type: 'show-tax-return' } }],
  });

  // 7. Paramètres fiscaux de la nouvelle année : le barème de l'impôt à appliquer s'il en existe
  //    un plus récent, puis plafond LEP, abattement et barème confirmés. Mêmes données que les
  //    rappels « Nouveau barème » et « Nouvelle année » de l'Accueil, effacés pendant la clôture.
  const fiscal = data.fiscalConfig ?? DEFAULT_FISCAL_CONFIG;
  const newScale = findFiscalReview(fiscal, now).newScale;
  const paramsReviewed = (fiscal.paramsReviewedYear ?? 0) >= year + 1;
  const fiscalItems: YearClosingItem[] = [];
  if (newScale)
    fiscalItems.push({
      key: 'tax-scale',
      label: "Nouveau barème de l'impôt",
      done: false,
      detail: `${newScale.label} : votre paie nette après impôt est encore calculée avec l'ancien`,
      button: { label: 'Appliquer', action: { type: 'apply-tax-scale' } },
    });
  fiscalItems.push({
    key: 'fiscal-params',
    label: 'Plafond LEP, abattement et barème',
    done: paramsReviewed,
    detail: paramsReviewed
      ? `vérifiés pour ${year + 1}`
      : `plafond LEP ${formatEUR(fiscal.lepIncomeCeiling ?? 0)}, abattement plafonné à ${formatEUR(fiscal.standardAllowanceCap ?? 0)}, ${pendingTaxScale(fiscal, now) ?? `barème ${fiscal.taxScaleYear ?? 'personnalisé'}`}`,
    button: paramsReviewed
      ? undefined
      : { label: "C'est à jour", action: { type: 'confirm-fiscal-params', year: year + 1 } },
  });
  steps.push({
    id: 'fiscal-params',
    title: `Paramètres fiscaux ${year + 1}`,
    done: paramsReviewed && !newScale,
    items: fiscalItems,
    detail: `Pécule calcule votre impôt et vos droits au LEP avec le plafond de revenus du LEP, l'abattement plafonné et le barème appliqué aux revenus ${year}. Comparez-les avec la brochure pratique de l'impôt sur le revenu de l'année (impots.gouv.fr), puis touchez « C'est à jour ».`,
    buttons: [{ label: 'Ouvrir les paramètres', action: { type: 'navigate', view: 'settings' } }],
  });

  // 8. Archive de l'année, sur l'appareil.
  const json = checked.has(CLOSING_CHECKS.archiveJson);
  const csv = checked.has(CLOSING_CHECKS.archiveCsv);
  steps.push({
    id: 'archive',
    title: 'Garder une archive sur cet appareil',
    done: json && csv,
    detail:
      "Deux fichiers, chez vous : toutes vos données (réimportables dans Pécule) et les mouvements et soldes de l'année (pour Excel).",
    items: [
      {
        key: CLOSING_CHECKS.archiveJson,
        label: 'Toutes vos données (JSON)',
        done: json,
        detail: json ? 'téléchargé' : 'à télécharger',
        button: { label: 'Télécharger', action: { type: 'download-json' } },
      },
      {
        key: CLOSING_CHECKS.archiveCsv,
        label: `Mouvements et soldes ${year} (CSV)`,
        done: csv,
        detail: csv ? 'téléchargé' : 'à télécharger',
        button: { label: 'Télécharger', action: { type: 'download-csv' } },
      },
    ],
    buttons: [],
  });

  // 9. Clôture : les rappels de clôture de l'année s'arrêtent.
  const closedOn = record.closedOn;
  steps.push({
    id: 'close',
    title: `Clôturer l'année ${year}`,
    done: !!closedOn,
    items: [],
    detail: closedOn
      ? `Année clôturée le ${dayLabel(closedOn, refYear)} : plus de rappel de clôture. Vous pouvez la rouvrir.`
      : "Les rappels de clôture s'arrêtent ; vous pourrez rouvrir l'année.",
    buttons: [
      closedOn
        ? { label: 'Rouvrir', action: { type: 'reopen' } }
        : { label: `Clôturer ${year}`, action: { type: 'close' } },
    ],
  });

  const counted = steps.filter(s => s.id !== 'close');
  return { year, closedOn, steps, done: counted.filter(s => s.done).length, total: counted.length };
};

/** Étapes encore à faire (titres), hors la clôture elle-même : confirmation avant de clôturer. */
export const remainingSteps = (closing: YearClosing): string[] =>
  closing.steps.filter(s => s.id !== 'close' && !s.done).map(s => s.title);

export interface YearClosingStatus {
  year: number;
  closed: boolean;
  /** Janvier-février : la clôture est proposée sur l'Accueil. */
  inSeason: boolean;
  /** Avancement (calculé en saison, année ouverte ; 0 sinon). */
  done: number;
  total: number;
}

/**
 * État de la clôture pour l'Accueil : l'année écoulée, close ou non, et son avancement en
 * saison. `null` quand il n'y a rien à clôturer (aucun compte suivi l'an dernier).
 */
export const yearClosingStatus = (data: GlobalAppData, now: Date = clockDate()): YearClosingStatus | null => {
  const year = closingYearOf(now);
  if (!closingApplies(data, year)) return null;
  const closed = isYearClosed(data.config, year);
  const inSeason = isClosingSeason(now);
  if (!inSeason || closed) return { year, closed, inSeason, done: 0, total: 0 };
  const c = buildYearClosing(data, year, now);
  return { year, closed, inSeason, done: c.done, total: c.total };
};

// ---------------------------------------------------------------------------
// Archive CSV de l'année
// ---------------------------------------------------------------------------

const natureOf = (m: AccountMovement): string =>
  isInitialBalance(m)
    ? 'Solde initial'
    : m.kind === 'valuation'
      ? 'Variation de valeur'
      : m.tag === 'kept'
        ? 'Argent des parents gardé (hors épargne)'
        : m.kind === 'parental'
          ? 'Part des parents'
          : m.tag === 'reread'
            ? 'Reprise sur un solde relu'
            : m.tag === 'deposit-correction'
              ? 'Versement corrigé'
              : m.kind === 'adjustment'
                ? 'Intérêts ou correction (hors épargne)'
                : m.type === 'IN'
                  ? 'Versement'
                  : 'Retrait';

const MOVEMENT_HEADER = ['Date', 'Compte', 'Établissement', 'Libellé', 'Nature', 'Montant (€)'];
type AccountMove = { a: SavingsAccount; m: AccountMovement };
/** Un compte supprimé de Pécule est nommé comme tel : son nom ne figure plus dans l'app. */
const movementRow =
  (closed: ReadonlySet<SavingsAccount>) =>
  ({ a, m }: AccountMove): CsvCell[] => [
    m.date,
    closed.has(a) ? `${a.name} (supprimé)` : a.name,
    a.institution,
    m.label,
    natureOf(m),
    csvAmount(signedAmount(m)),
  ];
const movesByDate = (x: AccountMove, y: AccountMove) =>
  x.m.date.localeCompare(y.m.date) || x.a.name.localeCompare(y.a.name);
/** Tous les mouvements de tous les comptes, supprimés compris, du plus ancien au plus récent (Excel, Google Sheets). */
export const movementsCsvRows = (data: Pick<GlobalAppData, 'accounts' | 'closedAccounts'>): CsvCell[][] => [
  MOVEMENT_HEADER,
  ...withClosedAccounts(data)
    .flatMap(a => a.movements.map(m => ({ a, m })))
    .sort(movesByDate)
    .map(movementRow(new Set(data.closedAccounts))),
];

/**
 * Mouvements de l'année (tous les comptes, dans l'ordre des dates), puis les soldes au
 * 31 décembre compte par compte, les mêmes que « Votre année ». La colonne des parents n'apparaît
 * que s'ils avaient du capital ce jour-là ; la remarque, que si un compte a été ajouté à Pécule
 * après : son solde d'alors est repris de l'ajout (ouverture connue), ou inconnu, donc laissé vide
 * et jamais écrit « 0,00 ». Un compte supprimé depuis y garde ses mouvements, et son solde s'il en
 * avait un ce jour-là. Format d'Excel en français (lib/csv).
 */
export const yearArchiveCsv = (
  data: Pick<GlobalAppData, 'accounts' | 'closedAccounts'>,
  year: number,
): { fileName: string; rows: CsvCell[][] } => {
  const accounts = withClosedAccounts(data);
  const closed = new Set(data.closedAccounts);
  const from = `${year}-01-01`,
    to = `${year}-12-31`;
  const moves = accounts
    .flatMap(a => a.movements.filter(m => m.date >= from && m.date <= to).map(m => ({ a, m })))
    .sort(movesByDate);
  const balances = accounts
    .filter(a => !(a.openingDate && a.openingDate > to) || a.movements.some(m => m.date <= to))
    .map(a => {
      const owned = balanceAt(a, to),
        parental = Math.max(0, balanceAt(a, to, 'parental'));
      const start = a.movements.filter(isStartingBalance).sort((x, y) => x.date.localeCompare(y.date))[0];
      const late = start && start.date > to ? start : undefined;
      const unknown = !!late && countsFrom(a, late) > to && Math.abs(owned) + parental < EPS && !existedAt(a, to);
      if (closed.has(a)) return { a, owned, parental, unknown: false, note: 'supprimé de Pécule depuis' };
      return {
        a,
        owned,
        parental,
        unknown,
        note: late ? `${unknown ? 'suivi depuis le' : 'ajouté à Pécule le'} ${longDay(late.date)}` : '',
      };
    });
  const shown = balances.filter(b => !closed.has(b.a) || Math.abs(b.owned) + b.parental >= EPS);
  const withParents = shown.some(b => b.parental > 0.005);
  const withNotes = shown.some(b => b.note);
  return {
    fileName: `pecule-${year}-mouvements-et-soldes.csv`,
    rows: [
      [`Mouvements ${year}`],
      MOVEMENT_HEADER,
      ...moves.map(movementRow(closed)),
      [],
      [`Soldes au 31/12/${year}`],
      [
        'Compte',
        'Type',
        'Établissement',
        withParents ? 'Votre part (€)' : 'Solde (€)',
        ...(withParents ? ['Part des parents (€)', 'Total (€)'] : []),
        ...(withNotes ? ['Remarque'] : []),
      ],
      ...shown.map(({ a, owned, parental, unknown, note }) => [
        a.name,
        a.type,
        a.institution,
        ...[owned, ...(withParents ? [parental, round2(owned + parental)] : [])].map(n =>
          unknown ? '' : csvAmount(n),
        ),
        ...(withNotes ? [note] : []),
      ]),
    ],
  };
};

/**
 * Avancement avec l'étape « Clôturer » : « 3 étapes sur 9 » (la clôture compte, une fois faite).
 * `YearClosing.done` et `total` restent hors la clôture (notifications, Accueil).
 */
export const closingProgress = (
  closing: Pick<YearClosing, 'done' | 'total' | 'closedOn'>,
): { done: number; total: number } => ({ done: closing.done + (closing.closedOn ? 1 : 0), total: closing.total + 1 });
