// ================================================
// FILE: src/lib/commands/testHelpers.ts
// Aide pour les tests seulement : jamais importée par l'app.
// ================================================
import type { SavingsAccount } from '../../types';
import { editMovement } from './editMovement';
import { isUndoError, type CommandState, type UndoResult } from './types';

/** Applique un patch (ou laisse l'état intact si une annulation est refusée) dans les tests. */
export const applyPatch = (state: CommandState, patch: UndoResult): CommandState =>
  isUndoError(patch) ? state : { ...state, ...patch };

/** Libellé seul, sur la liste des comptes ; la même liste quand rien ne change ou que c'est refusé. */
export const renameMovement = (
  accounts: SavingsAccount[],
  accountId: string,
  movementId: string,
  label: string,
): SavingsAccount[] => {
  const m = accounts.find(a => a.id === accountId)?.movements.find(x => x.id === movementId);
  const r = m && editMovement({ accounts }, { accountId, movementId, label, amount: m.amount, date: m.date });
  return r?.ok ? (r.next.accounts ?? accounts) : accounts;
};
