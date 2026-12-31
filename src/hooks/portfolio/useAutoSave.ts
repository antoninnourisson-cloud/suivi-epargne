// Sauvegarde automatique : 2 s après la dernière modification.
import { useEffect } from 'react';
import type { SyncStatus } from '../../lib/sync/syncStatus';
import { canonicalDoc } from './syncShared';
import type { SyncController } from './syncController';
import type { DocumentState } from './useDocument';

const AUTO_SAVE_DELAY_MS = 2000;

interface AutoSaveDeps {
  controller: SyncController;
  docState: Pick<DocumentState, 'doc' | 'buildData'>;
  isAuthenticated: boolean;
  driveFileId: string | null;
  status: SyncStatus;
  syncConflict: boolean;
  retryTick: number;
}

/** À garder après l'effet du miroir dans useDriveSync : les deux lisent le même document. */
export const useAutoSave = ({
  controller,
  docState,
  isAuthenticated,
  driveFileId,
  status,
  syncConflict,
  retryTick,
}: AutoSaveDeps) => {
  const { doc, buildData } = docState;
  const { engine, saving, dispatch } = controller;
  const { loading: isLoadingData, sessionExpired, appOutdated, offline: isOffline } = status;
  useEffect(() => {
    const stop = () => dispatch({ type: 'saving', value: false });
    if (!isAuthenticated || !driveFileId || isLoadingData || !engine.loaded) {
      stop();
      return;
    }
    if (syncConflict || sessionExpired || appOutdated || isOffline) {
      stop();
      return;
    }
    // Rien de changé par rapport à Drive : pas d'écriture (ni nouvelle révision). La forme
    // canonique est mémorisée par version du document : une seule sérialisation par saisie,
    // réutilisée par le miroir et par l'écriture. Elle est calculée juste APRÈS l'effet, pas
    // dedans : après une frappe ou un clic, React exécute cet effet avant d'afficher, et la
    // sérialisation triée de tout le document (quelques ms après des années de suivi, bien
    // plus sur mobile) retardait l'affichage de la saisie.
    const check = setTimeout(() => {
      if (canonicalDoc(doc) === engine.drive.canon) {
        stop();
        return;
      }
      dispatch({ type: 'saving', value: true });
      saving.scheduleSave(AUTO_SAVE_DELAY_MS);
    }, 0);
    return () => {
      clearTimeout(check);
      saving.cancelScheduled();
    };
  }, [
    doc,
    isAuthenticated,
    driveFileId,
    isLoadingData,
    buildData,
    syncConflict,
    sessionExpired,
    appOutdated,
    isOffline,
    retryTick,
    dispatch,
    engine,
    saving,
  ]);
};
