// Synchronisation avec le fichier Drive, côté React : l'état montré à l'écran, les écouteurs du
// navigateur (réseau, onglets, retour au premier plan), le miroir des saisies et la sauvegarde
// automatique. Les règles et les gestes sont dans syncController, sans React ; ce hook s'y abonne.
import { clockDate } from '../../lib/clock';
import { useState, useRef, useEffect, useMemo, useReducer } from 'react';
import { initialSyncStatus, syncReducer } from '../../lib/sync/syncStatus';
import { setOnAuthLost, type DriveFileInfo } from '../../services/googleDriveService';
import { LAST_SAVE_KEY } from './keys';
import {
  browserOnline,
  canonicalDoc,
  type ConflictChoice,
  type ConflictCtx,
  type StoredSnapshot,
  type SyncConflictView,
} from './syncShared';
import type { UnreadableCopy } from './localCopies';
import { buildConflictView, useDeviceIdentity } from './conflictView';
import type { LastSave, StatusSnapshot } from './syncContext';
import { createSyncController } from './syncController';
import { useAutoSave } from './useAutoSave';
import type { DocumentState } from './useDocument';

/** Écriture du miroir après la dernière modification. */
const MIRROR_DELAY_MS = 600;

export const useDriveSync = (isAuthenticated: boolean, docState: DocumentState) => {
  const { doc, buildData } = docState;

  // État de synchronisation exposé à l'UI (bannières, indicateur) : un seul objet.
  const [status, dispatch] = useReducer(syncReducer, browserOnline(), initialSyncStatus);
  const [driveFileId, setDriveFileId] = useState<string | null>(null);
  const [lastSave, setLastSave] = useState<LastSave | null>(null);
  const [localBackup, setLocalBackup] = useState<StoredSnapshot | null>(null);
  // Copies jamais envoyées qui n'ont pas pu être relues : signalées (bannière), jamais ignorées en silence.
  const [unreadableCopies, setUnreadableCopies] = useState<UnreadableCopy[]>([]);
  // Données rechargées en silence depuis Drive (changées sur un autre appareil).
  const [remoteUpdatedAt, setRemoteUpdatedAt] = useState<number | null>(null);
  // Autres fichiers de données du compte (doublons), du plus récent au plus ancien.
  const [otherFiles, setOtherFiles] = useState<DriveFileInfo[]>([]);
  // Des données sont affichées (Drive chargé, copie hors ligne ou démo) : avant, l'écran de
  // démarrage reste affiché plutôt qu'un tableau de bord vide.
  const [dataShown, setDataShown] = useState(false);
  // Copie hors ligne affichée (date de la dernière synchronisation), en attendant un vrai
  // chargement de Drive. Les saisies restent sur l'appareil jusque-là.
  const [offlineDataAt, setOfflineDataAt] = useState<string | null>(null);
  // Chargements Drive réussis : les points mensuels sont recalculés après chacun (y compris
  // quand les saisies faites hors ligne restent affichées).
  const [loadCount, setLoadCount] = useState(0);
  // Relance la sauvegarde automatique sans modification du document (bouton « Réessayer »,
  // nouvelle tentative programmée, retour au premier plan).
  const [retryTick, setRetryTick] = useState(0);
  const [conflictCtx, setConflictState] = useState<ConflictCtx | null>(null);
  const syncConflict = conflictCtx?.kind === 'conflict';

  const { thisDevice, deviceId, makeStamp } = useDeviceIdentity();

  // Dernier rendu, lu par le code asynchrone et les écouteurs sans les réabonner.
  const rendered = useRef<{ status: StatusSnapshot; otherFiles: DriveFileInfo[] }>({
    status: { ...status, syncConflict, localBackup, isAuthenticated },
    otherFiles,
  });
  rendered.current = { status: { ...status, syncConflict, localBackup, isAuthenticated }, otherFiles };
  // Heure du dernier changement de l'état affiché (montrée en cas de conflit, où elle est
  // celle de la dernière modification faite ici). Sans comparaison coûteuse à chaque saisie.
  const localEditedAt = useRef<string | null>(null);
  useEffect(() => {
    localEditedAt.current = clockDate().toISOString();
  }, [doc]);

  const [controller] = useState(() =>
    createSyncController({
      docState,
      makeStamp,
      deviceId,
      status: () => rendered.current.status,
      otherFiles: () => rendered.current.otherFiles,
      localEditedAt: () => localEditedAt.current,
      ui: {
        dispatch,
        setDriveFileId,
        setLastSave,
        setLocalBackup,
        setUnreadableCopies,
        setRemoteUpdatedAt,
        setOtherFiles,
        setDataShown,
        setOfflineDataAt,
        setLoadCount,
        setRetryTick,
        setConflictState,
      },
    }),
  );
  const { engine, mirror } = controller;

  useEffect(() => {
    setOnAuthLost(() => dispatch({ type: 'session-expired' }));
    return () => setOnAuthLost(null);
  }, []);

  // Réseau, autres onglets, retour au premier plan, passage en arrière-plan.
  useEffect(() => {
    const offline = () => dispatch({ type: 'offline' });
    const announced = (e: StorageEvent) => {
      if (e.key === LAST_SAVE_KEY) void controller.applyAnnouncedSave(e.newValue);
    };
    const visibility = () => {
      if (document.visibilityState === 'hidden') controller.secureEdits();
      else controller.wake();
    };
    window.addEventListener('online', controller.backOnline);
    window.addEventListener('offline', offline);
    window.addEventListener('storage', announced);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('focus', visibility);
    window.addEventListener('pagehide', controller.secureEdits);
    document.addEventListener('pointerdown', controller.checkAfterLongPause, true);
    document.addEventListener('keydown', controller.checkAfterLongPause, true);
    return () => {
      window.removeEventListener('online', controller.backOnline);
      window.removeEventListener('offline', offline);
      window.removeEventListener('storage', announced);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('focus', visibility);
      window.removeEventListener('pagehide', controller.secureEdits);
      document.removeEventListener('pointerdown', controller.checkAfterLongPause, true);
      document.removeEventListener('keydown', controller.checkAfterLongPause, true);
      controller.cancelRetry();
    };
  }, [controller]);

  // --- MIROIR LOCAL (seulement tant que Drive n'est pas à jour, copie hors ligne comprise) ---
  useEffect(() => {
    if (!engine.hasData) return;
    const timer = setTimeout(() => {
      const canon = canonicalDoc(doc);
      if (engine.nothingToKeep(canon)) {
        mirror.clear();
        return;
      }
      // Chiffrée (voir localVault) ; réécrite seulement si Drive n'a pas rattrapé entre-temps.
      void mirror.write(buildData(), canon);
    }, MIRROR_DELAY_MS);
    return () => clearTimeout(timer);
  }, [doc, buildData, mirror, engine]);

  useAutoSave({ controller, docState, isAuthenticated, driveFileId, status, syncConflict, retryTick });

  // Ce que l'écran de choix affiche : la version de cet appareil est toujours l'état courant.
  const conflict = useMemo<SyncConflictView | null>(
    () =>
      conflictCtx ? buildConflictView(conflictCtx, buildData(), engine.drive.stamp, thisDevice, deviceId()) : null,
    [conflictCtx, buildData, thisDevice, deviceId, engine],
  );

  // Actions exposées : identité stable, pour que les écrans mémoïsés ne soient pas re-rendus à
  // chaque changement de l'état de synchro.
  const lostCopies = useRef(unreadableCopies);
  lostCopies.current = unreadableCopies;
  const actions = useMemo(() => {
    const { loading, conflicts, saving, missing, missingFile } = controller;
    return {
      loadDriveData: loading.loadDriveData,
      loadDemoData: loading.loadDemoData,
      resolveConflict: (choice: ConflictChoice, opts?: { withoutCopy?: boolean }) =>
        conflicts.resolveConflict(choice, opts),
      /** Relance la lecture de l'autre version (bouton « Réessayer » de l'écran de choix). */
      retryConflictLoad: () => {
        void conflicts.loadConflictRemote();
      },
      compareDuplicate: conflicts.compareDuplicate,
      closeDuplicateComparison: conflicts.closeDuplicateComparison,
      dismissDuplicate: conflicts.dismissDuplicate,
      retrySync: controller.retrySync,
      /** Relecture immédiate de Drive (sans attendre le délai minimal). */
      checkRemote: () => controller.checkRemote(true),
      flushPendingChanges: saving.flushPendingChanges,
      hasUnsyncedChanges: controller.hasUnsyncedChanges,
      hasPendingEdits: controller.hasPendingEdits,
      forgetOfflineCopy: controller.forgetOfflineCopy,
      restoreLocalBackup: conflicts.restoreLocalBackup,
      dismissLocalBackup: conflicts.dismissLocalBackup,
      dismissUnreadableCopy: () => conflicts.dismissUnreadableCopies(lostCopies.current),
      resetData: controller.resetData,
      /** Fichier Drive introuvable (voir MissingFileDialog) : ce qu'il faut montrer, et les choix. */
      missingFile: { subscribe: missingFile.subscribe, getSnapshot: missingFile.getSnapshot },
      restoreMissingFromDevice: missing.restoreFromDevice,
      startOverMissing: missing.startOver,
      restoreMissingFromBackup: missing.restoreFromBackup,
      retryFindMissing: missing.retryFind,
    };
  }, [controller]);

  return {
    status,
    syncConflict,
    conflict,
    // Typé explicitement : sans fichier en double, c'est null (l'index seul ne le dit pas).
    duplicateFile: (otherFiles.length > 0 ? otherFiles[0] : null) as DriveFileInfo | null,
    localBackup,
    unreadableCopies,
    lastSave,
    remoteUpdatedAt,
    dataShown,
    offlineDataAt,
    loadCount,
    isLoaded: controller.isLoaded,
    actions,
    restore: controller.restore,
  };
};
