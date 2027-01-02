// ================================================
// FILE: src/lib/schema.ts
// Forme du fichier de données Drive : version, valeurs par défaut, migration des anciens
// fichiers et comparaison canonique. UN SEUL point d'entrée (`migrate`) pour tout ce qui
// entre dans l'app : chargement Drive, import, restauration locale, synchronisation entre
// onglets, et lecture par le serveur de notifications.
// ================================================
import {
  AccountType,
  AppDoc,
  ExpenseSnapshot,
  FiscalConfig,
  GlobalAppData,
  PayBalance,
  PayBalanceSource,
  PayChecklist,
  PayRecord,
  PayslipRecord,
  PortfolioSnapshot,
  TaxBracket,
  TaxNoticeBalance,
  YearClosingRecord,
} from '../types';
import { DEFAULT_DECOTE, DEFAULT_FISCAL_CONFIG, DEFAULT_WORK_BENEFITS } from '../constants';
import { normalizeAccounts, dedupeMonthlySnapshots, migrateFiscalConfig, computeMonthlyPay } from './finance';
import { round2, sumEuros } from './money';
import { perTransferIns } from './perTransfers';
import { sanitizePayAdjustment } from './payAdjustment';
import { expectedSavingsMonth, savingsMonthOf, savingsMonthOfPay, usualPayDate } from './payCalendar';
import { isExtraNature } from './extraNature';
import { localTodayISO, parisDayOf, isDayShaped, isISODay, isOldISODay } from './dates';
import { sanitizePlannedWithdrawals } from './plannedWithdrawals';
import { readGuidedTour } from './guidedTour';
import {
  finite,
  isObj,
  sanitizeDonations,
  sanitizeExpenses,
  sanitizePayslips,
  sanitizeRecurring,
  sanitizeSubscriptions,
} from './schemaLists';
import { isValidPayslipPeriod, normalizePayslipPeriod } from './payslipPeriod';
import { stableStringify, writeOnce } from './sameContent';
import { sanitizeAdvances } from './advances';
import { sanitizeLoan } from './loan';
import { sanitizeBankFees } from './bankFees';
import { sanitizeWishCategories, sanitizeWishes } from './wishes';

/**
 * Version du format. À augmenter quand un changement rend le fichier illisible pour une
 * ancienne version de l'app : celle-ci refuse alors d'écrire (au lieu d'effacer ce
 * qu'elle ne connaît pas) et demande une mise à jour.
 */
export const APP_SCHEMA_VERSION = 3;
// Historique : 2 = format versionné (octobre 2026) ; 3 = paies reçues (`pays`), qui
// remplacent `payChecklist` et `config.payAdjustment`, et points de paie validés rangés par
// mois d'épargne (voir migratePays).

const DEFAULT_CONFIG: GlobalAppData['config'] = {
  grossAnnual: 45000,
  leisureBudget: 300,
  projectSavings: 200,
  taxRateManual: 0,
  extraMonthlyIncome: 0,
};

/** Données d'un tout premier lancement. */
export const emptyData = (): AppDoc => ({
  schemaVersion: APP_SCHEMA_VERSION,
  accounts: [],
  expenses: [],
  history: [],
  expensesHistory: [],
  payslips: [],
  pays: [],
  recurringMovements: [],
  subscriptions: [],
  donations: [],
  fiscalConfig: DEFAULT_FISCAL_CONFIG,
  workBenefits: DEFAULT_WORK_BENEFITS,
  config: { ...DEFAULT_CONFIG },
});

const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

const OPTIONAL_ACCOUNT_NUMBERS = ['totalDeposits', 'interestRate', 'ceiling', 'managementFee', 'euroFundPct'] as const;
/** Types de compte des premiers fichiers (janvier 2026), écrits sous un autre nom depuis. */
const LEGACY_ACCOUNT_TYPES: Readonly<Record<string, AccountType>> = {
  'PEE (Plan Epargne Entreprise)': AccountType.PEE,
  'Immobilier (SCPI/Physique)': AccountType.IMMOBILIER,
  Cryptomonnaies: AccountType.CRYPTO,
  'Compte Titres': AccountType.CTO,
  'Compte à Terme': AccountType.COMPTE_A_TERME,
};
/**
 * Fiche de paie au mois écrit autrement (« 01/2026 », « août 2026 », accepté autrefois) : ramené à
 * 'YYYY-MM', le seul format que lisent les calculs. Mois illisible ou impossible : laissé tel quel,
 * la liste des fiches le signale et propose de le corriger.
 */
const withPayslipPeriod = (p: PayslipRecord): PayslipRecord => {
  const raw = isObj(p.extracted) ? p.extracted.period : undefined;
  if (typeof raw !== 'string') return p;
  const period = normalizePayslipPeriod(raw);
  return period !== raw && isValidPayslipPeriod(period) ? { ...p, extracted: { ...p.extracted, period } } : p;
};
/** `{ year, ... }` lisible : année entière plausible et nombre fini positif sous `key`. */
const datedFigure = (v: unknown, key: 'rate' | 'amount'): boolean =>
  isObj(v) &&
  Number.isInteger(v.year) &&
  (v.year as number) >= 2000 &&
  (v.year as number) <= 2200 &&
  typeof v[key] === 'number' &&
  Number.isFinite(v[key]) &&
  (v[key] as number) >= (key === 'rate' ? -50 : 0);

const latestValidMoveDay = (moves: unknown[]): string | undefined =>
  moves.reduce<string | undefined>((best, m) => {
    if (!isObj(m) || !isISODay(m.date)) return best;
    return !best || m.date > best ? m.date : best;
  }, undefined);

const isText = (v: unknown): boolean => typeof v === 'string' && v !== '';
/** Champs facultatifs d'un mouvement : illisibles, ils sont retirés et la ligne reste. */
const OPTIONAL_MOVEMENT_FIELDS: readonly (readonly [string, (v: unknown) => boolean])[] = [
  ['linkId', isText],
  // Paie de rattachement illisible : le versement est rattaché par sa date.
  ['payId', isText],
  // Groupe illisible : la ligne se supprime seule, comme une ligne ordinaire.
  ['groupId', isText],
  // Lectures reprises illisibles : la reprise se lit seule.
  ['rereadOf', v => Array.isArray(v) && v.length > 0 && v.every(isText)],
  ['correctionOf', isText],
  // Effet sur les versements cumulés illisible : la suppression le retrouve comme pour un ancien retrait.
  ['fromPer', v => v === true],
  ['depositsDelta', v => v === null || finite(v) !== undefined],
];

/**
 * Mouvement remis d'aplomb, ou `null` s'il est inutilisable (sens, date ou montant absents). Un
 * mouvement déjà sain est rendu TEL QUEL, sans copie : c'est le cas de presque tous, relus à
 * chaque chargement et à chaque comparaison, et le même objet se reconnaît d'une version à l'autre.
 */
const repairMovement = (
  m: Record<string, unknown>,
  fallbackId: () => string,
  fallbackDay: () => string,
): Record<string, unknown> | null => {
  if ((m.type !== 'IN' && m.type !== 'OUT') || typeof m.date !== 'string') return null;
  const amount = finite(m.amount);
  if (amount === undefined || amount < 0) return null;
  let out = m;
  const set = (k: string, v: unknown) => {
    if (Object.is(m[k], v)) return;
    if (out === m) out = { ...m };
    out[k] = v;
  };
  if (!isISODay(m.date)) set('date', fallbackDay());
  set('amount', amount);
  if (!isText(m.id)) set('id', fallbackId());
  if (typeof m.label !== 'string') set('label', '');
  for (const [k, readable] of OPTIONAL_MOVEMENT_FIELDS) {
    if (m[k] === undefined || readable(m[k])) continue;
    if (out === m) out = { ...m };
    delete out[k];
  }
  const effect = finite(out.depositsDelta);
  if (effect !== undefined) set('depositsDelta', round2(effect));
  return out;
};

/**
 * Remet un compte d'aplomb sans rien inventer : montants illisibles (texte, NaN, Infinity)
 * reconstitués quand c'est possible, total = part propre + part des parents au centime,
 * mouvements illisibles écartés (les soldes, eux, sont stockés à part et ne bougent pas).
 * Un fichier abîmé ne propage donc jamais de NaN dans les calculs.
 */
const sanitizeAccount = (a: Record<string, unknown>, index: number, savedDay?: string): Record<string, unknown> => {
  const parental = Math.max(0, finite(a.parentalCapital) ?? 0);
  const total = finite(a.totalAmount);
  const owned = finite(a.ownedAmount) ?? (total !== undefined ? total - parental : 0);
  const out: Record<string, unknown> = {
    ...a,
    id: typeof a.id === 'string' && a.id ? a.id : `compte-${index + 1}`,
    name: typeof a.name === 'string' ? a.name : String(a.name ?? 'Compte'),
    institution: typeof a.institution === 'string' ? a.institution : '',
    ...(typeof a.type === 'string' && Object.hasOwn(LEGACY_ACCOUNT_TYPES, a.type)
      ? { type: LEGACY_ACCOUNT_TYPES[a.type] }
      : typeof a.type === 'string'
        ? {}
        : { type: AccountType.AUTRE }),
    ownedAmount: round2(owned),
    parentalCapital: round2(parental),
    // Somme des parts déjà arrondies : arrondir le total à part pouvait l'écarter d'un centime.
    totalAmount: sumEuros([owned, parental]),
  };
  for (const k of OPTIONAL_ACCOUNT_NUMBERS) {
    if (a[k] === undefined) continue;
    const n = finite(a[k]);
    if (n === undefined) delete out[k];
    else out[k] = n;
  }
  // « Compte détenu à l'étranger » : un oui/non, sinon non précisé (l'aide à la déclaration
  // demande alors de vérifier plutôt que de supposer).
  if (a.heldAbroad !== undefined && typeof a.heldAbroad !== 'boolean') delete out.heldAbroad;
  // Date du dernier solde constaté et « argent bloqué » : illisibles = absents.
  if (a.balanceCheckedAt !== undefined && !isISODay(a.balanceCheckedAt)) delete out.balanceCheckedAt;
  if (a.balanceNotedAt !== undefined && !isInstant(a.balanceNotedAt)) delete out.balanceNotedAt;
  if (a.blocked !== undefined && typeof a.blocked !== 'boolean') delete out.blocked;
  if (a.isTaxable !== undefined && typeof a.isTaxable !== 'boolean') delete out.isTaxable;
  // Ouverture, échéance et anciens taux : un jour impossible fausserait l'ancienneté et les intérêts.
  if (a.openingDate !== undefined && !isOldISODay(a.openingDate)) delete out.openingDate;
  if (a.contractEndDate !== undefined && !isOldISODay(a.contractEndDate)) delete out.contractEndDate;
  if (a.rateReviewedAt !== undefined && !isISODay(a.rateReviewedAt)) delete out.rateReviewedAt;
  if (a.tags !== undefined) {
    const tags = arr<unknown>(a.tags).filter(t => typeof t === 'string');
    if (tags.length > 0) out.tags = tags;
    else delete out.tags;
  }
  if (a.rateHistory !== undefined) {
    const history = arr<unknown>(a.rateHistory).flatMap(c => {
      const rate = isObj(c) && isOldISODay(c.date) ? finite(c.rate) : undefined;
      return isObj(c) && rate !== undefined ? [{ ...c, rate }] : [];
    });
    if (history.length > 0) out.rateHistory = history;
    else delete out.rateHistory;
  }
  const rawMoves = arr<unknown>(a.movements);
  // Jour prêté à un mouvement dont la date est illisible : cherché seulement s'il y en a un.
  let borrowed: string | undefined;
  const fallbackDay = () =>
    (borrowed ??=
      savedDay ??
      (isISODay(out.balanceCheckedAt) ? out.balanceCheckedAt : undefined) ??
      latestValidMoveDay(rawMoves) ??
      (isISODay(a.openingDate) ? a.openingDate : undefined) ??
      localTodayISO());
  out.movements = rawMoves.flatMap((m, i) => {
    const kept = isObj(m) ? repairMovement(m, () => `${String(out.id)}:mouvement-${i + 1}`, fallbackDay) : null;
    return kept ? [kept] : [];
  });
  return out;
};

/** Transferts de PER d'avant la marque `fromPer` : notés tant que l'autre moitié est là pour le dire. */
const markPerTransfers = (accounts: GlobalAppData['accounts']): GlobalAppData['accounts'] => {
  const ids = new Set(
    perTransferIns(accounts)
      .filter(m => !m.fromPer)
      .map(m => m.id),
  );
  return ids.size === 0
    ? accounts
    : accounts.map(a =>
        a.movements.some(m => ids.has(m.id))
          ? { ...a, movements: a.movements.map(m => (ids.has(m.id) ? { ...m, fromPer: true as const } : m)) }
          : a,
      );
};

/**
 * Objet complété par ses valeurs par défaut, en profondeur : chaque champ du modèle garde
 * son type (nombre fini, booléen, texte, sous-objet), un champ illisible reprend sa valeur
 * par défaut, et les champs inconnus sont conservés.
 */
const withDefaults = <T extends object>(raw: unknown, defaults: T): T => {
  const src = isObj(raw) ? raw : {};
  const out: Record<string, unknown> = { ...src };
  for (const [k, d] of Object.entries(defaults)) {
    const v = src[k];
    if (typeof d === 'number') out[k] = finite(v) ?? d;
    else if (typeof d === 'boolean') out[k] = typeof v === 'boolean' ? v : d;
    else if (typeof d === 'string') out[k] = typeof v === 'string' ? v : d;
    else if (isObj(d)) out[k] = withDefaults(v, d);
  }
  return out as T;
};

// Points mensuels : une date au moins « AAAA-MM » et des montants lisibles, sinon écartés
// (le tri et le dédoublonnage lisent la date, les graphiques les montants).
const MONTH_DATE = /^\d{4}-\d{2}/;
const sanitizeSnapshots = <T>(v: unknown, amounts: readonly string[]): T[] =>
  arr<unknown>(v).flatMap(s => {
    if (!isObj(s) || typeof s.date !== 'string' || !MONTH_DATE.test(s.date)) return [];
    const out: Record<string, unknown> = { ...s };
    for (const k of amounts) {
      const n = finite(s[k]);
      if (n === undefined) return [];
      out[k] = n;
    }
    return [out as T];
  });

/** Barème lisible (taux fini, limite finie ou infinie) ; `undefined` s'il n'en reste rien. */
const sanitizeBrackets = (v: unknown): TaxBracket[] | undefined => {
  if (!Array.isArray(v)) return undefined;
  const ok = v.flatMap(b => {
    if (!isObj(b)) return [];
    const rate = finite(b.rate);
    if (rate === undefined) return [];
    // Infinity devient `null` dans le JSON du fichier : les deux veulent dire « sans limite ».
    if (b.limit === null || b.limit === undefined || b.limit === Infinity)
      return [{ ...b, rate } as unknown as TaxBracket];
    const limit = finite(b.limit);
    return limit === undefined ? [] : [{ ...b, rate, limit } as unknown as TaxBracket];
  });
  return ok.length > 0 ? ok : undefined;
};

const FISCAL_NUMBERS = [
  'salaryChargesRate',
  'socialChargesCapital',
  'standardAllowance',
  'socialChargesLifeInsurance',
  'standardAllowanceMin',
  'standardAllowanceCap',
  'lepCeilingPerHalfPart',
  'donation75Ceiling',
  'lepIncomeCeiling',
  'lepHouseholdParts',
  'taxScaleYear',
  'paramsReviewedYear',
  'transportExemptUntil',
] as const;

/**
 * Paramètres fiscaux d'un fichier remis d'aplomb : champs illisibles retirés AVANT la mise à
 * niveau (qui se fonde sur l'absence d'un champ), puis champs obligatoires complétés par les
 * valeurs par défaut. Les champs facultatifs absents le restent (leur absence a un sens :
 * barème saisi à la main, alerte LEP désactivée…).
 */
const sanitizeFiscalConfig = (raw: unknown): FiscalConfig => {
  if (!isObj(raw)) return migrateFiscalConfig(DEFAULT_FISCAL_CONFIG);
  const f: Record<string, unknown> = { ...raw };
  for (const k of FISCAL_NUMBERS) {
    if (f[k] === undefined) continue;
    const n = finite(f[k]);
    if (n === undefined) delete f[k];
    else f[k] = n;
  }
  if (f.decote !== undefined) {
    if (isObj(f.decote)) f.decote = withDefaults(f.decote, DEFAULT_DECOTE);
    else delete f.decote;
  }
  // Inflation INSEE datée : écartée si illisible (la valeur livrée avec l'app prend le relais).
  if (f.inflation !== undefined && !datedFigure(f.inflation, 'rate')) delete f.inflation;
  if (f.taxBracketsHistory !== undefined) {
    const h = arr<unknown>(f.taxBracketsHistory).filter(e => isObj(e) && Array.isArray(e.brackets));
    if (h.length > 0) f.taxBracketsHistory = h;
    else delete f.taxBracketsHistory;
  }
  if (f.ceilingsHistory !== undefined) {
    const h = arr<unknown>(f.ceilingsHistory).filter(
      e =>
        isObj(e) &&
        ['livretA', 'ldds', 'lep'].includes(String(e.key)) &&
        typeof e.amount === 'number' &&
        e.amount > 0 &&
        typeof e.replacedOn === 'string' &&
        isISODay(e.replacedOn),
    );
    if (h.length > 0) f.ceilingsHistory = h;
    else delete f.ceilingsHistory;
  }
  // Avant la mise à niveau : la décote et l'abattement qui manquent sont ceux de ce barème.
  f.taxBrackets = sanitizeBrackets(f.taxBrackets) ?? DEFAULT_FISCAL_CONFIG.taxBrackets;
  const m = migrateFiscalConfig(f as unknown as FiscalConfig);
  return {
    ...m,
    salaryChargesRate: m.salaryChargesRate ?? DEFAULT_FISCAL_CONFIG.salaryChargesRate,
    socialChargesCapital: m.socialChargesCapital ?? DEFAULT_FISCAL_CONFIG.socialChargesCapital,
    standardAllowance: m.standardAllowance ?? DEFAULT_FISCAL_CONFIG.standardAllowance,
    ceilings: positiveOr(withDefaults(m.ceilings, DEFAULT_FISCAL_CONFIG.ceilings), DEFAULT_FISCAL_CONFIG.ceilings),
    legalMaturity: withDefaults(m.legalMaturity, DEFAULT_FISCAL_CONFIG.legalMaturity),
  };
};

/** Un plafond à 0 € (champ vidé dans une ancienne version) n'est pas un plafond : la valeur livrée avec l'app. */
const positiveOr = <T extends Record<keyof T, number>>(values: T, defaults: T): T =>
  Object.fromEntries(
    Object.entries(values).map(([k, v]) => [k, typeof v === 'number' && v > 0 ? v : defaults[k as keyof T]]),
  ) as T;

/** Objectifs annuels : « AAAA » → montant positif et fini ; `undefined` s'il n'en reste rien. */
const sanitizeYearGoals = (raw: unknown): Record<string, number> | undefined => {
  if (!isObj(raw)) return undefined;
  const out = Object.fromEntries(
    Object.entries(raw).filter(([y, v]) => /^\d{4}$/.test(y) && typeof v === 'number' && Number.isFinite(v) && v > 0),
  ) as Record<string, number>;
  return Object.keys(out).length > 0 ? out : undefined;
};

/** Soldes d'avis d'imposition : « AAAA » → { nature, montant positif, date facultative } ; `undefined` s'il n'en reste rien. */
const sanitizeTaxNoticeBalances = (raw: unknown): Record<string, TaxNoticeBalance> | undefined => {
  if (!isObj(raw)) return undefined;
  const out: Record<string, TaxNoticeBalance> = {};
  for (const [year, b] of Object.entries(raw)) {
    if (!/^\d{4}$/.test(year) || !isObj(b)) continue;
    if (
      (b.kind !== 'due' && b.kind !== 'refund') ||
      typeof b.amount !== 'number' ||
      !Number.isFinite(b.amount) ||
      b.amount <= 0
    )
      continue;
    const date = isISODay(b.date) ? b.date : undefined;
    out[year] = { kind: b.kind, amount: round2(b.amount), ...(date ? { date } : {}) };
  }
  return Object.keys(out).length > 0 ? out : undefined;
};

/**
 * Clôtures d'année (lib/yearClosing) remises d'aplomb : seules les années « AAAA » à objet
 * restent ; une date de clôture illisible est retirée (année rouverte), les coches gardent
 * leurs textes, sans doublon. `undefined` s'il n'en reste rien.
 */
const sanitizeYearClosings = (raw: unknown): Record<string, YearClosingRecord> | undefined => {
  if (!isObj(raw)) return undefined;
  const out: Record<string, YearClosingRecord> = {};
  for (const [year, rec] of Object.entries(raw)) {
    if (!/^\d{4}$/.test(year) || !isObj(rec)) continue;
    const r: Record<string, unknown> = { ...rec };
    if (r.closedOn !== undefined && !isISODay(r.closedOn)) delete r.closedOn;
    if (r.checked !== undefined) {
      const checked = [
        ...new Set(arr<unknown>(r.checked).filter((c): c is string => typeof c === 'string' && c !== '')),
      ];
      if (checked.length > 0) r.checked = checked;
      else delete r.checked;
    }
    out[year] = r as YearClosingRecord;
  }
  return Object.keys(out).length > 0 ? out : undefined;
};

const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/;
/** Instant technique tel que l'écrit toISOString : seul ce format se compare comme un texte. */
const isInstant = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v) && !Number.isNaN(Date.parse(v));
const sanitizeDone = (v: unknown) =>
  (isObj(v)
    ? Object.fromEntries(
        Object.entries(v).flatMap(([key, d]) => {
          if (!isObj(d)) return [];
          const out: Record<string, unknown> = { ...d };
          // Jour ou instant illisible : la ligne reste cochée, comme une coche d'avant.
          if (out.on !== undefined && !isISODay(out.on)) delete out.on;
          if (out.at !== undefined && !isInstant(out.at)) delete out.at;
          return [[key, out]];
        }),
      )
    : {}) as PayChecklist['done'];
const sanitizeLines = (v: unknown) =>
  arr<unknown>(v).filter(l => isObj(l) && typeof l.key === 'string') as unknown as PayRecord['lines'];

const BALANCE_SOURCES: readonly PayBalanceSource[] = ['typed', 'known', 'estimated', 'unknown'];
/**
 * Solde du compte courant d'une paie : écarté si ce qui restait avant la paie est illisible ;
 * un solde vu illisible est retiré, une source inconnue vaut « inconnu » (compté 0). Champs
 * inconnus conservés.
 */
const sanitizePayBalance = (v: unknown): PayBalance | undefined => {
  if (!isObj(v)) return undefined;
  const before = finite(v.before);
  if (before === undefined) return undefined;
  const out: Record<string, unknown> = { ...v, before };
  if (out.seen !== undefined) {
    const seen = finite(out.seen);
    if (seen === undefined) delete out.seen;
    else out.seen = seen;
  }
  if (out.withPay !== undefined && typeof out.withPay !== 'boolean') delete out.withPay;
  if (out.debited !== undefined) {
    const debited = finite(out.debited);
    if (debited === undefined || debited < 0) delete out.debited;
    else out.debited = debited;
  }
  if (!BALANCE_SOURCES.includes(out.source as PayBalanceSource)) out.source = 'unknown';
  return out as unknown as PayBalance;
};

/**
 * Paies reçues remises d'aplomb : une paie sans identifiant ou sans date de réception lisible
 * est écartée (comme un mouvement illisible) ; un montant illisible vaut 0, un mois d'épargne
 * illisible est recalculé (règle du 15), les lignes et coches abîmées sont retirées. Les
 * champs inconnus sont conservés.
 */
const sanitizePays = (v: unknown): PayRecord[] =>
  arr<unknown>(v).flatMap(p => {
    if (!isObj(p) || typeof p.id !== 'string' || !p.id || !isDayShaped(p.receivedOn)) return [];
    const out: Record<string, unknown> = { ...p, amount: finite(p.amount) ?? 0 };
    out.savingsMonth = savingsMonthOfPay(p as unknown as PayRecord);
    for (const k of ['bonus', 'toSave', 'unplaced'] as const) {
      if (out[k] === undefined) continue;
      const n = finite(out[k]);
      if (n === undefined) delete out[k];
      else out[k] = n;
    }
    if (out.kind !== undefined && out.kind !== 'extra') delete out.kind;
    // Nature : seulement sur un versement en plus, et lisible (absente : « Autre »).
    if (out.nature !== undefined && (out.kind !== 'extra' || !isExtraNature(out.nature))) delete out.nature;
    for (const k of ['reviewedAt', 'payslipId'] as const) {
      if (out[k] !== undefined && typeof out[k] !== 'string') delete out[k];
    }
    if (
      out.reimbursed !== undefined &&
      !(typeof out.reimbursed === 'number' && Number.isFinite(out.reimbursed) && out.reimbursed > 0)
    )
      delete out.reimbursed;
    if (
      out.advanceIds !== undefined &&
      !(Array.isArray(out.advanceIds) && out.advanceIds.every(x => typeof x === 'string'))
    )
      delete out.advanceIds;
    if (out.balance !== undefined) {
      const balance = sanitizePayBalance(out.balance);
      if (balance) out.balance = balance;
      else delete out.balance;
    }
    if (out.currentReading !== undefined) {
      const cr = out.currentReading;
      const stays = isObj(cr) ? finite(cr.stays) : undefined;
      if (
        isObj(cr) &&
        typeof cr.accountId === 'string' &&
        cr.accountId &&
        isDayShaped(cr.date) &&
        stays !== undefined
      ) {
        out.currentReading = {
          accountId: cr.accountId,
          date: cr.date,
          stays: round2(stays),
          ...(typeof cr.movementId === 'string' && cr.movementId ? { movementId: cr.movementId } : {}),
          ...(isDayShaped(cr.checkedBefore) ? { checkedBefore: cr.checkedBefore } : {}),
        };
      } else {
        delete out.currentReading;
      }
    }
    out.lines = sanitizeLines(p.lines);
    out.done = sanitizeDone(p.done);
    return [out as unknown as PayRecord];
  });

/**
 * Passage au schéma v3 : la paie devient un objet de données (PayRecord).
 *  - `payChecklist` (liste de la paie versée en `month`) devient la paie de son mois d'épargne,
 *    reçue à la date attendue, au montant de la paie théorique ; lignes et coches reprises
 *    (avec leurs mouvements) ;
 *  - `config.payAdjustment` devient `toSave` (capacité saisie) et `bonus` (somme en plus,
 *    ajoutée au montant reçu) de la paie de son mois d'épargne ;
 *  - `config.payReviewsDone` : mois de versement → mois d'épargne, même règle appliquée à la
 *    date attendue (paie le 27 : '2026-10' → '2026-11'). Seulement pour un fichier d'avant
 *    la v3 : la conversion ne se refait jamais.
 * Une paie déjà présente pour ce mois d'épargne garde ses valeurs. Les anciens champs sont
 * retirés une fois convertis (un ancien champ sans mois lisible reste tel quel).
 */
const migratePays = (doc: AppDoc & Record<string, unknown>, fromVersion: number) => {
  const paydayDay = doc.config.paydayDay;
  const pays = doc.pays;
  const payFor = (payMonth: string): PayRecord => {
    const receivedOn = usualPayDate(paydayDay, payMonth);
    const savingsMonth = savingsMonthOf(receivedOn);
    const existing = pays.find(p => p.kind !== 'extra' && p.savingsMonth === savingsMonth);
    if (existing) return existing;
    // Règles de l'année de cette paie, pas du jour où le fichier est relu : même résultat à toute date.
    const estimated = computeMonthlyPay(doc, Number(receivedOn.slice(0, 4)));
    const theoretical = Number.isFinite(estimated) ? round2(Math.max(0, estimated)) : 0;
    let id = `pay-${savingsMonth}`;
    for (let n = 2; pays.some(p => p.id === id); n++) id = `pay-${savingsMonth}-${n}`;
    const created: PayRecord = { id, receivedOn, savingsMonth, amount: theoretical, lines: [], done: {} };
    pays.push(created);
    return created;
  };

  const checklist: unknown = doc.payChecklist;
  if (isObj(checklist) && typeof checklist.month === 'string' && MONTH_KEY.test(checklist.month)) {
    const pay = payFor(checklist.month);
    if (pay.lines.length === 0) {
      pay.lines = sanitizeLines(checklist.lines);
      pay.done = sanitizeDone(checklist.done);
    }
    delete doc.payChecklist;
  }

  const adj = doc.config.payAdjustment;
  // Réglage vide (ni capacité ni somme en plus) : rien à reporter, pas de paie inventée.
  if (adj && (adj.capacity !== undefined || (adj.extra !== undefined && adj.extra !== 0))) {
    const pay = payFor(adj.period);
    if (pay.toSave === undefined && adj.capacity !== undefined) pay.toSave = round2(adj.capacity);
    if (pay.bonus === undefined && adj.extra !== undefined && adj.extra !== 0) {
      pay.bonus = round2(adj.extra);
      // Montant reçu « prime comprise » : la somme en plus s'ajoutait à la paie.
      pay.amount = round2(pay.amount + pay.bonus);
    }
  }
  delete doc.config.payAdjustment;

  const reviews = doc.config.payReviewsDone;
  if (fromVersion < 3 && Array.isArray(reviews)) {
    doc.config.payReviewsDone = [
      ...new Set(
        reviews.map(k => (typeof k === 'string' && MONTH_KEY.test(k) ? expectedSavingsMonth(paydayDay, k) : k)),
      ),
    ];
  }
};

/** Le fichier a été écrit par une version plus récente de l'app que celle-ci. */
export const isFromNewerApp = (raw: unknown): boolean =>
  isObj(raw) && typeof raw.schemaVersion === 'number' && raw.schemaVersion > APP_SCHEMA_VERSION;

/**
 * Remet n'importe quel contenu (ancien fichier, import, sauvegarde locale) à la forme
 * courante. Les champs INCONNUS sont conservés tels quels : une version de l'app ne doit
 * jamais effacer ce qu'une version plus récente a ajouté.
 */
export const migrate = (raw: unknown): AppDoc => {
  const r = isObj(raw) ? raw : {};
  const cfgRaw = isObj(r.config) ? r.config : {};
  const config = withDefaults(cfgRaw, DEFAULT_CONFIG);
  // Réglage de la paie en cours (Pilotage) : écarté s'il est illisible (voir lib/payAdjustment).
  if (config.payAdjustment !== undefined) {
    const adj = sanitizePayAdjustment(config.payAdjustment);
    if (adj) config.payAdjustment = adj;
    else delete config.payAdjustment;
  }
  // Compte où arrive la paie : un identifiant illisible est retiré (le seul compte courant sert).
  if (config.payAccountId !== undefined && (typeof config.payAccountId !== 'string' || !config.payAccountId))
    delete config.payAccountId;
  // Plafond épargne retraite de l'avis d'impôt : écarté s'il est illisible (redemandé).
  if (config.payRaiseSeen !== undefined && (typeof config.payRaiseSeen !== 'string' || !config.payRaiseSeen))
    delete config.payRaiseSeen;

  if (config.guidedTour !== undefined) {
    const tour = readGuidedTour(config.guidedTour);
    if (tour) config.guidedTour = tour;
    else delete config.guidedTour;
  }
  if (config.retirementCeiling !== undefined && !datedFigure(config.retirementCeiling, 'amount'))
    delete config.retirementCeiling;
  // Clôtures d'année : entrées illisibles écartées, champs inconnus conservés.
  if (config.yearClosings !== undefined) {
    const closings = sanitizeYearClosings(config.yearClosings);
    if (closings) config.yearClosings = closings;
    else delete config.yearClosings;
  }
  // Objectifs annuels (clôture de l'année) : années « AAAA » et montants positifs seulement,
  // sans changer de version.
  if (config.yearGoals !== undefined) {
    const goals = sanitizeYearGoals(config.yearGoals);
    if (goals) config.yearGoals = goals;
    else delete config.yearGoals;
  }
  // Soldes des avis d'imposition : année « AAAA », nature connue, montant positif, date valide.
  if (config.taxNoticeBalances !== undefined) {
    const balances = sanitizeTaxNoticeBalances(config.taxNoticeBalances);
    if (balances) config.taxNoticeBalances = balances;
    else delete config.taxNoticeBalances;
  }
  // Déclaration marquée faite : une année entière plausible, sinon retirée.
  if (config.taxReturnFiledYear !== undefined) {
    const y = config.taxReturnFiledYear;
    if (!(typeof y === 'number' && Number.isInteger(y) && y >= 2000 && y <= 2100)) delete config.taxReturnFiledYear;
  }
  // Retraits prévus (« J'ai besoin d'argent ») : entrées illisibles écartées, sans changer de version.
  if (config.plannedWithdrawals !== undefined) {
    const planned = sanitizePlannedWithdrawals(config.plannedWithdrawals);
    if (planned) config.plannedWithdrawals = planned;
    else delete config.plannedWithdrawals;
  }
  // Catégories des envies : noms nettoyés et sans doublon, sans changer de version ; retirées si rien n'est lisible.
  if (
    config.lowPointFloor !== undefined &&
    !(typeof config.lowPointFloor === 'number' && Number.isFinite(config.lowPointFloor) && config.lowPointFloor >= 0)
  )
    delete config.lowPointFloor;
  if (config.wishCategories !== undefined) {
    const cats = sanitizeWishCategories(config.wishCategories);
    if (cats) config.wishCategories = cats;
    else delete config.wishCategories;
  }
  // Ancien format : l'avantage Navigo vivait dans config (navigoBase / navigoRate, gardés tels quels).
  // Fichier abîmé ou incomplet : chaque avantage est complété champ par champ.
  const workBenefits = isObj(r.workBenefits)
    ? withDefaults(r.workBenefits, DEFAULT_WORK_BENEFITS)
    : {
        ...DEFAULT_WORK_BENEFITS,
        navigo: {
          active: true,
          basePrice: Number(cfgRaw.navigoBase) || 90.8,
          refundRate: Number(cfgRaw.navigoRate) || 67.24,
        },
      };
  // `lastWrite` : signature de la dernière écriture (date, appareil, voir lib/writeStamp),
  // reposée à chaque enregistrement ; comme `lastView`, ce n'est pas une donnée.
  const savedAtRaw =
    isObj(r.lastWrite) && typeof r.lastWrite.savedAt === 'string' ? parisDayOf(r.lastWrite.savedAt) : undefined;
  const savedDay = isISODay(savedAtRaw) ? savedAtRaw : undefined;
  const { lastView: _lastView, lastWrite: _lastWrite, ...rest } = r;
  const doc = {
    ...rest,
    schemaVersion: APP_SCHEMA_VERSION,
    accounts: markPerTransfers(
      normalizeAccounts(
        arr<unknown>(r.accounts)
          .filter(isObj)
          .map((a, i) => sanitizeAccount(a, i, savedDay)) as unknown as GlobalAppData['accounts'],
      ),
    ),
    expenses: sanitizeExpenses(r.expenses),
    history: dedupeMonthlySnapshots(sanitizeSnapshots<PortfolioSnapshot>(r.history, ['totalAmount', 'ownedAmount'])),
    expensesHistory: dedupeMonthlySnapshots(sanitizeSnapshots<ExpenseSnapshot>(r.expensesHistory, ['total'])),
    payslips: sanitizePayslips(r.payslips).map(withPayslipPeriod),
    pays: sanitizePays(r.pays),
    recurringMovements: sanitizeRecurring(r.recurringMovements),
    subscriptions: sanitizeSubscriptions(r.subscriptions),
    donations: sanitizeDonations(r.donations),
    payChecklist: isObj(r.payChecklist) ? (r.payChecklist as unknown as GlobalAppData['payChecklist']) : undefined,
    parentalRestitution: isObj(r.parentalRestitution)
      ? (r.parentalRestitution as unknown as GlobalAppData['parentalRestitution'])
      : undefined,
    activePayslipId: typeof r.activePayslipId === 'string' && r.activePayslipId ? r.activePayslipId : undefined,
    fiscalConfig: sanitizeFiscalConfig(r.fiscalConfig),
    workBenefits,
    config,
  } as AppDoc & Record<string, unknown>;
  migratePays(doc, typeof r.schemaVersion === 'number' ? r.schemaVersion : 0);
  if (doc.payChecklist === undefined) delete doc.payChecklist;
  // Comptes supprimés : mêmes contrôles qu'un compte ; absents du fichier, ils restent absents.
  const closed = normalizeAccounts(
    arr<unknown>(r.closedAccounts)
      .filter(isObj)
      .map((a, i) => sanitizeAccount(a, i, savedDay)) as unknown as GlobalAppData['accounts'],
  );
  if (closed.length > 0) doc.closedAccounts = closed;
  else delete doc.closedAccounts;
  // Envies : liste facultative, entrées illisibles écartées ; absente du fichier, elle reste absente.
  const wishes = sanitizeWishes(r.wishes);
  if (wishes) doc.wishes = wishes;
  else delete doc.wishes;
  const advances = sanitizeAdvances(r.advances);
  if (advances) doc.advances = advances;
  else delete doc.advances;
  const loan = sanitizeLoan(r.loan);
  if (loan) doc.loan = loan;
  else delete doc.loan;
  const bankFees = sanitizeBankFees(r.bankFees);
  if (bankFees) doc.bankFees = bankFees;
  else delete doc.bankFees;
  return doc;
};

/**
 * Forme comparable : migrée, sans préférence d'affichage ni secret propre à l'appareil.
 * Sert à savoir s'il y a vraiment quelque chose à écrire, et si une sauvegarde locale
 * diffère de Drive.
 */
export const canonicalize = (data: unknown): string => {
  if (!data) return '';
  const m = migrate(data) as GlobalAppData & Record<string, unknown>;
  const { geminiApiKey: _g, ...config } = m.config as GlobalAppData['config'] & { geminiApiKey?: string };
  // Les mouvements font presque tout le document et ne changent presque jamais : écrits une seule fois chacun.
  const light = (list: GlobalAppData['accounts']) => list.map(a => ({ ...a, movements: writeOnce(a.movements) }));
  return stableStringify({
    ...m,
    config,
    accounts: light(m.accounts),
    ...(m.closedAccounts ? { closedAccounts: light(m.closedAccounts) } : {}),
  });
};

/** Retire ce qui ne doit jamais quitter l'appareil (fichier Drive, export, sauvegarde). */
export const withoutDeviceOnlyFields = <T extends GlobalAppData>(data: T): T => {
  const { geminiApiKey: _g, ...config } = data.config as GlobalAppData['config'] & { geminiApiKey?: string };
  return { ...data, config: config as GlobalAppData['config'] };
};

/** Taille maximale d'un fichier de sauvegarde à importer : bien plus que n'importe quelle vraie sauvegarde. */
export const IMPORT_MAX_BYTES = 10 * 1024 * 1024;
export const IMPORT_TOO_LARGE_MESSAGE = 'Fichier trop volumineux pour une sauvegarde Pécule (10 Mo au plus).';

/**
 * Contrôle d'un fichier importé avant de remplacer quoi que ce soit. Renvoie la liste des
 * problèmes (vide = importable).
 */
export const validateImport = (raw: unknown): string[] => {
  const errors: string[] = [];
  if (!isObj(raw)) return ['Le fichier ne contient pas de données Pécule.'];
  if (!Array.isArray(raw.accounts)) errors.push('Liste des comptes absente.');
  else
    raw.accounts.forEach((a, i) => {
      if (!isObj(a) || typeof a.id !== 'string' || typeof a.name !== 'string')
        errors.push(`Compte n° ${i + 1} : identifiant ou nom manquant.`);
      else
        for (const k of ['totalAmount', 'ownedAmount', 'parentalCapital'] as const) {
          // Même lecture que migrate() : un montant écrit en texte (« 812.5 ») est accepté, comme au chargement.
          if (a[k] !== undefined && finite(a[k]) === undefined) errors.push(`${a.name} : montant « ${k} » invalide.`);
        }
    });
  if (isFromNewerApp(raw))
    errors.push("Fichier créé par une version plus récente de Pécule : mettez l'app à jour avant de l'importer.");
  return errors;
};
