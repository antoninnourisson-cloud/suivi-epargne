// Rangement des copies chiffrées de l'appareil (copie hors ligne, saisies pas encore envoyées, versions
// mises de côté). `localStorage` n'offre qu'environ 5 Mo pour toute l'app : au-delà de quelques milliers de
// mouvements, la copie hors ligne l'occupait en entier et la saisie, elle, n'était plus gardée nulle part.
//
// Une petite copie reste dans `localStorage`, exactement comme avant : une version précédente de l'app la relit.
// Une grosse copie (ou une petite qui n'y tient plus) va dans IndexedDB, et sa place dans `localStorage`
// ne garde qu'un renvoi vers elle. Le reste de l'app compare et efface ces places sans avoir à le savoir.
import { clockMs } from '../lib/clock';
import { createKeyValueDb } from '../lib/idb';
import { lsDel, lsGet } from '../lib/storage';
import { storageKey } from '../lib/storageKeys';
import { ignore } from '../lib/ignore';

/** Au-delà, IndexedDB. Trois copies de cette taille tiennent encore à l'aise dans `localStorage`. */
export const INLINE_MAX_CHARS = 1_000_000;
const REFERENCE = 'idb1:';
/** Copie sans renvoi, plus vieille que cela : reste d'une écriture interrompue (et non en cours dans un autre onglet). */
const STRAY_AFTER_MS = 60_000;
/** Toutes les places qui peuvent porter un renvoi (`held` : une liste). */
const PLACES = (['backup', 'pending', 'held', 'offlineCopy', 'setAside'] as const).map(storageKey);

const db = createKeyValueDb('pecule-copies', 'copies');
const idOf = (reference: string) => reference.slice(REFERENCE.length);
const isReference = (stored: string) => stored.startsWith(REFERENCE);
const isReferenced = (reference: string) => PLACES.some(place => lsGet(place)?.includes(reference));

/** Efface d'IndexedDB la copie que cette valeur désignait, si plus aucune place n'y renvoie. */
const discard = async (stored: string | null): Promise<void> => {
  if (!stored || !isReference(stored) || isReferenced(stored)) return;
  try {
    await db.remove(idOf(stored));
  } catch (e) {
    ignore('restera chiffrée et sans renvoi : reprise par sweepCopies')(e);
  }
};

// Copies qu'un chargement en cours doit pouvoir lire jusqu'au bout, même si leur place est reprise entre-temps.
const kept = new Map<string, Promise<string>>();

const fetchContent = async (reference: string): Promise<string> => {
  let entry: unknown;
  // Même erreur que sans clé de chiffrement : la copie existe, elle est illisible pour l'instant.
  try {
    entry = await db.get(idOf(reference));
  } catch (err) {
    throw new Error('VAULT_UNAVAILABLE', { cause: err });
  }
  if (!entry || typeof entry !== 'object' || !('sealed' in entry) || typeof entry.sealed !== 'string')
    throw new Error('COPY_GONE');
  return entry.sealed;
};

/** Contenu chiffré d'une valeur rangée : elle-même, ou ce à quoi elle renvoie. Lève `VAULT_UNAVAILABLE` ou `COPY_GONE`. */
export const readContent = (stored: string): Promise<string> =>
  isReference(stored) ? (kept.get(stored) ?? fetchContent(stored)) : Promise.resolve(stored);

/**
 * Commence tout de suite la lecture de ces copies et garde leur contenu : une saisie peut reprendre leur place
 * pendant que le chargement attend Drive. Rend la fonction qui les laisse partir.
 */
export const keepReadable = (stored: (string | null)[]): (() => void) => {
  const mine = stored.filter((s): s is string => s !== null && isReference(s) && !kept.has(s));
  for (const reference of mine) {
    const content = fetchContent(reference);
    content.catch(ignore('dit par celui qui la lira'));
    kept.set(reference, content);
  }
  return () => {
    for (const reference of mine) kept.delete(reference);
  };
};

const setPlace = (key: string, value: string): boolean => {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (e) {
    return ignore('plein ou bloqué', false)(e);
  }
};

export interface WriteOptions {
  /** Relu juste avant de prendre la place : une copie plus récente a pu être demandée pendant l'écriture. */
  stillWanted?: () => boolean;
  /** Ce qui occupe la place peut-il partir ? Sinon rien n'est remplacé, et l'écriture échoue. */
  mayReplace?: (current: string) => boolean;
}
/**
 * Range une copie chiffrée à sa place. L'ancienne n'est remplacée qu'une fois la nouvelle écrite. Rend la valeur
 * rangée, ou null si l'appareil l'a refusée ou si elle n'est plus voulue.
 */
export const writeCopy = async (
  key: string,
  sealed: string,
  { stillWanted = () => true, mayReplace = () => true }: WriteOptions = {},
): Promise<string | null> => {
  const take = (value: string): boolean => {
    const current = lsGet(key);
    if (current !== null && !mayReplace(current)) return false;
    if (!setPlace(key, value)) return false;
    void discard(current);
    return true;
  };
  const small = sealed.length <= INLINE_MAX_CHARS;
  if (small && take(sealed)) return sealed;
  const id = crypto.randomUUID();
  const reference = `${REFERENCE}${id}`;
  try {
    await db.put(id, { at: clockMs(), sealed });
  } catch {
    // IndexedDB pleine ou bloquée : une grosse copie prend ce qui reste de localStorage, plutôt que rien.
    return !small && stillWanted() && take(sealed) ? sealed : null;
  }
  if (stillWanted() && take(reference)) return reference;
  void discard(reference);
  return null;
};

/** Vide une place tout de suite, puis ce à quoi elle renvoyait (attendu seulement par qui a besoin de la place). */
export const dropCopy = async (key: string): Promise<void> => {
  const stored = lsGet(key);
  lsDel(key);
  await discard(stored);
};

/** Une valeur vient de quitter sa place sans passer par `dropCopy` (liste réécrite) : son contenu n'a plus lieu d'être. */
export const forgetCopy = (stored: string): void => {
  void discard(stored);
};

/** Copies d'IndexedDB sans renvoi (app arrêtée au milieu d'une écriture) : effacées. */
export const sweepCopies = async (): Promise<void> => {
  try {
    for (const id of await db.keys()) {
      if (isReferenced(`${REFERENCE}${id}`)) continue;
      const entry = await db.get(id);
      const at = entry && typeof entry === 'object' && 'at' in entry && typeof entry.at === 'number' ? entry.at : 0;
      if (Math.abs(clockMs() - at) > STRAY_AFTER_MS && !isReferenced(`${REFERENCE}${id}`)) await db.remove(id);
    }
  } catch (e) {
    ignore("IndexedDB indisponible : il n'y a rien à balayer, ou ce sera pour la prochaine fois")(e);
  }
};
