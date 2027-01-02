// Sauvegarde : écriture sur Drive avec contrôle de révision, récupération d'un fichier disparu,
// écritures concurrentes, envoi immédiat. Rien n'est appliqué après la fin de la session
// (`exclusive` et `live`, voir lib/sync/engine). La sauvegarde automatique est dans useAutoSave.
import { clockDate, clockMs } from '../../lib/clock';
import { lsSet } from '../../lib/storage';
import { canonicalize } from '../../lib/schema';
import { withWriteStamp, type WriteStamp } from '../../lib/writeStamp';
import type { GlobalAppData } from '../../types';
import {
  connectedAccount,
  findConfigFiles,
  createConfigFile,
  readConfigFile,
  updateConfigFile,
  getFileRevision,
  getFileMeta,
  ConcurrentWriteError,
} from '../../services/googleDriveService';
import { LAST_SAVE_KEY } from './keys';
import { attemptMonthlyBackup } from './monthlyBackup';
import {
  browserOnline,
  canonicalDoc,
  classifySyncError,
  RemoteChanged,
  SaveSkipped,
  type SaveResult,
  type SyncFailure,
} from './syncShared';
import type { SyncContext } from './syncContext';
import type { SyncConflicts } from './syncConflicts';
import type { Mirror } from './localCopies';

interface SaveDeps extends SyncContext {
  mirror: Mirror;
  mirrorCurrent: () => Promise<boolean>;
  conflicts: SyncConflicts;
  /** Relit Drive tout de suite et affiche sa version si rien n'a été saisi ici. */
  followRemote: () => Promise<unknown>;
}

export const createSaveQueue = ({
  engine,
  ui,
  retries,
  docState,
  status,
  makeStamp,
  mirror,
  mirrorCurrent,
  conflicts,
  followRemote,
}: SaveDeps) => {
  const { currentData, docRef } = docState;
  const { dispatch } = ui;
  const { openConflict, conflictOpen } = conflicts;
  const { scheduleRetry, resetRetry, failSync, clearSyncError } = retries;

  const announceSave = (fileId: string, revision: string | null) =>
    lsSet(LAST_SAVE_KEY, JSON.stringify({ fileId, revision, at: clockMs() }));

  /**
   * Copie mensuelle sur Drive, à la première sauvegarde réussie du mois (non bloquante). Un
   * échec est noté : un seul nouvel essai par jour, et un message dans les Paramètres si cela
   * dure (voir monthlyBackup).
   */
  const maybeMonthlyBackup = (data: GlobalAppData) => {
    void attemptMonthlyBackup(data);
  };

  const onSaved = (
    fileId: string,
    revision: string,
    saved: GlobalAppData,
    stamp: WriteStamp,
    { canon, quiet = false, account }: { canon?: string; quiet?: boolean; account?: string | null } = {},
  ) => {
    engine.adopt({ fileId, account, revision, content: saved, canon, stamp, savedAt: stamp.at });
    announceSave(fileId, revision);
    clearSyncError();
    resetRetry();
    if (browserOnline()) dispatch({ type: 'online' });
    // Le miroir n'est effacé que si Drive a TOUT rattrapé : une saisie faite pendant cette
    // écriture n'est pas encore sur Drive, son miroir est réécrit tout de suite.
    const complete = canonicalDoc(docRef.current) === engine.drive.canon;
    if (complete) mirror.clear();
    else void mirrorCurrent();
    ui.setLastSave({ at: clockDate(), complete, quiet });
    maybeMonthlyBackup(saved);
  };

  /**
   * Course d'écriture constatée APRÈS notre PATCH (voir ConcurrentWriteError) : Drive garde
   * notre version en tête, celle de l'autre appareil est la révision juste avant (marquée
   * « Keep Forever »). Rien n'est réécrit : l'utilisateur choisit.
   */
  const onConcurrentWrite = (fileId: string, ours: GlobalAppData, err: ConcurrentWriteError, stamp: WriteStamp) => {
    engine.adopt({ fileId, revision: err.ourRevisionId, content: ours, stamp, savedAt: stamp.at });
    console.warn('Écriture concurrente détectée après sauvegarde', {
      ours: err.ourRevisionId,
      other: err.otherRevisionId,
    });
    openConflict(
      {
        kind: 'conflict',
        fileId,
        headRevision: err.ourRevisionId,
        headIs: 'local',
        source: { fileId, revisionId: err.otherRevisionId },
        // Date de cette révision inconnue ici : l'écran affiche celle de sa signature, et
        // l'appareil seulement si elle est récente (l'écriture vient d'avoir lieu).
        remoteRaw: err.otherContent,
        remoteSavedAt: null,
        localSavedAt: stamp.at,
      },
      err.otherContent,
    );
  };

  /** Classe un échec d'écriture et réagit. `ours` : la version qu'on tentait d'écrire. */
  const handleSyncFailure = (err: unknown, fileId: string, ours: GlobalAppData): SyncFailure => {
    const kind = classifySyncError(err);
    if (kind === 'closed') return kind;
    if (kind === 'conflict' && !engine.hasUserEdits()) {
      // Rien de saisi ici, seulement le point du mois ajouté par l'app : la version de Drive est reprise sans déranger.
      void followRemote().then(() => {
        if (engine.hasLocalEdits()) scheduleRetry();
      });
    } else if (kind === 'conflict') {
      // Drive a changé depuis notre révision : on relit sa version pour la montrer.
      openConflict(
        {
          kind: 'conflict',
          fileId,
          headRevision: null,
          headIs: 'remote',
          source: { fileId },
          remoteRaw: undefined,
          remoteSavedAt: null,
        },
        ours,
      );
    } else if (kind === 'session') dispatch({ type: 'session-expired' });
    else if (kind === 'offline') {
      dispatch({ type: 'offline' });
      scheduleRetry();
    } else if (kind === 'error') {
      failSync(err);
      console.error('Erreur de sauvegarde', err);
    }
    // 'notfound' est traité par l'appelant (fichier retrouvé ou recréé).
    return kind;
  };

  /**
   * Révision de référence inconnue (relecture ratée au chargement) : on ne prend JAMAIS la
   * tête actuelle de Drive à l'aveugle. Son contenu doit être celui qu'on a chargé ; sinon
   * Drive a changé entre-temps, et c'est un conflit (RemoteChanged).
   */
  const ensureBaseRevision = async (fileId: string) => {
    const meta = await getFileMeta(fileId);
    const raw = await readConfigFile(fileId);
    if (canonicalize(raw) !== engine.drive.canon) throw new RemoteChanged(meta, raw);
    engine.confirmRevision(meta.headRevisionId);
  };

  /**
   * Le fichier connu a disparu (404). On cherche les fichiers de données du compte :
   * - le même fichier est encore listé : refus passager, nouvel essai, jamais d'écriture sans contrôle ;
   * - la session est passée à un autre compte Google (autre onglet, reconnexion) : ces données ne sont pas à
   *   lui, rien n'est ouvert ni créé chez lui ;
   * - un autre existe : on l'ouvre, et s'il diffère, c'est un conflit à trancher ;
   * - aucun : on recrée le fichier avec cette version (il n'y a plus rien à doubler).
   */
  const recoverMissingFile = async (missingId: string, data: GlobalAppData): Promise<SaveResult> => {
    try {
      const [files, account] = await engine.live(Promise.all([findConfigFiles(), connectedAccount()]));
      const expected = engine.drive.account;
      if (expected && account && account !== expected) {
        void mirrorCurrent();
        failSync(new Error('OTHER_ACCOUNT'));
        dispatch({ type: 'session-expired' });
        return 'failed';
      }
      // Toujours là, ou compte impossible à vérifier pour l'instant : refus passager.
      if (files.some(f => f.id === missingId) || (expected && !account)) {
        dispatch({ type: 'error', info: { reason: 'server', transient: true } });
        scheduleRetry();
        return 'failed';
      }
      const other = files[0];
      if (other) {
        const meta = await engine.live(getFileMeta(other.id));
        const remote: unknown = await engine.live(readConfigFile(other.id));
        const same = canonicalize(remote) === canonicalize(data);
        engine.adopt(
          { fileId: other.id, account, revision: meta.headRevisionId, content: remote, savedAt: meta.modifiedTime },
          { diverges: !same },
        );
        ui.setDriveFileId(other.id);
        ui.setOtherFiles(files.slice(1));
        if (same) {
          // Ce fichier porte déjà exactement ces données : rien à écrire.
          mirror.clear();
          clearSyncError();
          resetRetry();
          return 'saved';
        }
        openConflict(
          {
            kind: 'conflict',
            fileId: other.id,
            headRevision: meta.headRevisionId,
            headIs: 'remote',
            source: { fileId: other.id },
            remoteRaw: remote,
            remoteSavedAt: meta.modifiedTime,
          },
          data,
        );
        return 'failed';
      }
      const stamp = makeStamp();
      const id = await engine.live(createConfigFile(withWriteStamp(data, stamp)));
      ui.setDriveFileId(id);
      onSaved(id, await engine.live(getFileRevision(id)), data, stamp, { account });
      return 'saved';
    } catch (recoveryErr) {
      if (classifySyncError(recoveryErr) === 'closed') return 'failed';
      failSync(recoveryErr);
      console.error('Fichier Drive introuvable et récupération échouée', recoveryErr);
      return 'failed';
    }
  };

  // --- SAUVEGARDE ---
  /**
   * Écrit l'état affiché sur Drive s'il en diffère, avec contrôle de révision (et
   * vérification après coup, voir updateConfigFile). Utilisée par la sauvegarde auto et par
   * « Envoyer puis se déconnecter ».
   */
  const saveNow = async (): Promise<SaveResult> => {
    const { fileId } = engine.drive;
    const s = status();
    const skip = (r: SaveResult) => {
      dispatch({ type: 'saving', value: false });
      return r;
    };
    if (!fileId || !engine.loaded || conflictOpen() || s.sessionExpired || s.appOutdated) return skip('failed');
    // Forme canonique de l'état à écrire : calculée une fois par version du document (canonicalDoc).
    const canon = canonicalDoc(docRef.current);
    const data = currentData();
    if (canon === engine.drive.canon) return skip('nothing');
    const quiet = !engine.hasUserEdits();
    const stamp = makeStamp();
    dispatch({ type: 'saving', value: true });
    try {
      const newRevision = await engine.exclusive(async () => {
        if (fileId !== engine.drive.fileId || conflictOpen()) throw new SaveSkipped();
        if (canon === engine.drive.canon) return null; // déjà écrite entre-temps
        if (!engine.drive.revision) await ensureBaseRevision(fileId);
        engine.noteAttempt(canon);
        return updateConfigFile(fileId, withWriteStamp(data, stamp), engine.drive.revision);
      });
      if (newRevision === null) return 'nothing';
      onSaved(fileId, newRevision, data, stamp, { canon, quiet });
      return 'saved';
    } catch (err) {
      if (err instanceof SaveSkipped) return 'failed';
      if (err instanceof RemoteChanged) {
        // Drive a changé et rien n'a été saisi ici : sa version s'affiche, sans question.
        if (engine.showDrive({ revision: err.meta.headRevisionId, content: err.raw, savedAt: err.meta.modifiedTime }))
          return 'nothing';
        openConflict(
          {
            kind: 'conflict',
            fileId,
            headRevision: err.meta.headRevisionId,
            headIs: 'remote',
            source: { fileId },
            remoteRaw: err.raw,
            remoteSavedAt: err.meta.modifiedTime,
          },
          data,
        );
        return 'failed';
      }
      if (err instanceof ConcurrentWriteError) {
        onConcurrentWrite(fileId, data, err, stamp);
        return 'failed';
      }
      if (handleSyncFailure(err, fileId, data) === 'notfound') return recoverMissingFile(fileId, data);
      return 'failed';
    } finally {
      dispatch({ type: 'saving', value: false });
    }
  };

  // Sauvegarde automatique programmée (voir useAutoSave) : annulée par un envoi immédiat ou une déconnexion.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancelScheduled = () => clearTimeout(timer);
  const scheduleSave = (delayMs: number) => {
    cancelScheduled();
    timer = setTimeout(() => {
      void saveNow();
    }, delayMs);
  };

  /**
   * « Envoyer puis se déconnecter » : écrit tout de suite ce qui n'est pas encore sur Drive
   * (avec contrôle de révision). Renvoie true si Drive est à jour. Une copie locale qui attend
   * le choix de l'utilisateur (bandeau « sauvegarde locale ») n'est jamais envoyée ainsi : false.
   */
  const flushPendingChanges = async (): Promise<boolean> => {
    if (status().localBackup) return false;
    cancelScheduled();
    const result = await saveNow();
    return result !== 'failed' && !engine.hasLocalEdits();
  };

  return { saveNow, scheduleSave, cancelScheduled, flushPendingChanges };
};
