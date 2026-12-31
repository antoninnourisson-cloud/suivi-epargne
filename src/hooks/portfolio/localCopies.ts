// Copies locales chiffrées (voir localVault) et rangées par copyStore, sans React : quarantaine (une seule place),
// miroir des saisies pas encore sur Drive, copie hors ligne du dernier état connu de Drive,
// abri des copies illisibles pour l'instant.
// Le moteur de synchronisation (syncController) en crée une instance par montage.
import { clockDate } from '../../lib/clock';
import { localMonthKey } from '../../lib/dates';
import { lsGet, lsGetJSON, lsSet } from '../../lib/storage';
import { canonicalize } from '../../lib/schema';
import { sealJSON, openJSON } from '../../services/localVault';
import { dropCopy, forgetCopy, writeCopy } from '../../services/copyStore';
import { setAsideVersion, listSetAside, storeUnsent } from '../../services/setAsideVersions';
import type { GlobalAppData } from '../../types';
import { BACKUP_KEY, HELD_KEY, OFFLINE_KEY, PENDING_KEY } from './keys';
import { DIVERGED_BASE, withoutMonthPoints } from '../../lib/sync/engine';
import type { OfflineCopy, StoredSnapshot } from './syncShared';
import { ignore } from '../../lib/ignore';

/** Erreur de localVault quand le stockage protégé (IndexedDB) est indisponible pour l'instant. */
const isVaultUnavailable = (err: unknown) => err instanceof Error && err.message === 'VAULT_UNAVAILABLE';

// ---------------------------------------------------------------------------
// À qui est cette copie ?
// ---------------------------------------------------------------------------
/** Session en cours : compte Google (empreinte, ou null si inconnu) et fichiers de données qu'il a sur Drive (null : Drive n'a pas été consulté). */
export interface Session {
  account: string | null;
  files: readonly string[] | null;
}
type Tagged = { fileId?: string; account?: string };

/** Copie d'un autre compte Google que celui de la session, de façon certaine. */
export const isOtherAccount = (copy: Tagged, session: Session): boolean =>
  !!copy.account && !!session.account && copy.account !== session.account;
/** Copie du compte Google de la session, de façon certaine. */
export const sameAccount = (copy: Tagged, session: Session): boolean =>
  !!copy.account && copy.account === session.account;
/**
 * - 'here' : elle va au fichier ouvert (`fileId`), ou à un fichier disparu du même compte ;
 * - 'elsewhere' : elle est d'un autre compte, ou d'un autre fichier toujours sur ce Drive. Ni proposée, ni signalée, ni effacée ;
 * - 'unknown' : d'un autre fichier, sans qu'on sache de quel compte, ou s'il existe toujours.
 */
const placeOf = (copy: Tagged, session: Session, fileId: string | null): 'here' | 'elsewhere' | 'unknown' => {
  if (copy.fileId && copy.fileId === fileId) return 'here';
  if (isOtherAccount(copy, session)) return 'elsewhere';
  if (!copy.fileId) return 'here'; // ancienne copie, d'avant que le fichier ne soit noté
  if (!sameAccount(copy, session) || !session.files) return 'unknown';
  return session.files.includes(copy.fileId) ? 'elsewhere' : 'here';
};

// ---------------------------------------------------------------------------
// Abri : copies jamais envoyées, illisibles pour l'instant
// ---------------------------------------------------------------------------
// Sans clé de chiffrement disponible, le miroir s'écrit en clair et la quarantaine ne peut pas
// relire ce qu'elle remplace : une copie chiffrée illisible « pour l'instant » serait donc
// écrasée à la première saisie, et perdue le jour où le stockage revient. Elle est d'abord
// déplacée ici, telle quelle (liste de copies chiffrées), puis relue à chaque chargement.

const isStringList = (v: unknown): v is string[] => Array.isArray(v) && v.every(s => typeof s === 'string');
/** Copies à l'abri (chiffrées, telles quelles). */
export const readHeldCopies = (): string[] => lsGetJSON<string[]>(HELD_KEY, [], isStringList);
/** Écrit la liste ; false si le stockage l'a refusée (plein, bloqué). */
const writeHeld = (list: string[]): boolean => {
  if (list.length === 0) {
    void dropCopy(HELD_KEY);
    return true;
  }
  const json = JSON.stringify(list);
  lsSet(HELD_KEY, json);
  return lsGet(HELD_KEY) === json;
};
/** Met une copie chiffrée à l'abri, telle quelle. false si le stockage l'a refusée. */
export const holdCopy = (stored: string): boolean => {
  const held = readHeldCopies();
  return held.includes(stored) || writeHeld([...held, stored]);
};
/** Copies à l'abri, à examiner au chargement avec les autres. */
export const heldCopies = (): StoredCopies => readHeldCopies().map(s => [HELD_KEY, s] as const);
/** Retire une copie examinée de sa place (une clé, ou l'abri), si elle y est encore. */
export const removeStoredCopy = (key: string, stored: string): void => {
  if (key === HELD_KEY) {
    const held = readHeldCopies();
    if (held.includes(stored) && writeHeld(held.filter(s => s !== stored))) forgetCopy(stored);
  } else if (lsGet(key) === stored) void dropCopy(key);
};
/**
 * « Se déconnecter sans envoyer » : les saisies pas encore sur Drive sont abandonnées, sauf celles d'un autre
 * compte Google, qui attendent le leur. Compte inconnu : tout part, tout de suite.
 */
export const discardUnsent = async (session: Session): Promise<void> => {
  for (const [key, stored] of [...[PENDING_KEY, BACKUP_KEY].map(k => [k, lsGet(k)] as const), ...heldCopies()]) {
    if (!stored) continue;
    if (session.account !== null) {
      const copy = await openJSON<Tagged | null>(stored).catch(
        ignore('illisible : aucun autre compte ne pourra la relire', null),
      );
      if (copy && isOtherAccount(copy, session)) continue;
    }
    removeStoredCopy(key, stored);
  }
};

/** Même copie : même fichier Drive et même contenu. */
const sameCopy = (a: { fileId?: string; data: unknown }, b: { fileId?: string; data: unknown }) =>
  (a.fileId ?? null) === (b.fileId ?? null) && canonicalize(a.data) === canonicalize(b.data);

/** Une copie sans aucun compte n'a rien à rendre à un fichier qui en a (écran vidé par une déconnexion, par exemple). */
export const hasAccounts = (data: unknown): boolean =>
  !!data && typeof data === 'object' && 'accounts' in data && Array.isArray(data.accounts) && data.accounts.length > 0;

/** Met de côté (30 jours, chiffrée) une copie jamais envoyée, sauf si elle y est déjà. Lève en cas d'échec. */
export const setAsideUnsent = async (snap: StoredSnapshot, stillWanted: () => boolean = () => true) => {
  const kept = await listSetAside(snap.fileId);
  if (kept.some(e => sameCopy(e, snap)) || !stillWanted()) return;
  const at =
    snap.savedAt && !Number.isNaN(Date.parse(snap.savedAt))
      ? ` (du ${new Date(snap.savedAt).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })})`
      : '';
  await setAsideVersion({
    reason: 'unsent',
    label: `Modifications jamais envoyées sur Drive${at}`,
    savedAt: snap.savedAt ?? null,
    fileId: snap.fileId,
    account: snap.account,
    data: snap.data,
  });
};

/**
 * Quarantaine (une seule place). Écritures et effacements passent l'un après l'autre (le
 * chiffrement est asynchrone). `sessionGen` change à chaque déconnexion : une opération
 * lancée avant n'écrit plus rien.
 */
export const createPendingStore = (sessionGen: () => number, account: () => string | null = () => null) => {
  let chain: Promise<unknown> = Promise.resolve();
  const pendingOp = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = chain.then(fn, fn);
    chain = next.catch(ignore("l'échec est rendu à celui qui a demandé l'écriture"));
    return next;
  };
  /**
   * Contenu actuel de la quarantaine (`snap` null s'il est illisible ; `unavailable` : illisible
   * seulement pour l'instant, faute de stockage protégé).
   */
  const read = async (): Promise<{ stored: string; snap: StoredSnapshot | null; unavailable?: boolean } | null> => {
    const stored = lsGet(PENDING_KEY);
    if (!stored) return null;
    try {
      const snap = await openJSON<StoredSnapshot>(stored);
      return { stored, snap: snap && typeof snap === 'object' && snap.data ? snap : null };
    } catch (err) {
      return { stored, snap: null, unavailable: isVaultUnavailable(err) };
    }
  };
  /**
   * Écrit `snap` dans la quarantaine. Une autre copie qui s'y trouve (autres données, ou autre
   * fichier Drive) n'est jamais écrasée sans avoir d'abord été mise de côté (« Versions mises
   * de côté », 30 jours). Exception : une copie d'un AUTRE fichier que celui ouvert
   * (`openFileId`) reste en quarantaine, seul endroit d'où elle sera proposée à son fichier ;
   * c'est alors la nouvelle copie, celle du fichier ouvert, qui est mise de côté (visible tout
   * de suite). Si la mise de côté échoue, la copie la plus récente gagne.
   */
  const replace = (snap: StoredSnapshot, openFileId: string | null): Promise<boolean> => {
    const gen = sessionGen();
    return pendingOp(async () => {
      const sealed = await sealJSON(snap);
      const current = await read();
      const prev = current?.snap ?? null;
      if (gen !== sessionGen()) return false; // déconnexion entre-temps
      // Copie illisible pour l'instant : mise à l'abri telle quelle avant d'être remplacée.
      if (current?.unavailable && lsGet(PENDING_KEY) === current.stored) holdCopy(current.stored);
      if (prev && !sameCopy(prev, snap)) {
        const keepPrev = !!prev.fileId && prev.fileId !== openFileId && snap.fileId === openFileId;
        try {
          await setAsideUnsent(keepPrev ? snap : prev, () => gen === sessionGen());
          if (keepPrev) return true;
        } catch (err) {
          console.warn('Copie jamais envoyée non mise de côté', err);
        }
        if (gen !== sessionGen()) return false;
      }
      return (
        (await storeUnsent(PENDING_KEY, sealed, {
          stillWanted: () => gen === sessionGen(),
          // Un autre onglet a pu y ranger la sienne depuis la lecture : mise à l'abri, jamais écrasée.
          mayReplace: there => there === current?.stored || holdCopy(there),
        })) !== null
      );
    });
  };
  /** Efface la quarantaine si elle contient encore `data` : une autre copie, elle, y reste. */
  const dropIf = (data: unknown): Promise<void> =>
    pendingOp(async () => {
      const prev = await read();
      if (!prev?.snap || canonicalize(prev.snap.data) !== canonicalize(data)) return;
      if (lsGet(PENDING_KEY) === prev.stored) await dropCopy(PENDING_KEY);
    });
  /**
   * Copie chiffrée d'une version qui n'est pas en tête de Drive, gardée jusqu'au choix de l'utilisateur.
   * Si l'app est fermée avant, elle sera comparée à Drive, jamais remise d'office par-dessus.
   */
  const keep = (fileId: string, data: unknown) => {
    replace(
      {
        savedAt: clockDate().toISOString(),
        fileId,
        account: account() ?? undefined,
        base: DIVERGED_BASE,
        data: data as GlobalAppData,
      },
      fileId,
    ).catch(ignore('reste en mémoire et dans le miroir'));
  };
  return { read, replace, dropIf, keep };
};
export type PendingStore = ReturnType<typeof createPendingStore>;

/**
 * Miroir local chiffré : seule la dernière demande est écrite (un chiffrement plus lent ne
 * remet jamais une version plus ancienne par-dessus), et seulement si Drive n'a pas rattrapé
 * entre-temps (`settled` : ce contenu canonique est sur Drive, ou rien de saisi n'y manque).
 *
 * Une seule place pour tous les onglets : celui-ci n'efface et ne remplace que ce qu'il y a mis lui-même,
 * ou ce qu'un chargement a déjà examiné. Le reste (saisie d'un autre onglet ou d'un autre fichier) est mis à
 * l'abri avant de céder la place. `report` : dit si la dernière saisie est gardée quelque part.
 */
export const createMirror = (
  from: () => { fileId: string | null; account?: string | null; base: string | null },
  settled: (canon: string) => boolean,
  report: (kept: boolean) => void = () => {},
) => {
  let seq = 0;
  let last: Promise<boolean> = Promise.resolve(false);
  // Dernière copie rangée par cet onglet. Le fichier ouvert a changé (autre compte Google) ? Elle n'est plus à lui.
  let mine: { stored: string; fileId: string | null } | null = null;
  const owned = (fileId: string | null): string | null =>
    mine && (mine.fileId === null || mine.fileId === fileId) ? mine.stored : null;
  return {
    /**
     * `canon` : forme canonique de `data`, si l'appelant la connaît déjà (sinon calculée une fois). Résout à
     * true quand ces données, ou de plus récentes, sont à l'abri : dans le miroir, ou déjà sur Drive.
     */
    write(data: GlobalAppData, canon?: string): Promise<boolean> {
      const request = ++seq;
      const { fileId, account, base } = from();
      // Sans fichier Drive (démo, session fermée), la copie serait proposée à n'importe quel compte.
      if (!fileId) {
        last = Promise.resolve(false);
        return last;
      }
      const snapshot: StoredSnapshot = {
        savedAt: clockDate().toISOString(),
        fileId,
        account: account ?? undefined,
        base: base ?? undefined,
        data,
      };
      let canonical = canon;
      const onDrive = () => settled((canonical ??= canonicalize(data)));
      const wanted = () => request === seq && !onDrive();
      const protect = async (): Promise<boolean> => {
        const sealed = await sealJSON(snapshot);
        if (wanted()) {
          // Stockage plein : la copie hors ligne, puis les versions mises de côté lui laissent la place.
          const stored = await storeUnsent(BACKUP_KEY, sealed, {
            stillWanted: wanted,
            // `fileId` relevé à la demande : une déconnexion ferme le fichier pendant cette écriture, sa copie reste la nôtre.
            mayReplace: there => there === owned(fileId) || holdCopy(there),
          });
          if (stored !== null) {
            // Notre copie précédente, si un autre onglet l'avait mise à l'abri : dépassée.
            const before = owned(fileId);
            if (before !== null && before !== stored) removeStoredCopy(HELD_KEY, before);
            mine = { stored, fileId };
            return true;
          }
        }
        return onDrive();
      };
      const answer = (kept: boolean): boolean | Promise<boolean> => {
        if (request !== seq) return last; // remplacée par une demande plus récente (ou annulée) : c'est elle qui répond
        report(kept);
        return kept;
      };
      last = protect().then(answer, err => {
        console.warn('Copie des saisies impossible', err);
        return answer(false);
      });
      return last;
    },
    /** Une copie en cours de chiffrement ne doit plus rien écrire. */
    cancel() {
      seq += 1;
      last = Promise.resolve(false);
    },
    /** Plus rien à garder (Drive a tout, ou l'utilisateur a choisi l'autre version) : la copie de cet onglet est effacée. */
    clear() {
      seq += 1;
      last = Promise.resolve(true);
      const stored = owned(from().fileId);
      if (stored !== null) removeStoredCopy(lsGet(BACKUP_KEY) === stored ? BACKUP_KEY : HELD_KEY, stored);
      mine = null;
      report(true);
    },
    /** Cette copie, trouvée à l'ouverture, vient d'être examinée (proposée, ou déjà sur Drive) : sa place peut être reprise. */
    examined(stored: string) {
      if (lsGet(BACKUP_KEY) === stored) mine = { stored, fileId: from().fileId };
    },
  };
};
export type Mirror = ReturnType<typeof createMirror>;

/** Copie hors ligne : seule la dernière demande est écrite, et jamais après une déconnexion. */
export const createOfflineStore = (sessionGen: () => number) => {
  let seq = 0;
  return {
    remember(fileId: string, data: unknown, revision: string | null, account: string | null = null) {
      const mine = ++seq;
      const gen = sessionGen();
      const copy: OfflineCopy = {
        savedAt: clockDate().toISOString(),
        fileId,
        account: account ?? undefined,
        revision: revision ?? undefined,
        data,
      };
      const wanted = () => mine === seq && gen === sessionGen();
      sealJSON(copy, { encryptedOnly: true })
        .then(async sealed => {
          if (wanted()) await writeCopy(OFFLINE_KEY, sealed, { stillWanted: wanted });
        })
        .catch(ignore("pas de copie hors ligne : l'app attendra le réseau"));
    },
    /** Oublie la copie (une copie en cours de chiffrement n'écrit plus rien). */
    forget() {
      seq += 1;
      void dropCopy(OFFLINE_KEY);
    },
    /** Copie utilisable, ou null (absente, illisible ou incomplète). */
    async read(): Promise<OfflineCopy | null> {
      const stored = lsGet(OFFLINE_KEY);
      if (!stored) return null;
      let copy: OfflineCopy;
      try {
        copy = await openJSON<OfflineCopy>(stored);
      } catch (e) {
        return ignore('illisible : comme sans copie hors ligne', null)(e);
      }
      if (
        !copy ||
        typeof copy.fileId !== 'string' ||
        typeof copy.savedAt !== 'string' ||
        !copy.data ||
        typeof copy.data !== 'object'
      )
        return null;
      return copy;
    },
  };
};
export type OfflineStore = ReturnType<typeof createOfflineStore>;

/** Copies stockées à examiner : clé et contenu (chiffré) relevé avant toute attente. */
export type StoredCopies = (readonly [string, string | null])[];

/**
 * Copie locale jamais envoyée qui n'a pas pu être relue. `lost` : définitivement (la clé de
 * l'appareil a changé ou la copie est abîmée) ; sinon, le stockage protégé du navigateur est
 * indisponible pour l'instant (la copie est mise à l'abri et sera relue plus tard).
 */
export interface UnreadableCopy {
  key: string;
  stored: string;
  lost: boolean;
}

/** Copie du miroir ou de l'abri, lisible, différente de Drive et qui va au fichier ouvert. */
interface WaitingCopy {
  key: string;
  stored: string;
  snap: StoredSnapshot;
}

/**
 * Copies locales jamais envoyées (quarantaine, miroir, abri) qui diffèrent de `reference`
 * (contenu canonique de Drive) : renvoie la plus récente, `candidates` compris. `clearSynced` :
 * une copie identique à Drive est effacée (elle y est déjà). Une copie d'un autre compte, ou d'un autre
 * fichier, n'est ni proposée, ni effacée (voir `placeOf`) ; celle d'un fichier disparu du même compte est proposée.
 * Une copie sans aucun compte n'est pas proposée quand Drive en a (`driveHasAccounts`) : la restaurer
 * viderait le fichier. Une copie illisible n'est pas ignorée en silence : elle est renvoyée dans `unreadable`,
 * pour que l'utilisateur le sache (des modifications jamais envoyées existent, mais ne
 * peuvent pas être proposées). `waiting` : copies du miroir et de l'abri, à ranger ensuite (voir releaseCopies).
 */
export const newestUnsyncedCopy = async (
  fileId: string,
  reference: string,
  candidates: StoredSnapshot[],
  storedCopies: StoredCopies,
  clearSynced: boolean,
  driveHasAccounts: boolean,
  session: Session = { account: null, files: [] },
): Promise<{
  newest: StoredSnapshot | null;
  unreadable: UnreadableCopy[];
  waiting: WaitingCopy[];
  /** Copies de ce fichier, lues ou définitivement perdues. */ examined: string[];
}> => {
  const found = [...candidates];
  const unreadable: UnreadableCopy[] = [];
  const waiting: WaitingCopy[] = [];
  const examined: string[] = [];
  const month = localMonthKey(clockDate());
  let referenceWithoutPoints: string | undefined;
  // Le point du mois, ajouté par l'app, n'est pas une saisie : une copie qui n'a que cela de plus n'a rien à rendre.
  const onDrive = (canon: string) =>
    canon === reference ||
    withoutMonthPoints(canon, month) === (referenceWithoutPoints ??= withoutMonthPoints(reference, month));
  for (const [key, stored] of storedCopies) {
    if (!stored) continue;
    let snap: StoredSnapshot;
    try {
      snap = await openJSON<StoredSnapshot>(stored);
      if (!snap || typeof snap !== 'object' || !snap.data) throw new Error('COPY_DAMAGED');
    } catch (err) {
      // Sa place a été reprise entre-temps (autre onglet) : ce n'est pas une copie perdue.
      if (key !== HELD_KEY && lsGet(key) !== stored) continue;
      const lost = !isVaultUnavailable(err);
      if (lost) examined.push(stored); // rien à en tirer : sa place peut être reprise
      unreadable.push({ key, stored, lost });
      continue;
    }
    if (placeOf(snap, session, fileId) !== 'here') continue;
    examined.push(stored);
    if (onDrive(canonicalize(snap.data))) {
      if (clearSynced) removeStoredCopy(key, stored); // déjà sur Drive
      continue;
    }
    if (driveHasAccounts && !hasAccounts(snap.data)) {
      if (clearSynced) removeStoredCopy(key, stored);
      continue;
    }
    found.push(snap);
    if (key !== PENDING_KEY) waiting.push({ key, stored, snap }); // la quarantaine range elle-même ce qu'elle remplace
  }
  const newest = found.reduce<StoredSnapshot | null>(
    (best, s) => (!best || (s.savedAt || '') > (best.savedAt || '') ? s : best),
    null,
  );
  return { newest, unreadable, waiting, examined };
};

/**
 * Copies illisibles pour l'instant (stockage protégé indisponible) encore à leur place : mises
 * à l'abri AVANT que le miroir ou la quarantaine ne les réécrivent. Renvoie les copies avec leur
 * nouvelle place. Si le stockage refuse (plein), la copie reste où elle est.
 */
export const holdUnavailableCopies = (copies: UnreadableCopy[]): UnreadableCopy[] =>
  copies.map(c => {
    if (c.lost || c.key === HELD_KEY || lsGet(c.key) !== c.stored || !holdCopy(c.stored)) return c;
    void dropCopy(c.key);
    return { ...c, key: HELD_KEY };
  });

/**
 * Copies du miroir et de l'abri qui vont au fichier ouvert : la plus récente de toutes (`newest`) est passée en
 * quarantaine par l'appelant (`newestKept` : écrite) et proposée ; les autres, si elles disent autre chose, sont
 * mises de côté (« Versions mises de côté », 30 jours). Elles quittent alors l'abri ; en cas d'échec, elles
 * restent où elles sont et seront relues au prochain chargement. Rend celles qui doivent rester.
 */
export const releaseCopies = async (
  waiting: WaitingCopy[],
  newest: StoredSnapshot | null,
  newestKept: boolean,
  fileId: string,
): Promise<Set<string>> => {
  const stay = new Set<string>();
  const said = newest ? canonicalize(newest.data) : null;
  for (const { key, stored, snap } of waiting) {
    if (snap === newest) {
      if (!newestKept) {
        stay.add(stored);
        continue;
      }
    } else if (canonicalize(snap.data) !== said) {
      // Rattachée au fichier ouvert : le sien a pu disparaître, elle ne serait plus jamais montrée.
      try {
        await setAsideUnsent({ ...snap, fileId });
      } catch (err) {
        console.warn('Copie jamais envoyée non mise de côté', err);
        stay.add(stored);
        continue;
      }
    }
    if (key === HELD_KEY) removeStoredCopy(HELD_KEY, stored);
  }
  return stay;
};

/** « Compris » : les copies définitivement illisibles encore en place sont effacées (plus rien à en tirer). */
export const dropLostCopies = (copies: UnreadableCopy[]): void => {
  for (const c of copies) if (c.lost) removeStoredCopy(c.key, c.stored);
};

/**
 * Ce que l'appareil garde de vos données quand le fichier Drive est introuvable : `found` dit
 * s'il en reste une trace (copie hors ligne, copie jamais envoyée, identifiant de fichier déjà
 * connu), `newest` la copie lisible la plus récente (saisies jamais envoyées comprises), et
 * `unreadable` qu'une copie existe mais ne peut pas être relue. Rien n'est écrit ni effacé ici.
 * `shown` : état affiché (copie hors ligne modifiée ici), relevé avant toute attente.
 * `replacing` : fichier illisible ou vide qu'une copie remplacerait.
 * Une copie d'un autre compte Google n'est ni proposée, ni signalée, et reste à sa place. Compte inconnu : si aucun
 * fichier n'existe, elle est proposée (rien ne serait écrasé) ; sinon seulement si c'est celle que la copie hors
 * ligne désigne (oubliée à chaque connexion : elle est du compte ouvert).
 */
interface DeviceTrace {
  found: boolean;
  newest: StoredSnapshot | null;
  unreadable: boolean;
}
export const findDeviceTrace = async (
  offlineStore: OfflineStore,
  storedCopies: StoredCopies,
  shown: StoredSnapshot | null,
  known: Tagged,
  replacing: string | null,
  session: Session,
): Promise<DeviceTrace> => {
  const offlineRaw = lsGet(OFFLINE_KEY);
  let found = !!known.fileId && !isOtherAccount(known, session);
  let unreadable = false;
  const offline = await offlineStore.read();
  const candidates: StoredSnapshot[] = [];
  const consider = (s: StoredSnapshot) => {
    const place = placeOf(s, session, replacing);
    if (place !== 'elsewhere') found = true;
    if (place === 'here' || (place === 'unknown' && (replacing === null || s.fileId === offline?.fileId)))
      candidates.push(s);
  };
  if (shown) consider(shown);
  if (offline)
    consider({
      savedAt: offline.savedAt,
      fileId: offline.fileId,
      account: offline.account,
      data: offline.data as GlobalAppData,
    });
  else if (offlineRaw) found = unreadable = true;
  for (const [, stored] of storedCopies) {
    if (!stored) continue;
    try {
      const snap = await openJSON<StoredSnapshot>(stored);
      if (!snap || typeof snap !== 'object' || !snap.data || typeof snap.data !== 'object')
        throw new Error('COPY_DAMAGED');
      consider(snap);
    } catch {
      found = unreadable = true;
    } // à qui elle est, on ne sait pas : on ne conclut pas « rien »
  }
  // Une copie avec des comptes passe avant une copie vide, même plus récente.
  const useful = candidates.some(s => hasAccounts(s.data)) ? candidates.filter(s => hasAccounts(s.data)) : candidates;
  const newest = useful.reduce<StoredSnapshot | null>(
    (best, s) => (!best || (s.savedAt || '') > (best.savedAt || '') ? s : best),
    null,
  );
  return { found, newest, unreadable };
};
