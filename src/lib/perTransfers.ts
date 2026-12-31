// Transferts d'un PER vers un autre. À part de retirement.ts : la migration du fichier s'en sert à chaque
// ouverture, le reste seulement au Rendement et à la déclaration.
import { AccountType, type AccountMovement, type SavingsAccount } from '../types';

/** Lignes d'arrivée des transferts d'un PER vers un autre : marquées, ou dont l'autre moitié sort d'un PER. */
export const perTransferIns = (accounts: readonly Pick<SavingsAccount, 'type' | 'movements'>[]): AccountMovement[] => {
  const moves = accounts.filter(a => a.type === AccountType.PER).flatMap(a => a.movements);
  const leftAPer = new Set(moves.filter(m => m.type === 'OUT' && m.linkId).map(m => m.linkId));
  return moves.filter(m => m.fromPer || (m.type === 'IN' && m.linkId !== undefined && leftAPer.has(m.linkId)));
};
