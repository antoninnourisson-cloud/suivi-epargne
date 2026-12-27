// Écarts connus du banc de propriétés des commandes (lot 1.3, AUDIT-TEST-01).
// Chaque entrée nomme un constat planifié dans un lot ultérieur de la phase 1 et limite la
// dérogation au seul cas décrit. Un test dédié dans invariants.test.ts vérifie que lever
// N'IMPORTE LAQUELLE de ces dérogations fait échouer le banc : une fois le lot correspondant
// corrigé, l'entrée DOIT disparaître d'ici, jusqu'à vider ce fichier au lot 1.8.

export const KNOWN_COMMAND_GAPS = {
  /** Lot 1.4 (AUDIT-DATA-01, AUDIT-DATA-02) : annuler ailleurs qu'en sommet de pile repart d'un instantané périmé. */
  outOfOrderUndo: true,
  /** Lot 1.4 (AUDIT-DATA-03) : une annulation refusée sur les soldes modifie quand même `pays`, `parentalRestitution` ou les taux. */
  partialRefusedUndo: true,
  /** Lot 1.4 (AUDIT-BUG-06) : nettoyer deux mouvements qui s'annulent laisse `totalDeposits` décalé sur un placement avec gains ou pertes. */
  cancellingMovementsDeposits: true,
  /** Lot 1.7 (AUDIT-FIN-12) : ajouter puis supprimer un retrait sur un placement avec gains ou pertes ne rend pas les `totalDeposits` d'avant. */
  withdrawalDeleteDeposits: true,
  /** Lot 1.7 (AUDIT-FIN-15, AUDIT-FIN-23) : avant un « Solde initial » créé en cours de route (ou sans arrondi final), `computeAccountBalanceAtDate` diverge de `ownedAmountAt`. */
  balanceAtBeforeInitial: true,
  /** Lot 1.8 (AUDIT-FIN-16) : supprimer un compte laisse sur l'autre compte la moitié orpheline (`linkId`) de leurs virements internes. */
  orphanLinkOnDeleteAccount: true,
} as const;

export type CommandGap = keyof typeof KNOWN_COMMAND_GAPS;
export type CommandGaps = Record<CommandGap, boolean>;
