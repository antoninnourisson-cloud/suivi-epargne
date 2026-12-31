// Versions mises de côté : la version écartée lors d'un conflit entre appareils, l'état
// remplacé par une restauration ou un import, ou une copie jamais envoyée sur Drive qui a dû
// céder la quarantaine (une seule place) à une autre. Rien n'est donc jamais perdu par un choix :
// chaque version écartée reste récupérable pendant 30 jours sur cet appareil (Paramètres,
// Sauvegardes), chiffrée comme la copie locale (voir localVault), et rattachée au fichier
// Drive d'où elle vient (une reconnexion avec un autre compte Google ne la montre pas).
// « Se déconnecter » les efface (clearSetAside), comme la copie locale ; une session qui expire
// seule les garde (dropUnattachedSetAside). Elles passent après les
// saisies pas encore envoyées : si la place manque, les plus anciennes partent (storeUnsent).
import { clockMs } from '../lib/clock';
import { sealJSON, openJSON } from './localVault';
import { dropCopy, writeCopy, type WriteOptions } from './copyStore';
import { lsGet } from '../lib/storage';
import { storageKey } from '../lib/storageKeys';
import { ignore } from '../lib/ignore';

type SetAsideReason = 'conflict' | 'restore' | 'import' | 'recover' | 'unsent';

export interface SetAsideVersion {
  id: string;
  /** Date de mise de côté (ISO). */
  setAsideAt: string;
  reason: SetAsideReason;
  /** En clair : « Version de Drive écartée (téléphone Android) ». */
  label: string;
  /** Date d'enregistrement de cette version, si on la connaît. */
  savedAt?: string | null;
  fileId?: string;
  /** Empreinte du compte Google d'où elle vient, si on la connaît. */
  account?: string;
  data: unknown;
}

/**
 * Des versions existent mais ne peuvent pas être lues. `lost` : plus jamais (la clé de l'appareil a été
 * effacée) ; sinon, le stockage protégé du navigateur est indisponible pour l'instant.
 */
export class SetAsideUnreadable extends Error {
  lost: boolean;
  constructor(lost: boolean, cause: unknown) {
    super('SET_ASIDE_UNREADABLE', { cause });
    this.name = 'SetAsideUnreadable';
    this.lost = lost;
  }
}

const KEY = storageKey('setAside');
const OFFLINE_KEY = storageKey('offlineCopy');
const SET_ASIDE_DAYS = 30;
const SET_ASIDE_MAX = 6;
const DAY_MS = 86_400_000;

const isEntry = (v: unknown): v is SetAsideVersion => {
  const e = v as Partial<SetAsideVersion> | null;
  return (
    !!e &&
    typeof e.id === 'string' &&
    typeof e.setAsideAt === 'string' &&
    !Number.isNaN(Date.parse(e.setAsideAt)) &&
    typeof e.label === 'string'
  );
};

/** Garde les versions de moins de 30 jours, les plus récentes d'abord, au plus 6. */
export const pruneSetAside = (list: SetAsideVersion[], nowMs: number): SetAsideVersion[] =>
  list
    .filter(e => nowMs - Date.parse(e.setAsideAt) < SET_ASIDE_DAYS * DAY_MS)
    .sort((a, b) => b.setAsideAt.localeCompare(a.setAsideAt))
    .slice(0, SET_ASIDE_MAX);

// Une seule lecture-écriture à la fois dans cet onglet (le chiffrement est asynchrone).
let chain: Promise<unknown> = Promise.resolve();
const exclusive = <T>(fn: () => Promise<T>): Promise<T> => {
  const next = chain.then(fn, fn);
  chain = next.catch(ignore("l'échec est rendu à celui qui a demandé l'écriture"));
  return next;
};

/** Toutes les versions gardées. Lève si elles existent mais sont illisibles (jamais écrasées alors). */
const readAll = async (): Promise<SetAsideVersion[]> => {
  const stored = lsGet(KEY);
  if (!stored) return [];
  const value = await openJSON<unknown>(stored);
  return Array.isArray(value) ? value.filter(isEntry) : [];
};

/** Écrit la liste ; si la place manque, abandonne les plus anciennes. Renvoie ce qui a été gardé. */
const writeAll = async (list: SetAsideVersion[]): Promise<SetAsideVersion[]> => {
  if (list.length === 0) {
    await dropCopy(KEY);
    return [];
  }
  // Stockage plein : on retire la plus ancienne, et on réessaie.
  for (let kept = list; kept.length > 0; kept = kept.slice(0, -1)) {
    if ((await writeCopy(KEY, await sealJSON(kept))) !== null) return kept;
  }
  // Rien n'a pu être écrit : la liste déjà enregistrée reste telle quelle.
  return [];
};

/**
 * Met une version de côté. Renvoie son identifiant, ou lève si elle n'a pas pu être gardée
 * (stockage bloqué ou plein) : l'appelant ne doit alors rien remplacer sans le dire.
 */
export const setAsideVersion = (
  entry: Omit<SetAsideVersion, 'id' | 'setAsideAt'>,
  nowMs = clockMs(),
): Promise<string> =>
  exclusive(async () => {
    let existing: SetAsideVersion[];
    try {
      existing = await readAll();
    } catch {
      throw new Error('SET_ASIDE_UNREADABLE');
    }
    const id = crypto.randomUUID();
    const added: SetAsideVersion = { ...entry, id, setAsideAt: new Date(nowMs).toISOString() };
    const kept = await writeAll(pruneSetAside([added, ...existing], nowMs));
    if (!kept.some(e => e.id === id)) throw new Error('SET_ASIDE_FULL');
    return id;
  });

/**
 * Versions gardées pour ce fichier Drive (toutes si `fileId` est inconnu), les plus récentes d'abord.
 * Lève `SetAsideUnreadable` si des versions existent sans pouvoir être lues : ce n'est pas « aucune version ».
 */
export const listSetAside = async (fileId?: string | null, nowMs = clockMs()): Promise<SetAsideVersion[]> => {
  let all: SetAsideVersion[];
  try {
    all = await readAll();
  } catch (err) {
    throw new SetAsideUnreadable(!(err instanceof Error && err.message === 'VAULT_UNAVAILABLE'), err);
  }
  return pruneSetAside(all, nowMs).filter(e => !fileId || !e.fileId || e.fileId === fileId);
};

export const getSetAside = async (id: string): Promise<SetAsideVersion | null> => {
  try {
    return (await readAll()).find(e => e.id === id) ?? null;
  } catch (e) {
    return ignore('liste illisible : dit par le panneau des versions', null)(e);
  }
};

/**
 * Efface les versions mises de côté (déconnexion), après une mise de côté en cours, qui ne doit rien laisser
 * derrière elle. Celles d'un autre compte Google que celui qui se déconnecte (`account`) restent : elles
 * attendent le leur. Compte inconnu : tout part, tout de suite.
 */
export const clearSetAside = (account: string | null = null): Promise<void> => {
  if (account === null) void dropCopy(KEY);
  return exclusive(async () => {
    const all =
      account === null ? [] : await readAll().catch(ignore('illisibles : à qui elles sont, on ne sait pas', []));
    const others = all.filter(e => e.account && e.account !== account);
    if ((await writeAll(others)).length === 0) await dropCopy(KEY);
  });
};

/** Rattache une version à son fichier Drive, connu seulement après la mise de côté (fichier recréé). */
export const attachSetAside = (id: string, fileId: string): Promise<void> =>
  exclusive(async () => {
    await writeAll((await readAll()).map(e => (e.id === id ? { ...e, fileId } : e)));
  });

/**
 * Session expirée d'elle-même : les versions restent leurs 30 jours, chacune visible seulement avec son
 * fichier Drive. Celles qui n'en ont pas sont effacées : le prochain compte connecté les verrait.
 */
export const dropUnattachedSetAside = (): Promise<void> =>
  exclusive(async () => {
    let all: SetAsideVersion[];
    try {
      all = await readAll();
    } catch (e) {
      return ignore('illisibles : personne ne les verra')(e);
    }
    if (all.some(e => !e.fileId)) await writeAll(all.filter(e => e.fileId));
  });

/**
 * Libère la place des versions mises de côté le temps d'un essai. S'il réussit, les plus récentes reviennent,
 * autant qu'il en tient ; s'il échoue quand même, elles reviennent toutes : rien n'a été perdu pour rien.
 */
const inPlaceOfSetAside = (attempt: () => Promise<string | null>): Promise<string | null> =>
  exclusive(async () => {
    let all: SetAsideVersion[];
    try {
      all = await readAll();
    } catch (e) {
      return ignore('illisibles : jamais effacées', null)(e);
    }
    if (all.length === 0) return null;
    const newestFirst = [...all].sort((a, b) => b.setAsideAt.localeCompare(a.setAsideAt));
    await dropCopy(KEY);
    const stored = await attempt();
    await writeAll(stored === null ? newestFirst : newestFirst.slice(0, -1));
    return stored;
  });

/**
 * Range des saisies pas encore sur Drive (miroir, quarantaine) : ce que l'appareil a de plus précieux. Si la
 * place manque, la copie hors ligne part la première (elle se retélécharge), puis les versions mises de côté,
 * de la plus ancienne à la plus récente. Rend la valeur rangée, ou null si rien n'y a fait (à dire à
 * l'utilisateur) ou si une écriture plus récente a pris la suite (`stillWanted`).
 */
export const storeUnsent = async (key: string, sealed: string, options: WriteOptions = {}): Promise<string | null> => {
  const attempt = () => writeCopy(key, sealed, options);
  const done = (stored: string | null) => stored !== null || options.stillWanted?.() === false;
  let stored = await attempt();
  if (done(stored)) return stored;
  if (lsGet(OFFLINE_KEY) !== null) {
    await dropCopy(OFFLINE_KEY);
    stored = await attempt();
    if (done(stored)) return stored;
  }
  return inPlaceOfSetAside(attempt);
};

export const removeSetAside = (id: string): Promise<void> =>
  exclusive(async () => {
    let all: SetAsideVersion[];
    try {
      all = await readAll();
    } catch (e) {
      return ignore("liste illisible : rien n'est effacé")(e);
    }
    await writeAll(all.filter(e => e.id !== id));
  });
