// ================================================
// FILE: src/lib/commands/testHelpers.ts
// Aide pour les tests seulement : jamais importée par l'app.
// ================================================
import { isUndoError, type CommandState, type UndoResult } from './types';

/** Applique un patch (ou laisse l'état intact si une annulation est refusée) dans les tests. */
export const applyPatch = (state: CommandState, patch: UndoResult): CommandState =>
  isUndoError(patch) ? state : { ...state, ...patch };
