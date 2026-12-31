// Création, modification et suppression d'un compte depuis sa fiche.
import { AccountType, type AccountMovement, type SavingsAccount } from '../../types';
import { balanceChangeMovements, livePayIdsOf, prepareAccountsUndo } from '../accountOps';
import { applyRateChange, cashFromDeposits, tracksDeposits } from '../finance';
import { closedRecord, withClosedAccounts } from '../closedAccounts';
import { formatEUR, longDay } from '../format';
import { ZERO, fromCents, minus, plus, toCents } from '../cents';
import { CommandResult, CommandState, fail } from './types';

/** Champs modifiables dans la fiche d'un compte (`touched` permet de ne pas écraser ce qui a bougé ailleurs). */
export type AccountTouchedField =
  | 'name'
  | 'type'
  | 'institution'
  | 'owned'
  | 'total'
  | 'parental'
  | 'interestRate'
  | 'openingDate'
  | 'contractEndDate'
  | 'ceiling'
  | 'tags'
  | 'euroFundPct'
  | 'managementFee'
  | 'totalDeposits'
  | 'heldAbroad'
  | 'blocked';

export interface SaveAccountInput {
  account: SavingsAccount;
  today: string;
  /** Instant de la saisie (temps universel), gardé avec un solde constaté (balanceNotedAt). */
  notedAt?: string;
  /** Champs réellement modifiés dans la fiche : les autres sont repris du compte du moment. */
  touched?: ReadonlySet<AccountTouchedField>;
  /** Date d'effet d'un changement de taux servi (aujourd'hui par défaut). */
  rateEffectiveDate?: string;
  /** Versements cumulés changés : simple correction du chiffre (par défaut), ou argent vraiment versé ou retiré aujourd'hui. */
  depositsChange?: DepositsChange;
}

/** Ce que veut dire un changement des versements cumulés dans la fiche (ARB-06). */
export type DepositsChange = 'correction' | 'cash';

/** Ce que la fiche change aux versements cumulés déjà connus d'un placement ; 0 : rien, ou première saisie. */
export const depositsGap = (
  before: Pick<SavingsAccount, 'type' | 'totalDeposits'>,
  after: number | undefined,
): number => {
  if (!tracksDeposits(before.type) || before.totalDeposits === undefined || after === undefined) return 0;
  return fromCents(minus(toCents(after), toCents(before.totalDeposits)));
};

/**
 * Ce qu'un vrai versement ou retrait dit dans la fiche enregistre : l'argent (`cash`), et le reste de
 * l'écart de solde, qui devient un gain ou une perte (`valuation`). `null` : versements cumulés inchangés.
 */
export const depositsCashPlan = (
  before: Pick<SavingsAccount, 'type' | 'totalAmount' | 'ownedAmount' | 'totalDeposits'>,
  next: Pick<SavingsAccount, 'ownedAmount' | 'totalDeposits'>,
): { gap: number; cash: number; valuation: number } | null => {
  const gap = depositsGap(before, next.totalDeposits);
  if (gap === 0 || next.totalDeposits === undefined) return null;
  const cash = cashFromDeposits(before, next.totalDeposits);
  const valuation = minus(toCents(next.ownedAmount), toCents(before.ownedAmount), toCents(cash));
  return { gap, cash, valuation: fromCents(valuation) };
};

const hasServedRate = (t: AccountType) => !tracksDeposits(t) || t === AccountType.ASSURANCE_VIE;

/** Fusionne les seuls champs modifiés (`touched`) de la fiche sur le compte le plus récent (`existing`). */
const mergeTouchedOnExisting = (
  existing: SavingsAccount,
  acc: SavingsAccount,
  touched: ReadonlySet<AccountTouchedField>,
  rateEffectiveDate: string,
): SavingsAccount => {
  const typeChanged = touched.has('type') && acc.type !== existing.type;
  const type = touched.has('type') ? acc.type : existing.type;
  const parental = touched.has('parental') ? acc.parentalCapital : existing.parentalCapital;
  // Part des parents changée seule : le total de la banque ne bouge pas, seule la répartition change
  // (ce que la fiche affiche : 1 000 € dont 300 € aux parents, ramenés à 0 €, restent 1 000 €).
  const owned = touched.has('owned')
    ? acc.ownedAmount
    : touched.has('total') || touched.has('parental')
      ? fromCents(minus(toCents((touched.has('total') ? acc : existing).totalAmount), toCents(parental)))
      : existing.ownedAmount;

  let interestRate = existing.interestRate;
  let rateHistory = existing.rateHistory;
  if (touched.has('interestRate') || typeChanged) {
    interestRate = acc.interestRate;
    const prevServed =
      existing.interestRate !== undefined &&
      hasServedRate(existing.type) &&
      !(tracksDeposits(existing.type) && existing.interestRate === 0)
        ? existing.interestRate
        : undefined;
    if (hasServedRate(type) && prevServed !== undefined && interestRate !== undefined && prevServed !== interestRate) {
      rateHistory = applyRateChange(existing, interestRate, rateEffectiveDate).rateHistory;
    } else if (!hasServedRate(type)) {
      rateHistory = undefined;
    }
  }

  const pick = <K extends keyof SavingsAccount>(
    field: AccountTouchedField,
    key: K,
    dependOnType = false,
  ): SavingsAccount[K] => (touched.has(field) || (dependOnType && typeChanged) ? acc[key] : existing[key]);

  return {
    ...existing,
    name: pick('name', 'name'),
    type,
    institution: pick('institution', 'institution'),
    ownedAmount: owned,
    parentalCapital: parental,
    totalAmount: fromCents(plus(toCents(owned), toCents(parental))),
    interestRate,
    rateHistory: rateHistory && rateHistory.length > 0 ? rateHistory : undefined,
    openingDate: pick('openingDate', 'openingDate'),
    contractEndDate: pick('contractEndDate', 'contractEndDate', true),
    ceiling: pick('ceiling', 'ceiling', true),
    isTaxable: typeChanged ? acc.isTaxable : existing.isTaxable,
    tags: pick('tags', 'tags'),
    euroFundPct: pick('euroFundPct', 'euroFundPct', true),
    managementFee: pick('managementFee', 'managementFee', true),
    totalDeposits: !tracksDeposits(type) ? undefined : pick('totalDeposits', 'totalDeposits', true),
    heldAbroad: pick('heldAbroad', 'heldAbroad', true),
    blocked: pick('blocked', 'blocked', true),
  };
};

/** La plus récente de deux dates 'YYYY-MM-DD' (la première peut manquer). */
export const laterDay = (a: string | undefined, b: string): string => (a && a > b ? a : b);

/**
 * Solde constaté le `date`, noté à l'instant `notedAt` (absent : inconnu, et l'ancien ne vaut plus).
 * Un relevé plus ancien que le dernier constat ne le fait pas reculer.
 */
export const withBalanceCheck = (acc: SavingsAccount, date: string, notedAt?: string): SavingsAccount => {
  if (laterDay(acc.balanceCheckedAt, date) !== date) return acc;
  const { balanceNotedAt: _previous, ...rest } = acc;
  return { ...rest, balanceCheckedAt: date, ...(notedAt ? { balanceNotedAt: notedAt } : {}) };
};

/**
 * Enregistre la fiche d'un compte :
 * - total recalculé : il vaut TOUJOURS part propre + part des parents (sinon le
 *   formulaire pourrait le rompre, et la première opération suivante ferait bondir le solde) ;
 * - nouveau compte : un mouvement « Solde initial » pour la part propre, et un autre pour celle des
 *   parents (sinon leur capital passerait pour présent depuis toujours, intérêts compris) ;
 * - compte existant : si `touched` est fourni, seuls les champs modifiés sont appliqués sur le
 *   compte du moment (un dépôt fait pendant l'ouverture de la fiche n'est jamais écrasé) ; des
 *   mouvements expliquent tout écart de solde (« Correction de solde » `adjustment`, hors épargne) ;
 * - versements cumulés changés : seul le chiffre est corrigé, sans mouvement, sauf si l'utilisateur
 *   dit que c'est de l'argent vraiment versé ou retiré (`depositsChange: 'cash'`, ARB-06) ;
 * - solde constaté (`balanceCheckedAt`) : daté du jour à la création et quand la fiche change
 *   un solde (le bouton « Confirmer le solde » de « Mes comptes » passe lui-même la date du jour) ;
 * - refus : saisie illisible, part des parents négative, ou total inférieur à la part des
 *   parents (votre part deviendrait négative).
 */
export const saveAccount = (state: CommandState, input: SaveAccountInput): CommandResult<{ isNew: boolean }> => {
  const { account: rawAcc, today, touched, rateEffectiveDate } = input;
  const existing = state.accounts.find(a => a.id === rawAcc.id);
  const acc =
    existing && touched ? mergeTouchedOnExisting(existing, rawAcc, touched, rateEffectiveDate || today) : rawAcc;
  if (!Number.isFinite(acc.ownedAmount) || !Number.isFinite(acc.parentalCapital))
    return fail('invalid', 'Montant illisible : vérifiez le solde et la part des parents.');
  const owned = toCents(acc.ownedAmount);
  const parental = toCents(acc.parentalCapital);
  if (parental < ZERO) return fail('invalid', 'La part des parents ne peut pas être négative.');
  if (owned < ZERO)
    return fail(
      'invalid',
      'Le solde ne peut pas être inférieur à la part des parents : votre part deviendrait négative.',
    );
  if (acc.totalDeposits !== undefined && !(Number.isFinite(acc.totalDeposits) && acc.totalDeposits >= 0))
    return fail('invalid', 'Versements cumulés invalides.');
  const normalized: SavingsAccount = {
    ...acc,
    ownedAmount: fromCents(owned),
    parentalCapital: fromCents(parental),
    totalAmount: fromCents(plus(owned, parental)),
  };

  if (!existing) {
    const created = withBalanceCheck(normalized, today, input.notedAt);
    const initial: AccountMovement[] = [
      {
        id: crypto.randomUUID(),
        date: today,
        amount: normalized.ownedAmount,
        label: 'Solde initial',
        type: 'IN',
        tag: 'initial',
      },
      {
        id: crypto.randomUUID(),
        date: today,
        amount: normalized.parentalCapital,
        label: "Part des parents à l'ajout du compte",
        type: 'IN',
        kind: 'parental',
        tag: 'initial',
      },
    ];
    const movements = initial.filter(m => m.amount > 0);
    const withInitial: SavingsAccount = movements.length > 0 ? { ...created, movements } : created;
    const accounts = [...state.accounts, withInitial];
    const undoAccounts = prepareAccountsUndo(state.accounts, accounts);
    return {
      ok: true,
      isNew: true,
      next: { accounts },
      message: `« ${normalized.name} » ajouté`,
      undo: current => {
        const r = undoAccounts(current.accounts, livePayIdsOf(current));
        return r.ok ? { accounts: r.accounts } : r;
      },
    };
  }
  const plan = input.depositsChange === 'cash' ? depositsCashPlan(existing, normalized) : null;
  const cash = plan?.cash ?? 0;
  const added = balanceChangeMovements(
    existing,
    normalized,
    today,
    plan
      ? { ownLabel: 'Correction de solde', splitValuation: true, cashFlow: cash, depositsDelta: plan.gap }
      : { ownLabel: 'Correction de solde', ownKind: 'adjustment' },
  );
  const saved = added.length > 0 ? withBalanceCheck(normalized, today, input.notedAt) : normalized;
  const accounts = state.accounts.map(a =>
    a.id === existing.id ? { ...saved, movements: [...a.movements, ...added] } : a,
  );
  const undoAccounts = prepareAccountsUndo(state.accounts, accounts);
  return {
    ok: true,
    isNew: false,
    next: { accounts },
    message: `« ${normalized.name} » enregistré${cash > 0 ? `, versement de ${formatEUR(cash, 2)} compté dans votre épargne` : cash < 0 ? `, retrait de ${formatEUR(-cash, 2)} déduit de votre épargne` : ''}`,
    undo: current => {
      const r = undoAccounts(current.accounts, livePayIdsOf(current));
      return r.ok ? { accounts: r.accounts } : r;
    },
  };
};

/**
 * Supprime un compte ; l'annulation le remet à sa place d'origine (ou refuse si un virement lié a changé
 * depuis). Ce que les bilans du passé doivent en savoir est gardé à part (closedRecord) : refusé tant
 * qu'un mouvement est à venir, l'argent serait encore sur ce compte aujourd'hui.
 */
export const deleteAccount = (state: CommandState, input: { accountId: string; today: string }): CommandResult => {
  const removed = state.accounts.find(a => a.id === input.accountId);
  if (!removed) return fail('not-found', 'Compte introuvable.');
  const accounts = state.accounts.filter(a => a.id !== removed.id);
  const record = closedRecord(removed, withClosedAccounts({ ...state, accounts }), input.today);
  const coming =
    record &&
    removed.movements
      .filter(m => m.date > input.today)
      .map(m => m.date)
      .sort()[0];
  if (coming)
    return fail(
      'forbidden',
      `« ${removed.name} » a un mouvement daté du ${longDay(coming)} : attendez ce jour, ou supprimez ce mouvement, avant de supprimer le compte.`,
    );
  const undoAccounts = prepareAccountsUndo(state.accounts, accounts);
  return {
    ok: true,
    next: { accounts, ...(record ? { closedAccounts: [...(state.closedAccounts ?? []), record] } : {}) },
    message: `« ${removed.name} » supprimé`,
    undo: current => {
      const r = undoAccounts(current.accounts, livePayIdsOf(current));
      if (!r.ok || !record) return r.ok ? { accounts: r.accounts } : r;
      const closedAccounts = (current.closedAccounts ?? []).filter(a => a.id !== removed.id);
      return { accounts: r.accounts, closedAccounts: closedAccounts.length > 0 ? closedAccounts : undefined };
    },
  };
};
