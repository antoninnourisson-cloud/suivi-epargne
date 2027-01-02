// Ce que les gestes de la synchronisation (chargement, sauvegarde, conflits, fichier disparu,
// restauration) se partagent : le moteur, le document, l'affichage. Créé UNE fois par syncController :
// tout ce qui s'y trouve garde la même identité, le code asynchrone peut donc le lire à tout moment.
import type { Dispatch, SetStateAction } from 'react';
import type { SyncEngine } from '../../lib/sync/engine';
import type { SyncErrorInfo } from '../../lib/syncErrors';
import type { SyncEvent, SyncStatus } from '../../lib/sync/syncStatus';
import type { WriteStamp } from '../../lib/writeStamp';
import type { DriveFileInfo } from '../../services/googleDriveService';
import type { UnreadableCopy } from './localCopies';
import type { ConflictCtx, StoredSnapshot } from './syncShared';
import type { DocumentState } from './useDocument';

/** Dernier état affiché, lu par le code asynchrone sans le réabonner. */
export type StatusSnapshot = SyncStatus & {
  syncConflict: boolean;
  localBackup: StoredSnapshot | null;
  isAuthenticated: boolean;
};

/** Ce qu'une relecture de Drive a trouvé. `busy` : une autre lecture est en cours ; `none` : rien à relire (démonstration, relue à l'instant). */
export type RemoteCheck = 'same' | 'updated' | 'offline' | 'session' | 'conflict' | 'failed' | 'busy' | 'none';

/** Dernière écriture confirmée sur Drive pendant cette session. */
export interface LastSave {
  at: Date;
  /** Tout ce qui était affiché est parti : aucune saisie plus récente n'attend encore. */
  complete: boolean;
  /** Rien de saisi : seulement le point du mois, ajouté par l'app. */
  quiet: boolean;
}

/** État React que la synchronisation met à jour (setters stables). */
export interface SyncUi {
  dispatch: Dispatch<SyncEvent>;
  setDriveFileId: Dispatch<SetStateAction<string | null>>;
  setLastSave: Dispatch<SetStateAction<LastSave | null>>;
  setLocalBackup: Dispatch<SetStateAction<StoredSnapshot | null>>;
  setUnreadableCopies: Dispatch<SetStateAction<UnreadableCopy[]>>;
  setRemoteUpdatedAt: Dispatch<SetStateAction<number | null>>;
  setOtherFiles: Dispatch<SetStateAction<DriveFileInfo[]>>;
  setDataShown: Dispatch<SetStateAction<boolean>>;
  setOfflineDataAt: Dispatch<SetStateAction<string | null>>;
  setLoadCount: Dispatch<SetStateAction<number>>;
  /** Relance la sauvegarde automatique sans modification du document. */
  setRetryTick: Dispatch<SetStateAction<number>>;
  setConflictState: Dispatch<SetStateAction<ConflictCtx | null>>;
}

/** Nouvelles tentatives et échecs, communs à tous les gestes. */
export interface Retries {
  scheduleRetry: () => void;
  resetRetry: () => void;
  cancelRetry: () => void;
  /** Échec à montrer : nouvel essai automatique seulement s'il est passager. */
  failSync: (err: unknown) => SyncErrorInfo;
  clearSyncError: () => void;
}

export interface SyncContext {
  engine: SyncEngine;
  ui: SyncUi;
  retries: Retries;
  /** Document affiché. Pas de setter ici : il ne se remplace que par le moteur. */
  docState: Pick<DocumentState, 'docRef' | 'currentData' | 'setLastView'>;
  status: () => StatusSnapshot;
  /** Autres fichiers de données du compte (doublons), les plus récents. */
  otherFiles: () => DriveFileInfo[];
  makeStamp: () => WriteStamp;
  /** Dernière modification faite sur cet appareil. */
  localEditedAt: () => string | null;
}
