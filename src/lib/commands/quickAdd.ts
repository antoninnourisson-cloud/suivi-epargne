// Ajout rapide d'un versement ou d'un retrait sur la part propre (bouton +, virements de
// paie, mouvements récurrents).
import type { AccountMovement } from '../../types';
import { applyMovement, canWithdrawOwn, livePayIdsOf, prepareAccountsUndo } from '../accountOps';
import { fromCents, toCents } from '../cents';
import { formatEUR, formatSignedEUR } from '../format';
import { isISODay } from '../dates';
import { CommandResult, CommandState, fail } from './types';
import { isInterestLabel } from '../labels';

export interface QuickAddInput {
  accountId: string;
  amount: number;
  type: 'IN' | 'OUT';
  label: string;
  date: string;
  /** Id du mouvement créé (par défaut un UUID). */
  id?: string;
}

/**
 * Dépôt dont le libellé parle d'intérêts (puce « Intérêts », « Intérêts 2026 »…) : rangé en
 * `adjustment`, comme dans Actualiser et la lecture d'un relevé. Sans cela, il comptait comme
 * de l'épargne (« Placé », taux d'épargne, bons mois).
 */
export const isQuickAddInterest = (input: Pick<QuickAddInput, 'type' | 'label'>) =>
  input.type === 'IN' && isInterestLabel(input.label);

/**
 * Enregistre le mouvement (arrondi au centime) et met à jour les versements cumulés d'un
 * placement (pas pour des intérêts : ce ne sont pas des versements). Refuse un retrait
 * supérieur à la part propre : le capital des parents ne sort jamais par ici.
 */
export const quickAdd = (state: CommandState, input: QuickAddInput): CommandResult<{ movementId: string }> => {
  if (!isISODay(input.date)) return fail('invalid', 'Date invalide.');
  const account = state.accounts.find(a => a.id === input.accountId);
  if (!account) return fail('not-found', 'Compte introuvable.');
  const amount = fromCents(toCents(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) return fail('invalid', 'Montant invalide.');
  if (input.type === 'OUT' && !canWithdrawOwn(account, amount)) {
    return fail(
      'forbidden',
      `Retrait impossible : votre part sur ${account.name} n'est que de ${formatEUR(account.ownedAmount)}.`,
    );
  }
  const interest = isQuickAddInterest(input);
  const movement: AccountMovement = {
    id: input.id ?? crypto.randomUUID(),
    date: input.date,
    amount,
    label: input.label,
    type: input.type,
    ...(interest ? { kind: 'adjustment' as const, tag: 'interest' as const } : {}),
  };
  const accounts = state.accounts.map(a =>
    a.id === account.id ? applyMovement(a, movement, 1, { trackDeposits: true }) : a,
  );
  const undoAccounts = prepareAccountsUndo(state.accounts, accounts);
  return {
    ok: true,
    movementId: movement.id,
    next: { accounts },
    // Le montant figure dans le message : une faute de frappe se voit (et s'annule) tout de suite.
    message: `${input.label} : ${formatSignedEUR(input.type === 'IN' ? amount : -amount)} sur ${account.name}${interest ? ', comptés comme intérêts (hors épargne)' : ''}`,
    undo: current => {
      const r = undoAccounts(current.accounts, livePayIdsOf(current));
      return r.ok ? { accounts: r.accounts } : r;
    },
  };
};
