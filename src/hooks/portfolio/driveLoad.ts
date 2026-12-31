// Chargement : fichier Drive, copie hors ligne affichée en attendant le réseau, copies locales
// jamais envoyées proposées (quarantaine) et mode démo.
import { clockDate } from '../../lib/clock';
import { lsGet, lsGetJSON } from '../../lib/storage';
import { canonicalize, emptyData, isFromNewerApp } from '../../lib/schema';
import { withWriteStamp } from '../../lib/writeStamp';
import { createConfigFile, findConfigFiles, getFileMeta, listBackups, readConfigFile, type FileMeta } from '../../services/googleDriveService';
import { BACKUP_KEY, DUPLICATE_DISMISSED_KEY, PENDING_KEY } from './keys';
import { browserOnline, canonicalWithoutView, classifySyncError, duplicateKey, failureOf, type StoredSnapshot } from './syncShared';
import {
  findDeviceTrace, hasAccounts, heldCopies, holdUnavailableCopies, newestUnsyncedCopy, releaseHeldCopies, type OfflineStore, type PendingStore, type StoredCopies,
} from './localCopies';
import { classifySyncFailure } from '../../lib/syncErrors';
import { SessionClosed } from '../../lib/sync/engine';
import { setAsideVersion } from '../../services/setAsideVersions';
import type { FileProblem, MissingFileStore, ReplaceTarget } from './missingFile';
import type { SyncConflicts } from './syncConflicts';
import type { SyncContext } from './syncContext';

interface LoadDeps extends SyncContext {
  pending: PendingStore;
  offlineStore: OfflineStore;
  conflicts: SyncConflicts;
  /** Fichier introuvable alors que l'appareil garde des données : le choix s'affiche par là. */
  missingFile: MissingFileStore;
}

/** Les vieux fichiers portaient la clé Gemini ; elle reste désormais sur l'appareil. */
const hasLegacyGeminiKey = (raw: unknown): boolean => {
  const config = raw && typeof raw === 'object' && 'config' in raw ? raw.config : null;
  return !!config && typeof config === 'object' && 'geminiApiKey' in config && !!config.geminiApiKey;
};

export const createDriveLoad = ({ engine, ui, retries, docState, pending, offlineStore, makeStamp, conflicts, missingFile }: LoadDeps) => {
  const { currentData, setLastView } = docState;
  const { dispatch } = ui;
  const { setConflict, openConflict } = conflicts;
  const { scheduleRetry, resetRetry, cancelRetry, failSync } = retries;
  /** Écran sur lequel ces données ont été quittées. */
  const reopenView = (raw: unknown) => {
    const view = raw && typeof raw === 'object' && 'lastView' in raw ? raw.lastView : undefined;
    if (typeof view === 'string' && view) setLastView(view);
  };

  /**
   * Copies locales jamais envoyées qui diffèrent de Drive : la plus récente est proposée
   * (bannière « sauvegarde locale ») et gardée en quarantaine (voir newestUnsyncedCopy).
   * Une copie illisible pour l'instant est mise à l'abri AVANT que le miroir (activé juste après)
   * ne puisse la réécrire ; une copie de l'abri redevenue lisible en sort (voir releaseHeldCopies).
   */
  const proposeUnsynced = async (fileId: string, reference: string, candidates: StoredSnapshot[], storedCopies: StoredCopies, clearSynced: boolean, driveHasAccounts: boolean) => {
    const gen = engine.session;
    const { newest, unreadable, held } = await newestUnsyncedCopy(fileId, reference, candidates, storedCopies, clearSynced, driveHasAccounts);
    if (gen !== engine.session) return; // déconnexion entre-temps : rien à écrire
    if (unreadable.length > 0) {
      const kept = holdUnavailableCopies(unreadable);
      console.warn('Copie locale jamais envoyée illisible', kept.map(u => ({ key: u.key, lost: u.lost })));
      ui.setUnreadableCopies(kept);
    }
    let newestKept = false;
    if (newest) {
      ui.setLocalBackup(newest);
      try { newestKept = await pending.replace({ ...newest, fileId }, fileId); } catch { /* reste proposée en mémoire */ }
    }
    if (held.length > 0 && gen === engine.session) await releaseHeldCopies(held, newest, newestKept);
  };

  /**
   * Hors ligne (ou Drive injoignable) au démarrage : affiche le dernier état confirmé sur Drive,
   * gardé chiffré sur l'appareil, au lieu d'attendre le réseau. Les saisies restent sur
   * l'appareil (miroir) ; rien n'est écrit sur Drive avant un vrai chargement, qui décide
   * ensuite (voir loadDriveData). Renvoie false s'il n'y a pas de copie utilisable.
   */
  const openOfflineCopy = async (gen: number, storedCopies: StoredCopies): Promise<boolean> => {
    if (engine.offline) return true;
    if (engine.loaded) return false; // des données de Drive sont déjà affichées
    const copy = await offlineStore.read();
    if (!copy) return false;
    // Saisies jamais envoyées : proposées comme au chargement normal, et mises en quarantaine
    // AVANT qu'une nouvelle saisie ne réécrive le miroir.
    await proposeUnsynced(copy.fileId, canonicalize(copy.data), [], storedCopies, false, hasAccounts(copy.data));
    if (gen !== engine.session || engine.loaded || engine.offline) return !!engine.offline;
    engine.showOffline(copy.fileId, copy.data, copy.revision);
    dispatch({ type: 'outdated', value: isFromNewerApp(copy.data) });
    reopenView(copy.data);
    ui.setOfflineDataAt(copy.savedAt);
    ui.setDataShown(true);
    return true;
  };

  /**
   * Premier de ces fichiers qui contient des comptes (celui que l'appareil connaissait d'abord), ou null. Un
   * fichier illisible est passé ; une panne, elle, interrompt le chargement (on ne conclut pas sans savoir).
   */
  const fileWithAccounts = async (files: { id: string }[], known: string | null): Promise<string | null> => {
    const ids = files.map(f => f.id).sort((a, b) => Number(b === known) - Number(a === known));
    for (const id of ids) {
      try {
        if (hasAccounts(await engine.live(readConfigFile(id)))) return id;
      } catch (err) {
        if (classifySyncFailure(failureOf(err)).reason !== 'malformed') throw err;
      }
    }
    return null;
  };

  /**
   * Charge le fichier Drive. Les modifications locales pas encore sur Drive (quarantaine,
   * miroir, et état affiché s'il diffère) sont comparées au fichier : la plus récente qui
   * en diffère est proposée (bannière « sauvegarde locale ») et gardée en quarantaine.
   * `keepUnsynced: false` seulement pour un abandon explicite des modifications locales.
   * `acceptEmpty` : l'utilisateur a choisi d'ouvrir le fichier vide trouvé sur Drive. `openFile` : le
   * fichier à ouvrir s'il est dans la liste, au lieu du plus récent.
   * Renvoie `true` si le fichier a bien été chargé (le verrou de l'appareil en dépend).
   *
   * Plusieurs fichiers de données sur Drive : le plus récemment modifié est ouvert, les
   * autres sont signalés (`duplicateFile`) et jamais modifiés sans le choix de l'utilisateur.
   *
   * Hors ligne : aucune attente, la copie hors ligne s'affiche (openOfflineCopy). Au chargement
   * suivant, les saisies faites sur cette copie restent affichées : si Drive n'a pas changé
   * entre-temps, la sauvegarde automatique les envoie (avec contrôle de révision) ; sinon
   * l'écran de choix entre les deux versions s'ouvre avant toute écriture.
   */
  const loadDriveData = async (opts?: { keepUnsynced?: boolean; startOffline?: boolean; acceptEmpty?: boolean; openFile?: string }): Promise<boolean> => {
    const keepUnsynced = opts?.keepUnsynced !== false;
    const gen = engine.session;
    const offline = engine.offline;
    // Relevé AVANT toute attente : le miroir peut être effacé dès que l'état affiché
    // redevient celui de Drive. (Les saisies faites sur la copie hors ligne sont traitées à part.)
    const inMemory: StoredSnapshot | null = keepUnsynced && !offline && engine.hasLocalEdits()
      ? { savedAt: clockDate().toISOString(), fileId: engine.drive.fileId ?? undefined, base: engine.baseRevision ?? undefined, data: currentData() }
      : null;
    // Copie hors ligne affichée ET modifiée ici : ses saisies ne sont nulle part ailleurs (relevé aussi avant toute attente).
    const shownOffline: StoredSnapshot | null = keepUnsynced && offline && engine.hasLocalEdits()
      ? { savedAt: clockDate().toISOString(), fileId: engine.drive.fileId ?? undefined, data: currentData() }
      : null;
    const storedCopies: StoredCopies = keepUnsynced ? [...[PENDING_KEY, BACKUP_KEY].map(key => [key, lsGet(key)] as const), ...heldCopies()] : [];
    cancelRetry();
    if (!browserOnline() || opts?.startOffline) {
      // Le navigateur se sait hors ligne (ou le jeton vient d'échouer faute de réseau,
      // `startOffline`) : rien à attendre. Le chargement reprend au retour du réseau
      // (événement `online`) ou au prochain essai programmé.
      dispatch({ type: 'load-failed', offline: true });
      if (!offline) await openOfflineCopy(gen, storedCopies);
      scheduleRetry(); // sans effet si le navigateur est hors ligne
      return false;
    }
    dispatch({ type: 'load-start' });
    setConflict(null);
    /**
     * Fichier inutilisable (introuvable, illisible, vide) : rien n'est ouvert, et l'utilisateur choisit
     * (MissingFileDialog). false si ni l'appareil ni Drive (copies mensuelles) ne gardent de trace de données.
     */
    const askWhatToOpen = async (problem: FileProblem, target: ReplaceTarget | null): Promise<boolean> => {
      const trace = await engine.live(findDeviceTrace(offlineStore, storedCopies, inMemory ?? shownOffline, engine.drive.fileId ?? offline?.fileId ?? null, target?.fileId ?? null));
      // Des copies mensuelles sur ce Drive : ce n'est pas un premier démarrage, même sur un appareil neuf.
      if (!trace.found && problem === 'missing' && (await engine.live(listBackups())).length === 0) return false;
      missingFile.show(problem, trace.newest, trace.unreadable, target);
      return true;
    };
    try {
      const files = await findConfigFiles();
      const head = files.find(f => f.id === opts?.openFile) ?? files[0];
      if (!head) {
        // Aucun fichier. Si cet appareil garde des données (copie hors ligne, copie jamais
        // envoyée, fichier déjà connu), c'est une DISPARITION (corbeille, accès retiré), pas un
        // premier démarrage : rien n'est créé (un fichier vide serait affiché puis recopié sur
        // la copie hors ligne) et rien n'est écrasé. L'utilisateur choisit (MissingFileDialog).
        if (await askWhatToOpen('missing', null)) {
          dispatch({ type: 'load-failed' });
          return false;
        }
      }
      const fileId = head?.id ?? await createConfigFile(withWriteStamp(emptyData(), makeStamp()));
      ui.setDriveFileId(fileId);
      const dismissed = lsGetJSON<string[]>(DUPLICATE_DISMISSED_KEY, []);
      ui.setOtherFiles(files.filter(f => f !== head && !dismissed.includes(duplicateKey(f))));
      // Révision lue AVANT le contenu (dans la liste, sinon par une lecture à part) : si une
      // écriture tombe entre les deux, la prochaine sauvegarde lèvera un conflit de trop,
      // jamais un écrasement. En cas d'échec on laisse `null` : la sauvegarde comparera
      // d'abord le contenu de Drive à celui-ci.
      let meta: FileMeta | null = head?.headRevisionId ? { headRevisionId: head.headRevisionId, modifiedTime: head.modifiedTime ?? null } : null;
      if (!meta) { try { meta = await getFileMeta(fileId); } catch { meta = null; } }
      let raw: unknown;
      try {
        raw = await readConfigFile(fileId);
        if (!raw) throw new Error('EMPTY_FILE');
      } catch (err) {
        // Contenu abîmé : réessayer ne le réparera pas, l'utilisateur choisit la version à remettre.
        if (classifySyncFailure(failureOf(err)).reason === 'malformed') await askWhatToOpen('damaged', { fileId, revision: meta?.headRevisionId ?? null });
        throw err;
      }
      if (gen !== engine.session) return false; // déconnexion entre-temps
      // Dernier état connu de cet appareil, sur le point d'être remplacé par ce fichier.
      const deviceCopy = opts?.acceptEmpty ? null : await engine.live(offlineStore.read());
      const otherFile = deviceCopy !== null && deviceCopy.fileId !== fileId && hasAccounts(deviceCopy.data);
      if (head && !opts?.acceptEmpty && !hasAccounts(raw) && deviceCopy?.fileId !== fileId) {
        // Sans aucun compte, et inconnu de cet appareil : peut-être créé par un appareil qui ne connaissait pas
        // l'ancien. L'ancien est toujours là : c'est lui qu'on ouvre, et le vide est signalé comme second fichier.
        const fuller = opts?.openFile ? null : await fileWithAccounts(files.filter(f => f !== head), otherFile ? deviceCopy.fileId : null);
        if (fuller) return await loadDriveData({ ...opts, openFile: fuller });
        // Sinon, cet appareil ou les copies mensuelles gardent peut-être de quoi le remplir : l'utilisateur choisit.
        if (otherFile || (await engine.live(listBackups())).length > 0) {
          await askWhatToOpen('empty', { fileId, revision: meta?.headRevisionId ?? null });
          dispatch({ type: 'load-failed' });
          return false;
        }
      }
      missingFile.clear();
      // Copie hors ligne modifiée ici (autre chose que l'écran affiché) : ces saisies restent.
      const local = offline ? currentData() : null;
      const offlineEdited = offline !== null && local !== null && canonicalWithoutView(local) !== offline.baseWithoutView;
      // Copie hors ligne d'un AUTRE fichier (reconnexion avec un autre compte Google, fichier
      // recréé) : ses saisies ne sont jamais proposées pour écraser celui-ci. Elles restent en
      // quarantaine, rattachées à leur fichier, et les données de Drive s'affichent.
      const keepLocal = offlineEdited && offline.fileId === fileId;
      if (offlineEdited && !keepLocal) {
        try { await pending.replace({ savedAt: clockDate().toISOString(), fileId: offline.fileId, data: local }, fileId); }
        catch { /* le miroir, rattaché au même fichier, reste en place */ }
        if (gen !== engine.session) return false;
      }
      // Copie d'un autre fichier, ou fichier vidé depuis : gardée 30 jours avant d'être remplacée. (Modifiée
      // ici, elle vient de partir en quarantaine avec ses saisies.)
      if (deviceCopy && !offlineEdited && (otherFile || (!hasAccounts(raw) && hasAccounts(deviceCopy.data)))) {
        try {
          await engine.live(setAsideVersion({
            reason: 'conflict', label: otherFile ? 'Copie de cet appareil, d\'un autre fichier Drive' : 'Copie de cet appareil avant que le fichier Drive soit vidé',
            savedAt: deviceCopy.savedAt, fileId, data: deviceCopy.data,
          }));
        } catch (err) {
          if (err instanceof SessionClosed) throw err;
          // Drive reste la référence : une copie impossible à garder n'empêche pas d'ouvrir le fichier.
          console.warn('Ancienne copie de l\'appareil non mise de côté', err);
        }
      }
      dispatch({ type: 'outdated', value: isFromNewerApp(raw) });
      const version = {
        fileId, revision: meta?.headRevisionId ?? null, content: raw, savedAt: meta?.modifiedTime ?? head?.modifiedTime ?? null,
        // Ancien fichier contenant encore la clé Gemini : une écriture la retire de Drive.
        ...(hasLegacyGeminiKey(raw) ? { canon: '' } : {}),
      };
      // Les saisies affichées, s'il y en a, sont relevées ci-dessus : à l'écran (`keepLocal`), en quarantaine
      // ou proposées juste après (`inMemory`).
      const diverges = local !== null && offline !== null && canonicalWithoutView(raw) !== offline.baseWithoutView;
      if (keepLocal) engine.adopt(version, { diverges });
      else { engine.showDrive(version, { kept: true, adoptLegacyGeminiKey: true }); reopenView(raw); }

      // Modifications locales qui n'ont jamais atteint Drive (sync bloquée avant fermeture) ?
      // Les deux copies sont lues : une vieille quarantaine ne cache plus un miroir plus récent.
      // Saisies hors ligne gardées à l'écran : leur miroir n'est pas une copie à proposer.
      const rawCanonical = canonicalize(raw);
      const candidates = inMemory && canonicalize(inMemory.data) !== rawCanonical ? [inMemory] : [];
      await proposeUnsynced(fileId, rawCanonical, candidates, keepLocal ? storedCopies.filter(([key]) => key !== BACKUP_KEY) : storedCopies, true, hasAccounts(raw));
      if (gen !== engine.session) return false;

      engine.markLoaded();
      ui.setOfflineDataAt(null);
      ui.setDataShown(true);
      ui.setLoadCount(n => n + 1);
      if (browserOnline()) dispatch({ type: 'online' });
      if (keepLocal && diverges) {
        // Drive a changé pendant que cet appareil était hors ligne : l'utilisateur choisit la
        // version à garder, rien n'est écrit avant. Sinon la sauvegarde automatique envoie les
        // saisies faites hors ligne, avec contrôle de révision.
        openConflict({
          kind: 'conflict', fileId, headRevision: meta?.headRevisionId ?? null, headIs: 'remote',
          source: { fileId }, remoteRaw: raw, remoteSavedAt: engine.drive.savedAt,
        }, local);
      }
      resetRetry();
      return true;
    } catch (error) {
      if (gen !== engine.session) return false;
      // Un chargement raté doit être VISIBLE (sinon indiscernable d'une perte totale), et
      // rien ne sera écrit sur Drive tant qu'un chargement n'a pas réussi.
      console.error('Erreur chargement', error);
      dispatch({ type: 'load-failed' });
      const kind = classifySyncError(error);
      if (kind === 'session') dispatch({ type: 'session-expired' });
      else if (kind === 'offline' && (engine.offline || await openOfflineCopy(gen, storedCopies))) {
        // Réseau ou Drive injoignable : la dernière copie connue reste affichée, nouvel essai
        // programmé (ou au retour du réseau).
        dispatch({ type: 'offline' });
        scheduleRetry();
      } else failSync(error);
      return false;
    } finally {
      dispatch({ type: 'load-end' });
    }
  };

  /** Mode démo (développement uniquement) : données fictives en mémoire, aucune écriture Drive. */
  const loadDemoData = (raw: unknown) => {
    engine.showDemo(raw);
    dispatch({ type: 'load-end' });
    ui.setDataShown(true);
  };

  return { loadDriveData, loadDemoData };
};
export type DriveLoad = ReturnType<typeof createDriveLoad>;
