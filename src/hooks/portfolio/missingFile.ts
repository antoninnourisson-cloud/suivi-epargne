// Fichier de données de Drive inutilisable alors qu'il devrait contenir vos comptes : introuvable (mis à
// la corbeille, accès retiré), illisible (contenu abîmé), ou remplacé par un fichier vide (créé par un
// appareil qui ne connaissait pas l'ancien). Rien n'est créé ni écrasé, l'utilisateur choisit (voir
// MissingFileDialog). Ce petit magasin porte ce qu'il faut montrer ; la copie elle-même (les données)
// reste ici, jamais dans l'état React ni dans un journal.
import type { StoredSnapshot } from './syncShared';

/** 'missing' : introuvable ; 'damaged' : illisible ; 'empty' : un autre fichier, sans aucun compte. */
export type FileProblem = 'missing' | 'damaged' | 'empty';

/** Ce que la fenêtre de choix affiche. */
export interface MissingFileInfo {
  problem: FileProblem;
  /** Date de la copie de cet appareil qu'on peut restaurer ; null s'il n'y en a pas de lisible. */
  copyAt: string | null;
  /** Une copie existe mais ne peut pas être relue (clé effacée, stockage protégé indisponible). */
  unreadable: boolean;
}

/** Fichier à remplacer (illisible ou vide), tel qu'il a été vu : une autre révision n'est jamais écrasée. */
export interface ReplaceTarget {
  fileId: string;
  revision: string | null;
}

/**
 * Résultat d'une action de la fenêtre de choix. 'found' : un fichier lisible est réapparu, il est ouvert et
 * rien d'autre n'a été fait ; 'opened' : le fichier vide est ouvert tel quel ; 'invalid' : copie de
 * l'appareil inutilisable ; 'backup-invalid' : copie mensuelle inutilisable.
 */
/** « Chercher à nouveau » : fichier ouvert ; toujours le même problème ; Drive n'a pas pu être consulté (rien n'est su). */
export type FindOutcome = 'found' | 'still' | 'unreachable';

export type MissingFileOutcome =
  'done' | 'found' | 'opened' | 'failed' | 'set-aside-failed' | 'invalid' | 'backup-invalid';

/** Magasin lisible par React (useSyncExternalStore) : identité stable, `getSnapshot` change seulement si l'affichage change. */
export const createMissingFileStore = () => {
  let info: MissingFileInfo | null = null;
  let copy: StoredSnapshot | null = null;
  let target: ReplaceTarget | null = null;
  let asked = 0;
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach(l => l());
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: (): MissingFileInfo | null => info,
    /** `newest` : copie la plus récente de l'appareil, si lisible ; `replaces` : fichier à remplacer, s'il y en a un. */
    show(
      problem: FileProblem,
      newest: StoredSnapshot | null,
      unreadable: boolean,
      replaces: ReplaceTarget | null = null,
    ) {
      copy = newest;
      target = replaces;
      asked += 1;
      const next = { problem, copyAt: newest?.savedAt ?? null, unreadable };
      if (info && info.problem === problem && info.copyAt === next.copyAt && info.unreadable === next.unreadable)
        return;
      info = next;
      notify();
    },
    clear() {
      copy = null;
      target = null;
      if (info === null) return;
      info = null;
      notify();
    },
    /** Copie de l'appareil proposée à la restauration. */
    copy: (): StoredSnapshot | null => copy,
    target: (): ReplaceTarget | null => target,
    /** Nombre de fois où un chargement a constaté un fichier inutilisable. */
    asked: () => asked,
  };
};
export type MissingFileStore = ReturnType<typeof createMissingFileStore>;
