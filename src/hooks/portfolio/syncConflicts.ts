// Conflits entre deux versions (choix de l'utilisateur, mise de côté), doublons de fichiers et
// copies locales jamais envoyées, proposées à la restauration.
import { lsGetJSON, lsSetJSON } from '../../lib/storage';
import { canonicalize, isFromNewerApp } from '../../lib/schema';
import { readWriteStamp, stampDevice } from '../../lib/writeStamp';
import { setAsideVersion } from '../../services/setAsideVersions';
import { fetchRevisionContent, getFileMeta, readConfigFile } from '../../services/googleDriveService';
import { DUPLICATE_DISMISSED_KEY } from './keys';
import {
  canonicalDoc,
  classifySyncError,
  duplicateKey,
  type ConflictChoice,
  type ConflictCtx,
  type ConflictInit,
  type ConflictResolution,
  type LocalBackupOutcome,
} from './syncShared';
import { DIVERGED_BASE, SessionClosed } from '../../lib/sync/engine';
import { dropLostCopies, setAsideUnsent, type Mirror, type PendingStore, type UnreadableCopy } from './localCopies';
import type { SyncContext } from './syncContext';

interface ConflictDeps extends SyncContext {
  pending: PendingStore;
  mirror: Mirror;
  /** Voir syncController : true une fois l'état affiché sur Drive ou dans le miroir. */
  secureShown: () => Promise<boolean>;
}

export const createSyncConflicts = ({
  engine,
  ui,
  retries,
  docState,
  status,
  otherFiles,
  localEditedAt,
  pending,
  mirror,
  secureShown,
}: ConflictDeps) => {
  const { currentData, docRef } = docState;
  const { dispatch } = ui;

  // Conflit ouvert : lu par le code asynchrone, et montré par React (setConflictState), toujours ensemble.
  let open: ConflictCtx | null = null;
  const current = (): ConflictCtx | null => open;
  const setConflict = (c: ConflictCtx | null) => {
    open = c;
    ui.setConflictState(c);
  };
  const conflictOpen = () => open?.kind === 'conflict';

  // --- CONFLITS ---
  /** La version de Drive relue pour ce conflit devient la référence : la prochaine écriture part d'elle. */
  const adoptRemote = (c: ConflictCtx) =>
    engine.adopt({ fileId: c.fileId, revision: c.headRevision, content: c.remoteRaw, savedAt: c.remoteSavedAt });

  /** Efface de la quarantaine une copie qui est ailleurs. Au pire (stockage bloqué), elle sera proposée de nouveau. */
  const dropNow = (data: unknown) =>
    pending.dropIf(data).catch(err => {
      console.warn('Copie en quarantaine non effacée', err);
    });
  /** Même chose pour une copie devenue l'état affiché : seulement une fois celui-ci à l'abri. */
  const dropOnceSecured = async (data: unknown) => {
    if (await secureShown()) await dropNow(data);
  };

  /**
   * Les deux versions sont en fait identiques (même écriture faite des deux côtés, ou
   * annulée) : pas de choix à demander. Renvoie true si le conflit a été refermé.
   */
  const settleIfSame = (c: ConflictCtx): boolean => {
    if (c.kind !== 'conflict' || c.remoteStatus !== 'ready') return false;
    const remote = canonicalize(c.remoteRaw);
    if (remote === canonicalDoc(docRef.current)) {
      if (c.headIs === 'remote') adoptRemote(c);
      setConflict(null);
      return true;
    }
    // Notre propre écriture, arrivée sur Drive alors que la réponse s'est perdue (réseau
    // coupé pendant l'envoi) : la tête de Drive est exactement une version que cet appareil a
    // envoyée depuis la même révision de référence, donc un ancêtre de l'état affiché. Ce
    // n'est pas un autre appareil : elle devient la référence, et la sauvegarde auto envoie
    // la suite, avec contrôle de révision (comme « Garder la version de cet appareil »).
    const ownWrite =
      c.headIs === 'remote' &&
      !!c.headRevision &&
      !c.source.revisionId &&
      c.source.fileId === c.fileId &&
      c.fileId === engine.drive.fileId &&
      engine.wroteItself(remote);
    if (ownWrite) {
      adoptRemote(c);
      if (c.offDrive !== undefined) void dropOnceSecured(c.offDrive);
      setConflict(null);
      // Le document n'a pas changé : on relance la sauvegarde auto explicitement.
      ui.setRetryTick(t => t + 1);
      return true;
    }
    return false;
  };

  /** Relit l'autre version (tête du fichier, ou révision précise après une course d'écriture). */
  const loadConflictRemote = async () => {
    const start = current();
    if (!start) return;
    const c = { ...start, remoteStatus: 'loading' as const };
    setConflict(c);
    try {
      const { source } = c;
      const loaded = await engine.exclusive(async () => {
        if (source.revisionId) return { raw: await fetchRevisionContent(source.fileId, source.revisionId), meta: null };
        const meta = await getFileMeta(source.fileId);
        return { raw: await readConfigFile(source.fileId), meta };
      });
      if (current() !== c) return; // résolu ou remplacé entre-temps
      if (!loaded.raw) throw new Error('EMPTY_FILE');
      // Date de Drive seulement : la signature, elle, peut être périmée (voir lib/writeStamp).
      const ready: ConflictCtx = {
        ...c,
        remoteRaw: loaded.raw,
        remoteStatus: 'ready',
        remoteSavedAt: loaded.meta?.modifiedTime ?? c.remoteSavedAt,
        headRevision:
          loaded.meta && c.headIs === 'remote' && source.fileId === c.fileId
            ? loaded.meta.headRevisionId
            : c.headRevision,
      };
      if (!settleIfSame(ready)) setConflict(ready);
    } catch (err) {
      if (current() !== c) return;
      console.error("Autre version illisible pour l'instant", err);
      if (classifySyncError(err) === 'session') dispatch({ type: 'session-expired' });
      setConflict({ ...c, remoteStatus: 'error' });
    }
  };

  /**
   * Ouvre le choix entre deux versions. Rien n'est écrit tant que l'utilisateur n'a pas
   * choisi ; la version qui n'est pas en tête de Drive est gardée en quarantaine locale
   * chiffrée (proposée au prochain démarrage si l'app est fermée avant).
   */
  const openConflict = (init: ConflictInit, offDrive?: unknown) => {
    const c: ConflictCtx = {
      ...init,
      offDrive,
      localSavedAt: init.localSavedAt ?? localEditedAt(),
      remoteStatus: init.remoteRaw === undefined ? 'loading' : 'ready',
    };
    if (offDrive !== undefined) pending.keep(init.fileId, offDrive);
    if (settleIfSame(c)) return;
    setConflict(c);
    if (c.remoteStatus === 'loading') void loadConflictRemote();
  };

  /**
   * Choix de l'utilisateur entre les deux versions. La version écartée est d'abord mise de
   * côté (30 jours, chiffrée) : si c'est impossible, rien ne change ('copy-failed'), sauf
   * `withoutCopy` (choix explicite). Jamais de choix à l'aveugle : l'autre version doit avoir
   * été relue ('unavailable' sinon), et une version d'une app plus récente n'est pas écrasée.
   */
  const resolveConflict = async (
    choice: ConflictChoice,
    opts?: { withoutCopy?: boolean },
  ): Promise<ConflictResolution> => {
    const c = current();
    if (!c) return 'done';
    if (c.remoteStatus !== 'ready') return 'unavailable';
    if (choice === 'local' && c.kind === 'conflict' && isFromNewerApp(c.remoteRaw)) return 'unavailable';
    const remoteStamp = readWriteStamp(c.remoteRaw);
    const remoteDevice = stampDevice(remoteStamp, c.remoteSavedAt);
    const duplicate = c.kind === 'duplicate';
    // « Garder le fichier ouvert » ne remplace rien : rien à mettre de côté.
    if (!(duplicate && choice === 'local')) {
      const entry =
        choice === 'local'
          ? {
              data: c.remoteRaw,
              savedAt: c.remoteSavedAt ?? remoteStamp?.at ?? null,
              label: `Version de Drive écartée${remoteDevice ? ` (${remoteDevice})` : ''}`,
            }
          : {
              data: currentData(),
              savedAt: c.localSavedAt,
              label: duplicate ? "Fichier ouvert remplacé par l'autre fichier" : 'Version de cet appareil écartée',
            };
      try {
        await setAsideVersion({
          reason: 'conflict',
          label: entry.label,
          savedAt: entry.savedAt,
          fileId: c.fileId,
          account: engine.drive.account ?? undefined,
          data: entry.data,
        });
      } catch (err) {
        console.warn('Version écartée non mise de côté', err);
        if (!opts?.withoutCopy) return 'copy-failed';
      }
    }
    if (current() !== c) return 'unavailable'; // autre conflit entre-temps : nouveau choix
    const dismissThisDuplicate = () => {
      const other = otherFiles().find(f => f.id === c.source.fileId);
      if (other)
        lsSetJSON(
          DUPLICATE_DISMISSED_KEY,
          [...lsGetJSON<string[]>(DUPLICATE_DISMISSED_KEY, []), duplicateKey(other)].slice(-20),
        );
      ui.setOtherFiles(prev => prev.filter(f => f.id !== c.source.fileId));
    };
    if (choice === 'local') {
      if (duplicate) dismissThisDuplicate();
      else {
        if (c.headIs === 'remote') {
          // La sauvegarde auto réécrit notre version par-dessus la tête relue, avec contrôle.
          adoptRemote(c);
        }
        // La quarantaine ne perd que la copie de CE conflit (une copie locale proposée y reste).
        if (c.offDrive !== undefined) void dropOnceSecured(c.offDrive);
      }
    } else {
      // Abandon explicite des modifications de cet appareil (mises de côté ci-dessus).
      mirror.clear();
      if (c.offDrive !== undefined) void dropNow(c.offDrive);
      if (!duplicate && c.headIs === 'remote') adoptRemote(c);
      // Sinon (course d'écriture, autre fichier) la sauvegarde auto écrit cette version en
      // tête du fichier ouvert, avec contrôle de révision.
      dispatch({ type: 'outdated', value: isFromNewerApp(c.remoteRaw) });
      engine.showChosen(c.remoteRaw);
      if (duplicate) dismissThisDuplicate();
    }
    setConflict(null);
    retries.clearSyncError();
    return 'done';
  };

  /** Compare le fichier ouvert à l'autre fichier de données trouvé sur Drive. */
  const compareDuplicate = () => {
    const other = otherFiles()[0];
    const { fileId, revision, savedAt } = engine.drive;
    if (!other || !fileId || current()) return;
    openConflict({
      kind: 'duplicate',
      fileId,
      headRevision: revision,
      headIs: 'local',
      source: { fileId: other.id },
      remoteRaw: undefined,
      remoteSavedAt: other.modifiedTime ?? null,
      localSavedAt: savedAt,
    });
  };
  /** Ferme la comparaison d'un doublon sans rien choisir (un vrai conflit, lui, reste ouvert). */
  const closeDuplicateComparison = () => {
    if (current()?.kind === 'duplicate') setConflict(null);
  };
  /** « Ignorer » le doublon : plus signalé tant qu'il n'est pas modifié. */
  const dismissDuplicate = () => {
    const other = otherFiles()[0];
    if (!other) return;
    lsSetJSON(
      DUPLICATE_DISMISSED_KEY,
      [...lsGetJSON<string[]>(DUPLICATE_DISMISSED_KEY, []), duplicateKey(other)].slice(-20),
    );
    ui.setOtherFiles(prev => prev.slice(1));
  };

  /**
   * « Restaurer cette sauvegarde ». Drive n'a pas bougé depuis ces saisies (ou on l'ignore : ancienne
   * copie) : elles remplacent l'état affiché, mis de côté d'abord, et cela s'annule. Drive a changé
   * depuis : l'écran de choix montre les deux versions, rien n'est écrit avant.
   */
  const restoreLocalBackup = async (): Promise<LocalBackupOutcome> => {
    const backup = status().localBackup;
    if (!backup) return { ok: false, why: 'closed' };
    if (conflictOpen()) return { ok: false, why: 'conflict-open' };
    const { fileId, revision, savedAt } = engine.drive;
    const changed = backup.base !== undefined && (backup.base === DIVERGED_BASE || backup.base !== engine.baseRevision);
    // Copie hors ligne affichée : l'autre version est sur Drive, impossible à comparer pour l'instant.
    if (changed && engine.offline) return { ok: false, why: 'offline-changed' };
    // Rien d'affiché qui ne soit déjà sur Drive : l'écran de choix gardera lui-même la version écartée.
    if (changed && fileId && !engine.hasLocalEdits()) {
      engine.markDiverged();
      engine.showChosen(backup.data);
    } else {
      try {
        const done = await engine.replace(backup.data, {
          reason: 'restore',
          label: "Vos données avant la reprise d'une sauvegarde de cet appareil",
        });
        if (!done.ok) return done;
        if (!changed || !fileId) {
          ui.setLocalBackup(prev => (prev === backup ? null : prev));
          await dropOnceSecured(backup.data);
          return { ok: true, undoId: done.undoId };
        }
        engine.markDiverged();
      } catch (err) {
        if (err instanceof SessionClosed) return { ok: false, why: 'closed' };
        throw err;
      }
    }
    ui.setLocalBackup(null);
    openConflict(
      {
        kind: 'conflict',
        fileId,
        headRevision: revision,
        headIs: 'remote',
        source: { fileId },
        remoteRaw: undefined,
        remoteSavedAt: savedAt,
        localSavedAt: backup.savedAt,
      },
      backup.data,
    );
    return { ok: true, compare: true };
  };
  /**
   * « Ignorer » : la copie part dans « Versions mises de côté » (30 jours), jamais à la poubelle. false si
   * c'est impossible : elle reste alors proposée, et sur l'appareil.
   */
  const dismissLocalBackup = async (): Promise<boolean> => {
    const backup = status().localBackup;
    if (!backup) return true;
    ui.setLocalBackup(null);
    const mine = engine.session;
    try {
      await setAsideUnsent(
        { ...backup, fileId: backup.fileId ?? engine.drive.fileId ?? undefined },
        () => mine === engine.session,
      );
    } catch (err) {
      console.warn('Copie ignorée non mise de côté', err);
      if (mine === engine.session) ui.setLocalBackup(backup);
      return false;
    }
    if (mine === engine.session) await dropNow(backup.data);
    return true;
  };

  /** « Compris » sur la bannière : les copies définitivement illisibles sont effacées. */
  const dismissUnreadableCopies = (copies: UnreadableCopy[]) => {
    dropLostCopies(copies);
    ui.setUnreadableCopies([]);
  };

  return {
    current,
    setConflict,
    conflictOpen,
    openConflict,
    loadConflictRemote,
    resolveConflict,
    compareDuplicate,
    closeDuplicateComparison,
    dismissDuplicate,
    restoreLocalBackup,
    dismissLocalBackup,
    dismissUnreadableCopies,
  };
};
export type SyncConflicts = ReturnType<typeof createSyncConflicts>;
