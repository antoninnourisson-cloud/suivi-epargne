// Assemble le moteur de synchronisation, sans React : le cœur (lib/sync/engine), les copies locales de
// l'appareil et les gestes (chargement, sauvegarde, conflits, fichier disparu, restauration, relecture
// de Drive). Créé UNE fois par useDriveSync : toutes les actions gardent la même identité.
//
// Règle d'or : rien n'est écrit sur Drive tant qu'un chargement n'a pas réussi, ni pendant un choix entre
// deux versions, une session expirée ou avec une version trop ancienne de l'app.
import { clockMs } from '../../lib/clock';
import { lsGet } from '../../lib/storage';
import { canonicalize, emptyData, isFromNewerApp } from '../../lib/schema';
import { readWriteStamp, stampIsFromDevice, type WriteStamp } from '../../lib/writeStamp';
import { classifySyncFailure } from '../../lib/syncErrors';
import { recordError } from '../../lib/errorJournal';
import { createEngine } from '../../lib/sync/engine';
import { clearSetAside, dropUnattachedSetAside, setAsideVersion } from '../../services/setAsideVersions';
import { getFileMeta, readConfigFile, type DriveFileInfo } from '../../services/googleDriveService';
import { BACKUP_KEY, HELD_KEY, PENDING_KEY } from './keys';
import { resetMonthlyBackup } from './monthlyBackup';
import {
  browserOnline,
  canonicalDoc,
  classifySyncError,
  failureOf,
  LONG_PAUSE_MS,
  REMOTE_CHECK_THROTTLE_MS,
  RETRY_DELAYS_MS,
} from './syncShared';
import { createMirror, createOfflineStore, createPendingStore, discardUnsent } from './localCopies';
import { createMissingFileStore } from './missingFile';
import { createMissingFileActions } from './missingFileActions';
import { createDriveLoad } from './driveLoad';
import { createRestoreActions } from './restoreActions';
import { createSaveQueue } from './saveQueue';
import { createSyncConflicts } from './syncConflicts';
import type { RemoteCheck, Retries, StatusSnapshot, SyncContext, SyncUi } from './syncContext';
import type { DocumentState } from './useDocument';
import { ignore } from '../../lib/ignore';

interface ControllerDeps {
  docState: Pick<DocumentState, 'docRef' | 'currentData' | 'setLastView' | 'applyData' | 'setDoc'>;
  ui: SyncUi;
  status: () => StatusSnapshot;
  otherFiles: () => DriveFileInfo[];
  localEditedAt: () => string | null;
  makeStamp: () => WriteStamp;
  deviceId: () => string;
}

/** Annonce d'un autre onglet qui vient d'enregistrer (voir announceSave dans saveQueue), ou null si elle est illisible. */
const readAnnouncement = (text: string | null): { fileId: string; revision: string; at: number | null } | null => {
  if (!text) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (e) {
    return ignore("annonce d'un autre onglet illisible : ignorée", null)(e);
  }
  if (!value || typeof value !== 'object' || !('fileId' in value) || !('revision' in value)) return null;
  const { fileId, revision } = value;
  if (
    typeof fileId !== 'string' ||
    !fileId ||
    (typeof revision !== 'string' && typeof revision !== 'number') ||
    !revision
  )
    return null;
  return { fileId, revision: String(revision), at: 'at' in value && typeof value.at === 'number' ? value.at : null };
};

export const createSyncController = ({
  docState,
  ui,
  status,
  otherFiles,
  localEditedAt,
  makeStamp,
  deviceId,
}: ControllerDeps) => {
  const { docRef, currentData, applyData, setDoc } = docState;
  const { dispatch } = ui;

  // Copies locales chiffrées (voir localCopies). Le moteur leur dit quel fichier est ouvert et si la session dure encore.
  const pending = createPendingStore(
    () => engine.session,
    () => engine.drive.account,
  );
  const mirror = createMirror(
    () => ({ fileId: engine.drive.fileId, account: engine.drive.account, base: engine.baseRevision }),
    canon => engine.nothingToKeep(canon),
    kept => {
      if (!kept && !status().unprotected) recordError('synchronisation', new Error('UNSENT_COPY_REFUSED'));
      if (engine.hasData) dispatch({ type: 'unprotected', value: !kept }); // session finie entre-temps : plus rien à l'écran
    },
  );
  const offlineStore = createOfflineStore(() => engine.session);
  const missingFile = createMissingFileStore();
  const engine = createEngine({
    shown: () => docRef.current,
    content: currentData,
    show: applyData,
    clear: () => setDoc(emptyData()),
    remember: (fileId, content, revision, account) => offlineStore.remember(fileId, content, revision, account),
    setAside: entry => setAsideVersion({ ...entry, account: engine.drive.account ?? undefined }),
    now: clockMs,
  });
  /** Miroir de l'état le plus récent (sa forme canonique est déjà connue). */
  const mirrorCurrent = () => mirror.write(currentData(), canonicalDoc(docRef.current));
  /**
   * L'état affiché est-il à l'abri (sur Drive, ou dans le miroir, écrit ici au besoin) ? À attendre avant
   * d'effacer la copie dont il vient : l'app peut être arrêtée à tout moment.
   */
  const secureShown = async (): Promise<boolean> => {
    const mine = engine.session;
    // Mode démo : rien n'est jamais gardé, il n'y a rien à attendre.
    const safe = engine.drive.fileId === null ? engine.hasData : await mirrorCurrent();
    return safe && mine === engine.session;
  };

  // --- NOUVELLES TENTATIVES ---
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let retryAttempt = 0;
  const cancelRetry = () => clearTimeout(retryTimer);
  /** Programme une nouvelle tentative (5 s, 30 s, puis toutes les 2 min). */
  const scheduleRetry = () => {
    cancelRetry();
    if (!browserOnline()) return; // l'événement `online` relancera
    const delay = RETRY_DELAYS_MS[Math.min(retryAttempt, RETRY_DELAYS_MS.length - 1)];
    retryAttempt += 1;
    retryTimer = setTimeout(() => retrySync(), delay);
  };
  const retries: Retries = {
    scheduleRetry,
    cancelRetry,
    resetRetry: () => {
      cancelRetry();
      retryAttempt = 0;
    },
    failSync: err => {
      const info = classifySyncFailure(failureOf(err));
      // Bug de code (et non panne de Drive) : noté dans le journal de l'appareil, comme les autres erreurs.
      if (info.reason === 'unexpected') recordError('synchronisation', err);
      dispatch({ type: 'error', info });
      if (info.transient) scheduleRetry();
      else cancelRetry();
      return info;
    },
    clearSyncError: () => dispatch({ type: 'error-cleared' }),
  };

  // --- GESTES ---
  const ctx: SyncContext = { engine, ui, retries, docState, status, otherFiles, makeStamp, localEditedAt };
  const conflicts = createSyncConflicts({ ...ctx, pending, mirror, secureShown });
  const saving = createSaveQueue({ ...ctx, mirror, mirrorCurrent, conflicts, followRemote: () => checkRemote(true) });
  const loading = createDriveLoad({ ...ctx, pending, offlineStore, mirror, conflicts, missingFile });
  const missing = createMissingFileActions({
    ...ctx,
    pending,
    missingFile,
    loadDriveData: opts => loading.loadDriveData(opts),
  });
  const restore = createRestoreActions({ ...ctx, secureShown });

  /**
   * « Réessayer » : recharge si le chargement a échoué (jamais d'écriture sans données
   * chargées), sinon relance la sauvegarde automatique, avec son contrôle de révision.
   */
  const retrySync = () => {
    cancelRetry();
    const s = status();
    if (!s.isAuthenticated || s.loading || s.sessionExpired) return;
    // Fichier introuvable : rien ne se recharge tout seul (la fenêtre de choix serait refermée
    // à chaque retour dans l'app) ; « Chercher à nouveau » relance la recherche.
    if (missingFile.getSnapshot()) return;
    if (!engine.loaded || s.loadFailed) {
      void loading.loadDriveData();
      return;
    }
    if (browserOnline()) dispatch({ type: 'online' });
    dispatch({ type: 'error-cleared' });
    ui.setRetryTick(t => t + 1);
  };

  // --- PLUSIEURS ONGLETS ---
  /**
   * Sauvegarde annoncée par un autre onglet. Appliquée seulement si cet onglet n'a rien en
   * attente : modifications pas encore sur Drive, écriture en cours, conflit, hors ligne,
   * session expirée ou version trop ancienne de l'app. Sinon rien n'est appliqué et la
   * révision connue reste l'ancienne : la prochaine écriture lèvera le conflit (choix
   * explicite) au lieu d'effacer nos saisies ou d'écraser celles de l'autre onglet. Une
   * révision inconnue reste inconnue : l'écriture comparera alors le contenu de Drive.
   */
  const applyAnnouncedSave = async (announcement: string | null) => {
    const said = readAnnouncement(announcement);
    if (!said || said.fileId !== engine.drive.fileId || said.revision === engine.drive.revision) return;
    const busy = () => {
      const s = status();
      return (
        !engine.loaded ||
        s.saving ||
        engine.hasUserEdits() ||
        conflicts.conflictOpen() ||
        s.sessionExpired ||
        s.offline ||
        s.appOutdated ||
        s.loading
      );
    };
    if (busy()) return;
    try {
      const remote: unknown = await engine.live(readConfigFile(said.fileId));
      if (busy() || said.fileId !== engine.drive.fileId) return;
      const version = {
        revision: said.revision,
        content: remote,
        savedAt: said.at === null ? null : new Date(said.at).toISOString(),
      };
      // Déjà affiché (même saisie faite des deux côtés) : seule la référence change.
      if (canonicalize(remote) === canonicalDoc(docRef.current)) engine.adopt(version);
      else if (!engine.showDrive(version)) return;
      // Fichier écrit par une version plus récente : lecture seule, comme au chargement.
      dispatch({ type: 'outdated', value: isFromNewerApp(remote) });
    } catch (err) {
      // Lecture ratée : sans conséquence, le contrôle avant la prochaine écriture reste là.
      if (classifySyncError(err) === 'error') console.warn("Enregistrement d'un autre onglet non relu", err);
    }
  };

  // --- RELECTURE DE DRIVE (AUTRE APPAREIL) ---
  let checking = false;
  /**
   * Drive a-t-il changé depuis notre dernière lecture ou écriture (autre appareil) ? Une
   * lecture de métadonnées ; le contenu n'est relu que si la révision a bougé. Sans
   * modification locale en attente, la nouvelle version est chargée en silence ; sinon
   * l'écran de choix s'ouvre AVANT toute écriture.
   */
  const checkRemote = async (force = false): Promise<RemoteCheck> => {
    const { fileId, checkedAt } = engine.drive;
    const s = status();
    if (s.sessionExpired) return 'session';
    if (conflicts.current()) return 'conflict';
    if (s.isAuthenticated && !browserOnline()) return 'offline';
    if (s.loadFailed) return 'failed';
    if (s.loading || checking) return 'busy';
    if (!fileId || !engine.loaded || !s.isAuthenticated) return 'none';
    if (!force && clockMs() - checkedAt < REMOTE_CHECK_THROTTLE_MS) return 'none';
    checking = true;
    engine.touch();
    try {
      return await engine.exclusive(async (): Promise<RemoteCheck> => {
        const moved = () => fileId !== engine.drive.fileId || conflicts.current() !== null;
        const overtaken = () => (conflicts.current() ? 'conflict' : 'busy');
        if (moved()) return overtaken();
        const meta = await getFileMeta(fileId);
        if (meta.headRevisionId === engine.drive.revision) return 'same';
        const raw: unknown = await engine.live(readConfigFile(fileId));
        if (moved()) return overtaken();
        if (!raw) return 'failed';
        if (canonicalize(raw) === engine.drive.canon) {
          engine.confirmRevision(meta.headRevisionId);
          return 'same';
        }
        if (!engine.showDrive({ revision: meta.headRevisionId, content: raw, savedAt: meta.modifiedTime })) {
          conflicts.openConflict(
            {
              kind: 'conflict',
              fileId,
              headRevision: meta.headRevisionId,
              headIs: 'remote',
              source: { fileId },
              remoteRaw: raw,
              remoteSavedAt: meta.modifiedTime,
            },
            currentData(),
          );
          return 'conflict';
        }
        dispatch({ type: 'outdated', value: isFromNewerApp(raw) });
        if (!stampIsFromDevice(readWriteStamp(raw), deviceId(), meta.modifiedTime)) ui.setRemoteUpdatedAt(clockMs());
        return 'updated';
      });
    } catch (err) {
      // Relecture impossible (réseau…) : sans conséquence, le contrôle avant écriture reste là.
      if (classifySyncError(err) !== 'session') return 'failed';
      dispatch({ type: 'session-expired' });
      return 'session';
    } finally {
      checking = false;
    }
  };
  /** Première touche ou premier clic après une longue pause : Drive est relu avant que la saisie ne parte. */
  const checkAfterLongPause = () => {
    if (engine.loaded && clockMs() - engine.drive.checkedAt > LONG_PAUSE_MS) void checkRemote();
  };

  /** Retour au premier plan : nouvel essai si la synchro est en échec PASSAGER, sinon relecture de Drive. */
  const wake = () => {
    const s = status();
    const retryable = s.error?.transient !== false;
    if (s.loadFailed) {
      if (retryable) retrySync();
      return;
    }
    if (engine.loaded && ((s.error && retryable) || (s.offline && browserOnline()))) {
      retrySync();
      return;
    }
    void checkRemote();
  };
  /** Le réseau revient : on reprend, et un chargement raté hors ligne est relancé. */
  const backOnline = () => {
    retries.resetRetry();
    dispatch({ type: 'online' });
    const s = status();
    if (s.loadFailed && s.error?.transient !== false) retrySync();
  };
  /** L'app passe en arrière-plan ou se ferme : le système peut l'arrêter à tout moment, le miroir s'écrit sans attendre. */
  const secureEdits = () => {
    if (engine.hasUserEdits()) void mirrorCurrent();
  };

  /**
   * Des saisies affichées ne sont pas encore sur Drive (ou une écriture est en cours) : un
   * rechargement de la page maintenant les ferait passer par le bandeau « sauvegarde locale »
   * au lieu de les garder à l'écran. Sert à repousser le rechargement d'une mise à jour.
   */
  const hasPendingEdits = (): boolean => status().saving || engine.hasLocalEdits();

  /**
   * Quelque chose n'est pas (ou pas sûrement) sur Drive : modifications affichées pas encore
   * écrites, copie locale proposée et pas encore tranchée, ou, si rien n'a pu être chargé,
   * copies locales jamais examinées. À vérifier avant une déconnexion.
   */
  const hasUnsyncedChanges = (): boolean => {
    if (!engine.hasData) return !!(lsGet(PENDING_KEY) || lsGet(BACKUP_KEY) || lsGet(HELD_KEY));
    // Copie hors ligne affichée : ses saisies (miroir compris) ne sont pas sur Drive.
    return !!status().localBackup || engine.hasUserEdits();
  };

  /**
   * Déconnexion : purge l'état en mémoire. Par défaut, les modifications pas encore sur
   * Drive restent dans la copie locale chiffrée, rattachée à ce fichier Drive (une
   * reconnexion avec un autre compte ne les propose pas), et seront proposées à la prochaine
   * connexion. `discardUnsynced` (« Se déconnecter sans envoyer », choix explicite) les efface
   * de cet appareil. `sessionExpired` : personne n'a demandé la déconnexion, les versions mises de
   * côté restent leurs 30 jours.
   */
  const resetData = (opts?: { discardUnsynced?: boolean; sessionExpired?: boolean }) => {
    retries.resetRetry();
    saving.cancelScheduled();
    mirror.cancel(); // une copie en cours de chiffrement ne doit plus rien écrire
    const { account } = engine.drive;
    if (opts?.discardUnsynced === true) {
      mirror.clear();
      void discardUnsent({ account, files: null });
    } else secureEdits(); // dernières saisies (< 600 ms) comprises
    // Lectures et écritures en cours : leur réponse n'agira plus. Copie hors ligne : plus lieu d'être sans session.
    engine.close();
    offlineStore.forget();
    // Versions mises de côté (données complètes) : effacées aussi quand la déconnexion est demandée, comme le
    // promet la page de confidentialité ; celles d'un autre compte Google attendent le leur. Chacune n'est montrée
    // qu'avec son fichier Drive.
    void (opts?.sessionExpired ? dropUnattachedSetAside() : clearSetAside(account));
    ui.setOfflineDataAt(null);
    ui.setDataShown(false);
    conflicts.setConflict(null);
    missingFile.clear();
    ui.setOtherFiles([]);
    dispatch({ type: 'reset' });
    ui.setDriveFileId(null);
    resetMonthlyBackup();
    ui.setLocalBackup(null);
    ui.setUnreadableCopies([]);
  };

  return {
    /** Un chargement de Drive a réussi. */
    isLoaded: () => engine.loaded,
    engine,
    dispatch,
    saving,
    conflicts,
    loading,
    missing,
    missingFile,
    restore,
    mirror,
    retrySync,
    cancelRetry,
    backOnline,
    wake,
    secureEdits,
    checkRemote,
    checkAfterLongPause,
    applyAnnouncedSave,
    hasPendingEdits,
    hasUnsyncedChanges,
    resetData,
    /** Nouvelle connexion : la copie hors ligne de la session précédente (peut-être un autre compte) est oubliée. */
    forgetOfflineCopy: () => offlineStore.forget(),
  };
};
export type SyncController = ReturnType<typeof createSyncController>;
