// Contrat commun des commandes métier (src/lib/commands) : fonctions PURES qui reçoivent
// l'état utile et une demande, et renvoient soit le nouvel état (avec de quoi l'annuler),
// soit un refus. Elles ne touchent ni à React ni au stockage : l'écran affiche le message,
// applique `next`, et appelle `undo` sur l'état courant (`commandStateRef.current`) si
// l'utilisateur touche « Annuler ».
//
// Règle d'annulation (lot 1.4, ARB-05) :
// - si rien n'a touché les objets concernés depuis la commande, retour exact à l'état d'avant ;
// - sinon, opération inverse sur l'état du moment (seuls les mouvements, coches ou champs de
//   CETTE commande sont défaits : les ajouts, suppressions, renommages ou coches faits depuis
//   sont conservés) ;
// - si une opération plus récente en dépend (retrait qui rendrait un solde négatif, compte
//   supprimé, clôture appuyée dessus…), `undo` renvoie un `CommandError` explicite et RIEN
//   n'est modifié (ni soldes, ni paie, ni restitution, ni réglages associés).
import type { GlobalAppData } from '../../types';

/** Ce que les commandes lisent et modifient (les paies reçues : commandes de la paie, pay.ts). */
export type CommandState = Pick<GlobalAppData, 'accounts' | 'closedAccounts' | 'parentalRestitution' | 'pays'>;

/** Champs modifiés : seuls les champs présents sont à appliquer (`parentalRestitution` ou `closedAccounts: undefined` = l'effacer). */
export type CommandPatch = Partial<CommandState>;

/**
 * Raison d'un refus :
 * - `not-found` : compte ou mouvement disparu entre-temps (l'écran reste silencieux) ;
 * - `forbidden` : interdit par une règle (capital des parents, restitution, dépendance ultérieure) ;
 * - `invalid` : saisie incohérente ;
 * - `already-done` / `nothing-to-do` : rien à faire dans l'état actuel.
 */
export type CommandErrorCode = 'not-found' | 'forbidden' | 'invalid' | 'already-done' | 'nothing-to-do';

export interface CommandError {
  ok: false;
  code: CommandErrorCode;
  error: string;
}

/** Résultat d'une annulation : les champs à remettre, ou un refus explicite sans aucun effet. */
export type UndoResult = CommandPatch | CommandError;

export const isUndoError = (u: UndoResult): u is CommandError => 'ok' in u && u.ok === false;

export type CommandOk<Extra = unknown> = {
  ok: true;
  next: CommandPatch;
  message: string;
  /**
   * Annule CETTE commande sur l'état `current` au moment où l'utilisateur touche « Annuler »,
   * quel que soit l'ordre des annulations, ou refuse avec un `CommandError` sans rien modifier.
   */
  undo: (current: CommandState) => UndoResult;
} & Extra;

export type CommandResult<Extra = unknown> = CommandOk<Extra> | CommandError;

export const fail = (code: CommandErrorCode, error: string): CommandError => ({ ok: false, code, error });
