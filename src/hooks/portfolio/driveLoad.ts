// Chargement : fichier Drive, copie hors ligne affichée en attendant le réseau, copies locales
// jamais envoyées proposées (quarantaine) et mode démo.
import { clockDate } from '../../lib/clock';
import { lsGet, lsGetJSON } from '../../lib/storage';
import { canonicalize, emptyData, isFromNewerApp } from '../../lib/schema';
import { withWriteStamp } from '../../lib/writeStamp';
import {
  connectedAccount,
  createConfigFile,
  findConfigFiles,
  getFileMeta,
  listBackups,
  readConfigFile,
  type FileMeta,
} from '../../services/googleDriveService';
import { BACKUP_KEY, DUPLICATE_DISMISSED_KEY, PENDING_KEY } from './keys';
import {
  browserOnline,
  canonicalWithoutView,
  classifySyncError,
  duplicateKey,
  failureOf,
  type StoredSnapshot,
} from './syncShared';
import {
  findDeviceTrace,
  hasAccounts,
  heldCopies,
  holdUnavailableCopies,
  isOtherAccount,
  newestUnsyncedCopy,
  releaseCopies,
  sameAccount,
  type Mirror,
  type OfflineStore,
  type PendingStore,
  type Session,
  type StoredCopies,
} from './localCopies';
import { classifySyncFailure } from '../../lib/syncErrors';
import { SessionClosed } from '../../lib/sync/engine';
import { setAsideVersion } from '../../services/setAsideVersions';
import { keepReadable, sweepCopies } from '../../services/copyStore';
import type { FileProblem, MissingFileStore, ReplaceTarget } from './missingFile';
import type { SyncConflicts } from './syncConflicts';
import type { SyncContext } from './syncContext';
import { ignore } from '../../lib/ignore';

interface LoadOptions {
  keepUnsynced?: boolean;
  startOffline?: boolean;
  acceptEmpty?: boolean;
  openFile?: string;
}

interface LoadDeps extends SyncContext {
  pending: PendingStore;
  offlineStore: OfflineStore;
  mirror: Mirror;
  conflicts: SyncConflicts;
  /** Fichier introuvable alors que l'appareil garde des données : le choix s'affiche par là. */
  missingFile: MissingFileStore;
}

/** Les vieux fichiers portaient la clé Gemini ; elle reste désormais sur l'appareil. */
const hasLegacyGeminiKey = (raw: unknown): boolean => {
  const config = raw && typeof raw === 'object' && 'config' in raw ? raw.config : null;
  return !!config && typeof config === 'object' && 'geminiApiKey' in config && !!config.geminiApiKey;
};

export const createDriveLoad = ({
  engine,
  ui,
  retries,
  docState,
  pending,
  offlineStore,
  mirror,
  makeStamp,
  conflicts,
  missingFile,
}: LoadDeps) => {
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
   * ne puisse la réécrire ; une copie plus ancienne que celle proposée est mise de côté (voir releaseCopies).
   */
  const proposeUnsynced = async (
    fileId: string,
    reference: string,
    candidates: StoredSnapshot[],
    storedCopies: StoredCopies,
    clearSynced: boolean,
    driveHasAccounts: boolean,
    opened: Session,
  ) => {
    const gen = engine.session;
    const { newest, unreadable, waiting, examined } = await newestUnsyncedCopy(
      fileId,
      reference,
      candidates,
      storedCopies,
      clearSynced,
      driveHasAccounts,
      opened,
    );
    if (gen !== engine.session) return; // déconnexion entre-temps : rien à écrire
    if (unreadable.length > 0) {
      const kept = holdUnavailableCopies(unreadable);
      console.warn(
        'Copie locale jamais envoyée illisible',
        kept.map(u => ({ key: u.key, lost: u.lost })),
      );
      ui.setUnreadableCopies(kept);
    }
    let newestKept = false;
    if (newest) {
      ui.setLocalBackup(newest);
      try {
        newestKept = await pending.replace({ ...newest, fileId, account: opened.account ?? newest.account }, fileId);
      } catch (e) {
        ignore('reste proposée en mémoire')(e);
      }
    }
    if (gen !== engine.session) return;
    const stay = await releaseCopies(waiting, newest, newestKept, fileId);
    if (gen !== engine.session) return;
    // Tout ce qui a été examiné est à l'abri ailleurs, ou déjà sur Drive : le miroir peut reprendre sa place.
    examined.filter(stored => !stay.has(stored)).forEach(stored => mirror.examined(stored));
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
    await proposeUnsynced(copy.fileId, canonicalize(copy.data), [], storedCopies, false, hasAccounts(copy.data), {
      account: copy.account ?? null,
      files: null,
    });
    if (gen !== engine.session || engine.loaded || engine.offline) return !!engine.offline;
    engine.showOffline(copy.fileId, copy.data, copy.revision, copy.account);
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
  const load = async (opts?: LoadOptions): Promise<boolean> => {
    const keepUnsynced = opts?.keepUnsynced !== false;
    const gen = engine.session;
    const offline = engine.offline;
    // Fichier et compte de ce qui est affiché, avant que ce chargement n'aboutisse.
    const openedBefore = () => ({
      fileId: engine.drive.fileId ?? undefined,
      account: engine.drive.account ?? undefined,
    });
    // Saisies affichées, absentes de Drive, lues au moment de s'en servir : on peut saisir pendant l'attente de
    // Drive. (Celles faites sur la copie hors ligne sont traitées à part.)
    const editsInMemory = (): StoredSnapshot | null =>
      keepUnsynced && !offline && engine.hasUserEdits()
        ? {
            savedAt: clockDate().toISOString(),
            ...openedBefore(),
            base: engine.baseRevision ?? undefined,
            data: currentData(),
          }
        : null;
    // Copie hors ligne affichée ET modifiée ici : ses saisies ne sont nulle part ailleurs (relevé aussi avant toute attente).
    const shownOffline: StoredSnapshot | null =
      keepUnsynced && offline && engine.hasLocalEdits()
        ? { savedAt: clockDate().toISOString(), ...openedBefore(), data: currentData() }
        : null;
    const storedCopies: StoredCopies = keepUnsynced
      ? [...[PENDING_KEY, BACKUP_KEY].map(key => [key, lsGet(key)] as const), ...heldCopies()]
      : [];
    const release = keepReadable(storedCopies.map(([, stored]) => stored));
    cancelRetry();
    if (!browserOnline() || opts?.startOffline) {
      // Le navigateur se sait hors ligne (ou le jeton vient d'échouer faute de réseau,
      // `startOffline`) : rien à attendre. Le chargement reprend au retour du réseau
      // (événement `online`) ou au prochain essai programmé.
      dispatch({ type: 'load-failed', offline: true });
      try {
        if (!offline) await openOfflineCopy(gen, storedCopies);
      } finally {
        release();
      }
      scheduleRetry(); // sans effet si le navigateur est hors ligne
      return false;
    }
    dispatch({ type: 'load-start' });
    setConflict(null);
    /**
     * Fichier inutilisable (introuvable, illisible, vide) : rien n'est ouvert, et l'utilisateur choisit
     * (MissingFileDialog). false si ni l'appareil ni Drive (copies mensuelles) ne gardent de trace de données.
     */
    const askWhatToOpen = async (
      problem: FileProblem,
      target: ReplaceTarget | null,
      opened: Session,
    ): Promise<boolean> => {
      const trace = await engine.live(
        findDeviceTrace(
          offlineStore,
          storedCopies,
          editsInMemory() ?? shownOffline,
          openedBefore(),
          target?.fileId ?? null,
          opened,
        ),
      );
      // Des copies mensuelles sur ce Drive : ce n'est pas un premier démarrage, même sur un appareil neuf.
      if (!trace.found && problem === 'missing' && (await engine.live(listBackups())).length === 0) return false;
      missingFile.show(problem, trace.newest, trace.unreadable, target);
      return true;
    };
    try {
      // Demandé en même temps que la liste : aucune attente de plus. Compte inconnu (null) : on continue sans.
      const [files, account] = await engine.live(Promise.all([findConfigFiles(), connectedAccount()]));
      const opened: Session = { account, files: files.map(f => f.id) };
      const head = files.find(f => f.id === opts?.openFile) ?? files[0];
      if (!head) {
        // Aucun fichier. Si cet appareil garde des données (copie hors ligne, copie jamais
        // envoyée, fichier déjà connu), c'est une DISPARITION (corbeille, accès retiré), pas un
        // premier démarrage : rien n'est créé (un fichier vide serait affiché puis recopié sur
        // la copie hors ligne) et rien n'est écrasé. L'utilisateur choisit (MissingFileDialog).
        if (await askWhatToOpen('missing', null, opened)) {
          dispatch({ type: 'load-failed' });
          return false;
        }
      }
      const fileId = head?.id ?? (await createConfigFile(withWriteStamp(emptyData(), makeStamp())));
      ui.setDriveFileId(fileId);
      const dismissed = lsGetJSON<string[]>(DUPLICATE_DISMISSED_KEY, []);
      ui.setOtherFiles(files.filter(f => f !== head && !dismissed.includes(duplicateKey(f))));
      // Révision lue AVANT le contenu (dans la liste, sinon par une lecture à part) : si une
      // écriture tombe entre les deux, la prochaine sauvegarde lèvera un conflit de trop,
      // jamais un écrasement. En cas d'échec on laisse `null` : la sauvegarde comparera
      // d'abord le contenu de Drive à celui-ci.
      let meta: FileMeta | null = head?.headRevisionId
        ? { headRevisionId: head.headRevisionId, modifiedTime: head.modifiedTime ?? null }
        : null;
      if (!meta) {
        try {
          meta = await getFileMeta(fileId);
        } catch (e) {
          meta = ignore('date du fichier inconnue : le contenu fait foi', null)(e);
        }
      }
      let raw: unknown;
      try {
        raw = await readConfigFile(fileId);
        if (!raw) throw new Error('EMPTY_FILE');
      } catch (err) {
        // Contenu abîmé : réessayer ne le réparera pas, l'utilisateur choisit la version à remettre.
        if (classifySyncFailure(failureOf(err)).reason === 'malformed')
          await askWhatToOpen('damaged', { fileId, revision: meta?.headRevisionId ?? null }, opened);
        throw err;
      }
      if (gen !== engine.session) return false; // déconnexion entre-temps
      // Dernier état connu de cet appareil, sur le point d'être remplacé par ce fichier.
      const deviceCopy = opts?.acceptEmpty ? null : await engine.live(offlineStore.read());
      const foreign = deviceCopy !== null && deviceCopy.fileId !== fileId && isOtherAccount(deviceCopy, opened);
      const otherFile = deviceCopy !== null && deviceCopy.fileId !== fileId && !foreign && hasAccounts(deviceCopy.data);
      if (head && !opts?.acceptEmpty && !hasAccounts(raw) && deviceCopy?.fileId !== fileId) {
        // Sans aucun compte, et inconnu de cet appareil : peut-être créé par un appareil qui ne connaissait pas
        // l'ancien. L'ancien est toujours là : c'est lui qu'on ouvre, et le vide est signalé comme second fichier.
        const fuller = opts?.openFile
          ? null
          : await fileWithAccounts(
              files.filter(f => f !== head),
              otherFile ? deviceCopy.fileId : null,
            );
        if (fuller) return await load({ ...opts, openFile: fuller });
        // Sinon, cet appareil ou les copies mensuelles gardent peut-être de quoi le remplir : l'utilisateur choisit.
        if (otherFile || (await engine.live(listBackups())).length > 0) {
          await askWhatToOpen('empty', { fileId, revision: meta?.headRevisionId ?? null }, opened);
          dispatch({ type: 'load-failed' });
          return false;
        }
      }
      missingFile.clear();
      // Copie hors ligne modifiée ici (autre chose que l'écran affiché) : ces saisies restent.
      const local = offline ? currentData() : null;
      const offlineEdited =
        offline !== null && local !== null && canonicalWithoutView(local) !== offline.baseWithoutView;
      // Copie hors ligne d'un AUTRE fichier : ses saisies restent en quarantaine, rattachées à leur
      // fichier, et les données de Drive s'affichent. Elles ne sont proposées ici que si c'est le même
      // compte Google et que leur fichier a disparu (voir newestUnsyncedCopy).
      const keepLocal = offlineEdited && offline.fileId === fileId;
      const unsent: StoredSnapshot[] = [];
      /** Saisies d'un document qui va quitter l'écran : proposées si elles vont à ce fichier, sinon gardées avec le leur. */
      const keepUnsent = async (snap: StoredSnapshot, belongsHere: boolean) => {
        if (belongsHere) {
          unsent.push(snap);
          return;
        }
        try {
          await engine.live(pending.replace(snap, fileId));
        } catch (err) {
          if (err instanceof SessionClosed) throw err;
          console.warn(
            "Saisies d'un autre fichier non mises en quarantaine : leur copie de secours reste en place",
            err,
          );
        }
      };
      if (offlineEdited && !keepLocal) {
        const snap = { savedAt: clockDate().toISOString(), ...openedBefore(), data: local };
        await keepUnsent(snap, sameAccount(snap, opened) && !files.some(f => f.id === offline.fileId));
      }
      // Copie d'un autre fichier, ou fichier vidé depuis : gardée 30 jours avant d'être remplacée. (Modifiée
      // ici, elle vient de partir en quarantaine avec ses saisies.)
      if (
        deviceCopy &&
        !offlineEdited &&
        (foreign || otherFile || (!hasAccounts(raw) && hasAccounts(deviceCopy.data)))
      ) {
        try {
          await engine.live(
            setAsideVersion({
              reason: 'conflict',
              label:
                foreign || otherFile
                  ? "Copie de cet appareil, d'un autre fichier Drive"
                  : 'Copie de cet appareil avant que le fichier Drive soit vidé',
              // D'un autre compte Google : visible seulement avec son propre fichier.
              savedAt: deviceCopy.savedAt,
              fileId: foreign ? deviceCopy.fileId : fileId,
              account: (foreign ? deviceCopy.account : account) ?? undefined,
              data: deviceCopy.data,
            }),
          );
        } catch (err) {
          if (err instanceof SessionClosed) throw err;
          // Drive reste la référence : une copie impossible à garder n'empêche pas d'ouvrir le fichier.
          console.warn("Ancienne copie de l'appareil non mise de côté", err);
        }
      }
      dispatch({ type: 'outdated', value: isFromNewerApp(raw) });
      const version = {
        fileId,
        account,
        revision: meta?.headRevisionId ?? null,
        content: raw,
        savedAt: meta?.modifiedTime ?? head?.modifiedTime ?? null,
        // Ancien fichier contenant encore la clé Gemini : une écriture la retire de Drive.
        ...(hasLegacyGeminiKey(raw) ? { canon: '' } : {}),
      };
      // Les saisies affichées, s'il y en a, sont relevées ci-dessus : à l'écran (`keepLocal`), en quarantaine
      // ou proposées juste après (`inMemory`).
      const inMemory = editsInMemory();
      if (inMemory)
        await keepUnsent(inMemory, !inMemory.fileId || inMemory.fileId === fileId || sameAccount(inMemory, opened));
      // Copie proposée pour le fichier d'avant : elle est en quarantaine avec lui, plus à l'écran.
      if (engine.drive.fileId !== null && engine.drive.fileId !== fileId) ui.setLocalBackup(null);
      const diverges = local !== null && offline !== null && canonicalWithoutView(raw) !== offline.baseWithoutView;
      if (keepLocal) engine.adopt(version, { diverges });
      else {
        engine.showDrive(version, { kept: true, adoptLegacyGeminiKey: true });
        reopenView(raw);
      }

      // Modifications locales qui n'ont jamais atteint Drive (sync bloquée avant fermeture) ?
      // Les deux copies sont lues : une vieille quarantaine ne cache plus un miroir plus récent.
      // Saisies hors ligne gardées à l'écran : leur miroir n'est pas une copie à proposer.
      const rawCanonical = canonicalize(raw);
      const candidates = unsent.filter(snap => canonicalize(snap.data) !== rawCanonical);
      await proposeUnsynced(
        fileId,
        rawCanonical,
        candidates,
        keepLocal ? storedCopies.filter(([key]) => key !== BACKUP_KEY) : storedCopies,
        true,
        hasAccounts(raw),
        opened,
      );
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
        openConflict(
          {
            kind: 'conflict',
            fileId,
            headRevision: meta?.headRevisionId ?? null,
            headIs: 'remote',
            source: { fileId },
            remoteRaw: raw,
            remoteSavedAt: engine.drive.savedAt,
          },
          local,
        );
      }
      resetRetry();
      void sweepCopies();
      return true;
    } catch (error) {
      if (gen !== engine.session) return false;
      // Un chargement raté doit être VISIBLE (sinon indiscernable d'une perte totale), et
      // rien ne sera écrit sur Drive tant qu'un chargement n'a pas réussi.
      console.error('Erreur chargement', error);
      dispatch({ type: 'load-failed' });
      const kind = classifySyncError(error);
      if (kind === 'session') dispatch({ type: 'session-expired' });
      else if (kind === 'offline' && (engine.offline || (await openOfflineCopy(gen, storedCopies)))) {
        // Réseau ou Drive injoignable : la dernière copie connue reste affichée, nouvel essai
        // programmé (ou au retour du réseau).
        dispatch({ type: 'offline' });
        scheduleRetry();
      } else failSync(error);
      return false;
    } finally {
      release();
      dispatch({ type: 'load-end' });
    }
  };

  // Un seul chargement à la fois : deux chargements croisés (le réseau revient pendant que la copie hors ligne
  // s'ouvre) se fiaient chacun à l'état d'avant l'autre, et le dernier fini effaçait les saisies faites entre-temps.
  let running: { session: number; done: Promise<boolean> } | null = null;
  const loadDriveData = (opts?: LoadOptions): Promise<boolean> => {
    const session = engine.session;
    const next = () => (session === engine.session ? load(opts) : Promise.resolve(false));
    // Un chargement d'une session fermée n'applique plus rien : inutile de l'attendre.
    const mine = { session, done: running?.session === session ? running.done.then(next, next) : next() };
    running = mine;
    const finished = () => {
      if (running === mine) running = null;
    };
    mine.done.then(finished, finished);
    return mine.done;
  };

  /** Mode démo (développement uniquement) : données fictives en mémoire, aucune écriture Drive. */
  const loadDemoData = (raw: unknown) => {
    engine.showDemo(raw);
    dispatch({ type: 'load-end' });
    ui.setDataShown(true);
  };

  return { loadDriveData, loadDemoData };
};
