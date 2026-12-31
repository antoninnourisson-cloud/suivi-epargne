// Phrases d'une restauration refusée, les mêmes partout (Paramètres, bandeau, import). Chacune dit que
// rien n'a été remplacé, et où aller.

export const SET_ASIDE_FAILED_MESSAGE = 'Impossible de mettre vos données actuelles de côté sur cet appareil : rien n\'a été remplacé. Voyez « Versions mises de côté » (Paramètres, Sauvegardes).';
/** Rien d'affiché : un remplacement ne pourrait être ni mis de côté, ni enregistré sur Drive. */
export const NOT_LOADED_MESSAGE = 'Vos données ne sont pas affichées pour l\'instant : rien n\'a été remplacé. Touchez « Réessayer » d\'abord.';

/** Pourquoi une restauration n'a rien remplacé. `unreachable` : la copie n'a pas pu être lue (réseau) ; `invalid` : elle est inutilisable. */
export const restoreFailureMessage = (error: unknown, texts: { unreachable: string; invalid: string }): string => {
  const message = error instanceof Error ? error.message : '';
  if (message === 'SET_ASIDE_FAILED') return SET_ASIDE_FAILED_MESSAGE;
  if (message === 'NOT_LOADED') return NOT_LOADED_MESSAGE;
  return message === 'BACKUP_INVALID' || error instanceof SyntaxError ? texts.invalid : texts.unreachable;
};
