// Brouillons de l'écran « Actualiser les soldes » (types et calculs partagés entre l'écran
// et ses lignes ; fonctions pures, testées dans draft.test.ts).
//
// `deposits` : versements cumulés des placements (PEA, AV…), '' = inconnus.
// `cashFlow` : argent réellement versé/retiré via l'ajustement rapide, pour distinguer
// un versement d'une simple variation de valeur à l'enregistrement.
// `interest` / `cash` : ventilation de l'écart corrigée à la main (absente = proposition
// automatique) : intérêts crédités d'un livret, ou argent versé/retiré d'un placement.
// `touched` : champs saisis par l'utilisateur. Les champs NON modifiés suivent les comptes
// en direct (un ajout rapide fait pendant que l'écran est ouvert n'est pas écrasé par un
// ancien solde au moment d'enregistrer).
import { clockMs } from '../../lib/clock';
import type { FiscalConfig, SavingsAccount } from '../../types';
import type { BalanceUpdate } from '../../lib/commands';
import { cashFromDeposits, depositsAfterWithdrawal, suggestCreditedInterest, tracksDeposits } from '../../lib/finance';
import { coversInterest } from '../../lib/finance/interest';
import { interestAnswered, type YearClosings } from '../../lib/closingChecks';
import { parseFrenchNumber, unreadableAmountMessage } from '../../lib/numbers';
import { formatEUR, slashDay, toInputAmount } from '../../lib/format';
import { round2 } from '../../lib/money';
import { olderThanBalance } from '../../lib/statementDates';
import { isISODay } from '../../lib/dates';
import { storageKey } from '../../lib/storageKeys';
import { ignore } from '../../lib/ignore';

export type DraftField = 'owned' | 'parental' | 'date' | 'deposits' | 'cashFlow' | 'bankTotal' | 'interest' | 'cash';
export type Draft = {
  owned: string;
  parental: string;
  date: string;
  deposits: string;
  cashFlow: number;
  bankTotal?: string;
  interest?: string;
  cash?: string;
  touched?: DraftField[];
};

// `isCash` (placements suivis) : l'ajustement est un versement/retrait d'argent, pas un
// gain ou une perte de valeur — il met alors à jour les versements cumulés.
export type Adjust = { sign: 1 | -1; amount: string; target: 'owned' | 'parental'; isCash: boolean };
export const DEFAULT_ADJUST: Adjust = { sign: 1, amount: '', target: 'owned', isCash: true };

/** Versements cumulés saisis : `undefined` = inconnus (champ vide), `null` = illisibles. */
export const parseDeposits = (val: string): number | undefined | null =>
  val.trim() === '' ? undefined : parseFrenchNumber(val);

/**
 * « + 250 € » ou « − 250 € » appliqué au brouillon : ce qui change, ou pourquoi c'est refusé. L'écart
 * s'ajoute à la saisie en cours (il est donc cumulable) et s'enregistre avec le reste. Un versement ou un
 * retrait sur un placement suivi met aussi à jour ses versements cumulés.
 */
export const adjustDraft = (
  draft: Draft,
  a: Adjust,
  tracked: boolean,
): { ok: true; changes: Partial<Draft> } | { ok: false; error: string } => {
  const amount = parseFrenchNumber(a.amount);
  if (amount === null || amount <= 0)
    return {
      ok: false,
      error:
        a.amount.trim() === '' || amount !== null
          ? 'Saisissez un montant supérieur à 0.'
          : unreadableAmountMessage(a.amount, '250'),
    };
  const current = parseFrenchNumber(draft[a.target]);
  if (current === null) return { ok: false, error: "Corrigez d'abord le montant saisi plus haut." };
  const move = round2(a.sign * amount);
  const next = round2(current + move);
  if (next < 0)
    return {
      ok: false,
      error: `Impossible : ${a.target === 'owned' ? 'votre part' : 'la part des parents'} deviendrait négative (${formatEUR(next)}).`,
    };
  const changes: Partial<Draft> = { [a.target]: toInputAmount(next) };
  const deposits = parseDeposits(draft.deposits);
  if (!tracked || typeof deposits !== 'number' || !a.isCash || a.target !== 'owned') return { ok: true, changes };
  const valueBefore = (parseFrenchNumber(draft.owned) ?? 0) + (parseFrenchNumber(draft.parental) ?? 0);
  return {
    ok: true,
    changes: {
      ...changes,
      cashFlow: round2(draft.cashFlow + move),
      cash: undefined,
      deposits: toInputAmount(a.sign > 0 ? deposits + amount : depositsAfterWithdrawal(deposits, valueBefore, amount)),
    },
  };
};

/** Façon de saisir le nouveau solde d'un compte. */
export type EntryMode = 'balance' | 'bank' | 'adjust';

/** Ce que la saisie d'une ligne donnera à l'enregistrement. */
export interface DraftBreakdown {
  owned: number | null;
  parental: number | null;
  deposits: number | undefined | null;
  /** Écart de votre part (0 si la saisie est illisible). */
  ownDiff: number;
  parentalDiff: number;
  totalDiff: number;
  /** Placement qui suit ses versements : l'écart se partage entre argent versé et valorisation. */
  tracked: boolean;
  /** Livrets et comptes : intérêts crédités proposés (année précédente), s'il y en a. */
  suggestion: ReturnType<typeof suggestCreditedInterest>;
  interest: number;
  interestLabel: string;
  /** Placements : argent versé (+) ou retiré (−). */
  cash: number;
  /** Reste de l'écart : versement/retrait (livret) ou valorisation (placement). */
  rest: number;
  errors: Partial<Record<'owned' | 'parental' | 'deposits' | 'interest' | 'cash' | 'bankTotal' | 'date', string>>;
  changed: boolean;
}

/**
 * Date de relevé refusée. Un solde plus ancien que ce que le compte sait déjà n'est pas comparable à
 * celui du jour : le versement noté depuis deviendrait un faux retrait (même règle qu'un relevé
 * importé, `olderThanBalance`). La clôture, elle, sait lire un solde au 31 décembre.
 */
const statementDateError = (account: SavingsAccount, date: string, today: string | undefined): string | undefined => {
  if (!isISODay(date)) return 'Indiquez la date du relevé.';
  if (today === undefined || date === today) return undefined;
  if (date > today)
    return `Le ${slashDay(date)} n'est pas encore passé : indiquez la date à laquelle vous avez lu ce solde.`;
  const older = olderThanBalance(account, date);
  if (!older) return undefined;
  const known =
    older.reason === 'checked'
      ? `Ce solde a déjà été vérifié le ${slashDay(older.since)}`
      : `Un mouvement est déjà noté le ${slashDay(older.since)}`;
  return `${known}, après cette date : l'enregistrer effacerait ce qui a bougé depuis. Indiquez le solde d'aujourd'hui, avec la date du jour${date.endsWith('-12-31') ? ", ou passez par « Clôture de l'année » (Historique) pour un solde du 31 décembre" : ''}.`;
};

/**
 * Ventilation proposée par défaut :
 * - livret ou compte (versements non suivis) : en janvier-mars, les intérêts de l'année
 *   écoulée (suggestCreditedInterest, après impôt) sont mis à part, hors épargne, si la hausse peut les
 *   contenir (sinon c'est un versement : l'attendu reste affiché, à corriger) ; le reste est un versement ;
 * - placement suivi : argent versé = ajustement « + x € » s'il a servi, sinon l'écart des
 *   versements cumulés saisis ; le reste est une variation de valeur.
 * `today` : un relevé daté du 31 décembre, saisi plus tard, comprend les intérêts. `yearClosings` :
 * intérêts tenus pour réglés dans la clôture, à ne pas reproposer.
 */
export const breakdownDraft = (
  account: SavingsAccount,
  d: Draft,
  fiscalConfig: FiscalConfig,
  { today, yearClosings }: { today?: string; yearClosings?: YearClosings } = {},
): DraftBreakdown => {
  const errors: DraftBreakdown['errors'] = {};
  const owned = parseFrenchNumber(d.owned);
  const parental = parseFrenchNumber(d.parental);
  if (owned === null) errors.owned = unreadableAmountMessage(d.owned);
  else if (owned < 0) errors.owned = 'Votre part ne peut pas être négative.';
  if (parental === null) errors.parental = unreadableAmountMessage(d.parental);
  else if (parental < 0) errors.parental = 'La part des parents ne peut pas être négative.';
  if (d.bankTotal !== undefined) {
    const bank = parseFrenchNumber(d.bankTotal);
    if (bank === null) {
      errors.bankTotal =
        d.bankTotal.trim() === ''
          ? 'Indiquez le total affiché par votre banque.'
          : unreadableAmountMessage(d.bankTotal, '12 500');
    } else if (parental !== null && bank < parental) {
      errors.bankTotal = `Ce total est inférieur à la part de vos parents (${formatEUR(parental)}) : vérifiez la saisie.`;
    }
  }
  const tracked = tracksDeposits(account.type);
  const deposits = parseDeposits(d.deposits);
  if (tracked && deposits === null) errors.deposits = unreadableAmountMessage(d.deposits);
  else if (tracked && typeof deposits === 'number' && deposits < 0)
    errors.deposits = 'Les versements ne peuvent pas être négatifs.';
  const ownDiff = owned === null ? 0 : round2(owned - account.ownedAmount);
  const parentalDiff = parental === null ? 0 : round2(parental - account.parentalCapital);

  let suggestion: DraftBreakdown['suggestion'] = null;
  let interest = 0;
  let cash = 0;
  if (!tracked) {
    suggestion =
      ownDiff > 0
        ? suggestCreditedInterest(account, d.date, fiscalConfig, {
            today,
            answered: year => interestAnswered(yearClosings, year, account.id),
          })
        : null;
    const auto = suggestion && coversInterest(ownDiff, suggestion.amount) ? Math.min(suggestion.amount, ownDiff) : 0;
    if (d.interest === undefined) interest = auto;
    else {
      const typed = d.interest.trim() === '' ? 0 : parseFrenchNumber(d.interest);
      if (typed === null) errors.interest = unreadableAmountMessage(d.interest, '120');
      else if (typed < 0) errors.interest = 'Les intérêts ne peuvent pas être négatifs.';
      else if (typed > Math.max(0, ownDiff) + 0.004) errors.interest = 'Plus que la hausse de votre part.';
      else interest = round2(typed);
    }
  } else {
    let auto = d.cashFlow;
    const before = account.totalDeposits;
    if (auto === 0 && typeof deposits === 'number' && before !== undefined && Math.abs(deposits - before) > 0.004) {
      auto = cashFromDeposits(account, deposits);
    }
    if (d.cash === undefined) cash = round2(auto);
    else {
      const typed = d.cash.trim() === '' ? 0 : parseFrenchNumber(d.cash);
      if (typed === null) errors.cash = unreadableAmountMessage(d.cash, '200');
      else if (typed < 0 && -typed > account.ownedAmount + 0.004) errors.cash = 'Retrait supérieur à votre part.';
      else cash = round2(typed);
    }
  }
  const dateError = statementDateError(account, d.date, today);
  if (dateError) errors.date = dateError;
  const changed =
    owned === null ||
    parental === null ||
    errors.bankTotal !== undefined ||
    (tracked && deposits === null) ||
    Math.abs(ownDiff) > 0.004 ||
    Math.abs(parentalDiff) > 0.004 ||
    (tracked && deposits !== account.totalDeposits);
  return {
    owned,
    parental,
    deposits,
    ownDiff,
    parentalDiff,
    totalDiff: round2(ownDiff + parentalDiff),
    tracked,
    suggestion,
    interest,
    interestLabel: suggestion ? `Intérêts ${suggestion.year}` : 'Intérêts',
    cash,
    rest: round2(ownDiff - interest - cash),
    errors,
    changed,
  };
};

/** Demande d'enregistrement (commande updateBalances) tirée d'une ligne. */
export const draftToUpdate = (account: SavingsAccount, d: Draft, b: DraftBreakdown): BalanceUpdate => ({
  accountId: account.id,
  date: d.date,
  owned: b.owned,
  parental: b.parental,
  ...(b.tracked
    ? { deposits: b.deposits, cashFlow: b.cash }
    : {
        interest: b.interest,
        interestLabel: b.interestLabel,
        ...(b.suggestion ? { interestDate: `${b.suggestion.year}-12-31` } : {}),
      }),
});

// ---------------------------------------------------------------------------
// Conservation de la saisie (changement d'écran, verrouillage de l'app)
// ---------------------------------------------------------------------------
// sessionStorage : propre à l'onglet, effacé à sa fermeture. Seuls les comptes réellement
// modifiés sont gardés ; effacé à l'enregistrement et à l'abandon. Accès protégés (navigation
// privée, stockage bloqué) : sans stockage, l'écran marche comme avant.

export const UPDATE_DRAFTS_KEY = storageKey('updateDrafts');
const DRAFTS_TTL_MS = 12 * 60 * 60 * 1000;

export const saveStoredDrafts = (drafts: Record<string, Draft>, now = clockMs()) => {
  try {
    const kept = Object.fromEntries(Object.entries(drafts).filter(([, d]) => (d.touched?.length ?? 0) > 0));
    if (Object.keys(kept).length === 0) sessionStorage.removeItem(UPDATE_DRAFTS_KEY);
    else sessionStorage.setItem(UPDATE_DRAFTS_KEY, JSON.stringify({ at: now, drafts: kept }));
  } catch (e) {
    ignore('stockage indisponible : la saisie reste en mémoire seulement')(e);
  }
};

export const loadStoredDrafts = (now = clockMs()): Record<string, Draft> => {
  try {
    const raw = sessionStorage.getItem(UPDATE_DRAFTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as { at?: unknown; drafts?: unknown };
    if (
      typeof parsed.at !== 'number' ||
      now - parsed.at > DRAFTS_TTL_MS ||
      !parsed.drafts ||
      typeof parsed.drafts !== 'object'
    ) {
      sessionStorage.removeItem(UPDATE_DRAFTS_KEY);
      return {};
    }
    const out: Record<string, Draft> = {};
    for (const [id, d] of Object.entries(parsed.drafts as Record<string, Partial<Draft>>)) {
      if (
        !d ||
        typeof d.owned !== 'string' ||
        typeof d.parental !== 'string' ||
        typeof d.date !== 'string' ||
        !Array.isArray(d.touched)
      )
        continue;
      out[id] = {
        owned: d.owned,
        parental: d.parental,
        date: d.date,
        deposits: typeof d.deposits === 'string' ? d.deposits : '',
        cashFlow: typeof d.cashFlow === 'number' && Number.isFinite(d.cashFlow) ? d.cashFlow : 0,
        ...(typeof d.bankTotal === 'string' ? { bankTotal: d.bankTotal } : {}),
        ...(typeof d.interest === 'string' ? { interest: d.interest } : {}),
        ...(typeof d.cash === 'string' ? { cash: d.cash } : {}),
        touched: d.touched.filter((f): f is DraftField => typeof f === 'string'),
      };
    }
    return out;
  } catch (e) {
    return ignore('brouillon illisible ou stockage bloqué : la saisie repart à zéro', {})(e);
  }
};

/** Soldes lus sur une capture : ils attendent dans Actualiser, comme une saisie restaurée. Un total sous la part des parents n'est pas repris. */
export const storeCapturedBalances = (
  accounts: SavingsAccount[],
  found: { accountId: string; total: number }[],
  today: string,
): string[] => {
  const drafts = loadStoredDrafts();
  const kept: string[] = [];
  for (const { accountId, total } of found) {
    const a = accounts.find(x => x.id === accountId);
    if (!a || total < a.parentalCapital) continue;
    drafts[accountId] = {
      ...(drafts[accountId] ?? { deposits: '', cashFlow: 0 }),
      parental: toInputAmount(a.parentalCapital),
      date: today,
      owned: toInputAmount(round2(total - a.parentalCapital)),
      bankTotal: toInputAmount(total),
      touched: [...new Set<DraftField>([...(drafts[accountId]?.touched ?? []), 'owned', 'bankTotal'])],
    };
    kept.push(a.name);
  }
  saveStoredDrafts(drafts);
  return kept;
};

/** À appeler à la déconnexion : la saisie en cours ne doit pas survivre à la session. */
export const clearStoredDrafts = () => {
  try {
    sessionStorage.removeItem(UPDATE_DRAFTS_KEY);
  } catch (e) {
    ignore("stockage bloqué : rien n'y a été gardé")(e);
  }
};
