// Création, modification et suppression d'un compte depuis sa fiche.
import type { AccountMovement, SavingsAccount } from '../../types';
import { balanceChangeMovements, livePayIdsOf, prepareAccountsUndo, round2 } from '../accountOps';
import { tracksDeposits } from '../finance';
import { EPS } from '../money';
import { CommandResult, CommandState, fail } from './types';

/** La plus récente de deux dates 'YYYY-MM-DD' (la première peut manquer). */
export const laterDay = (a: string | undefined, b: string): string => (a && a > b ? a : b);

/**
 * Enregistre la fiche d'un compte :
 * - total recalculé : il vaut TOUJOURS part propre + part des parents (sinon le
 *   formulaire pourrait le rompre, et la première opération suivante ferait bondir le solde) ;
 * - nouveau compte : un mouvement « Solde initial » pour la part propre, et un autre pour celle des
 *   parents (sinon leur capital passerait pour présent depuis toujours, intérêts compris) ;
 * - compte existant : des mouvements qui expliquent l'écart (« Correction de solde » de
 *   nature `adjustment`, hors épargne ; part des parents à part), sinon l'historique ne
 *   totalise plus le solde. Le compte reste à sa place dans la liste ;
 * - solde constaté (`balanceCheckedAt`) : daté du jour à la création et quand la fiche change
 *   un solde (le bouton « Confirmer le solde » de « Mes comptes » passe lui-même la date du jour) ;
 * - refus : saisie illisible, part des parents négative, ou total inférieur à la part des
 *   parents (votre part deviendrait négative).
 */
export const saveAccount = (state: CommandState, input: { account: SavingsAccount; today: string }): CommandResult<{ isNew: boolean }> => {
  const { account: acc, today } = input;
  if (!Number.isFinite(acc.ownedAmount) || !Number.isFinite(acc.parentalCapital)) return fail('invalid', 'Montant illisible : vérifiez le solde et la part des parents.');
  const owned = round2(acc.ownedAmount);
  const parental = round2(acc.parentalCapital);
  if (parental < 0) return fail('invalid', 'La part des parents ne peut pas être négative.');
  if (owned < 0) return fail('invalid', 'Le solde ne peut pas être inférieur à la part des parents : votre part deviendrait négative.');
  if (acc.totalDeposits !== undefined && !(Number.isFinite(acc.totalDeposits) && acc.totalDeposits >= 0)) return fail('invalid', 'Versements cumulés invalides.');
  const normalized: SavingsAccount = { ...acc, ownedAmount: owned, parentalCapital: parental, totalAmount: round2(owned + parental) };

  const existing = state.accounts.find(a => a.id === normalized.id);
  if (!existing) {
    const created: SavingsAccount = { ...normalized, balanceCheckedAt: laterDay(normalized.balanceCheckedAt, today) };
    const initial: AccountMovement[] = [
      { id: crypto.randomUUID(), date: today, amount: owned, label: 'Solde initial', type: 'IN', tag: 'initial' },
      { id: crypto.randomUUID(), date: today, amount: parental, label: 'Part des parents à l\'ajout du compte', type: 'IN', kind: 'parental', tag: 'initial' },
    ];
    const movements = initial.filter(m => m.amount > 0);
    const withInitial: SavingsAccount = movements.length > 0 ? { ...created, movements } : created;
    const accounts = [...state.accounts, withInitial];
    const undoAccounts = prepareAccountsUndo(state.accounts, accounts);
    return {
      ok: true, isNew: true,
      next: { accounts },
      message: `« ${normalized.name} » ajouté`,
      undo: current => {
        const r = undoAccounts(current.accounts, livePayIdsOf(current));
        return r.ok ? { accounts: r.accounts } : r;
      },
    };
  }
  const depositsMoved = tracksDeposits(existing.type) && existing.totalDeposits !== undefined && normalized.totalDeposits !== undefined
    && Math.abs(normalized.totalDeposits - existing.totalDeposits) > EPS;
  const added = balanceChangeMovements(existing, normalized, today, depositsMoved
    ? { ownLabel: 'Correction de solde', splitValuation: true, cashFlow: round2(normalized.totalDeposits! - existing.totalDeposits!) }
    : { ownLabel: 'Correction de solde', ownKind: 'adjustment' });
  const saved = added.length > 0 ? { ...normalized, balanceCheckedAt: laterDay(normalized.balanceCheckedAt, today) } : normalized;
  const accounts = state.accounts.map(a => (a.id === existing.id ? { ...saved, movements: [...a.movements, ...added] } : a));
  const undoAccounts = prepareAccountsUndo(state.accounts, accounts);
  return {
    ok: true, isNew: false,
    next: { accounts },
    message: `« ${normalized.name} » enregistré`,
    undo: current => {
      const r = undoAccounts(current.accounts, livePayIdsOf(current));
      return r.ok ? { accounts: r.accounts } : r;
    },
  };
};

/** Supprime un compte ; l'annulation le remet à sa place d'origine (ou refuse si un virement lié a changé depuis). */
export const deleteAccount = (state: CommandState, input: { accountId: string }): CommandResult => {
  const index = state.accounts.findIndex(a => a.id === input.accountId);
  if (index < 0) return fail('not-found', 'Compte introuvable.');
  const removed = state.accounts[index];
  const accounts = state.accounts.filter(a => a.id !== removed.id);
  const undoAccounts = prepareAccountsUndo(state.accounts, accounts);
  return {
    ok: true,
    next: { accounts },
    message: `« ${removed.name} » supprimé`,
    undo: current => {
      const r = undoAccounts(current.accounts, livePayIdsOf(current));
      return r.ok ? { accounts: r.accounts } : r;
    },
  };
};
