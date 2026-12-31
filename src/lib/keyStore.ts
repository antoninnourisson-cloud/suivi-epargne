// Clés gardées sur l'appareil, dans IndexedDB : clé de session, clé des copies locales, clé de la sauvegarde
// de secours. Un seul accès, pour que les trois aient la même protection.
import { createKeyValueDb } from './idb';

/** La clé n'a pas pu être lue (base occupée, connexion perdue) : elle existe peut-être. */
export class KeyUnreadableError extends Error {
  constructor(cause?: unknown) {
    super('DEVICE_KEY_UNREADABLE', { cause });
    this.name = 'KeyUnreadableError';
  }
}

export const keyStorageAvailable = (): boolean => typeof indexedDB !== 'undefined' && !!globalThis.crypto?.subtle;

const ATTEMPTS = 2;

/** `isKey` contrôle ce qui sort de la base : une valeur d'une autre forme compte comme absente. */
export const createKeyStore = <T>(dbName: string, id: string, isKey: (value: unknown) => value is T) => {
  // Une clé se lit rarement : la base est refermée après chaque accès, rien n'empêche de l'effacer.
  const access = async <R>(work: (db: ReturnType<typeof createKeyValueDb>) => Promise<R>): Promise<R> => {
    const db = createKeyValueDb(dbName, 'keys');
    try {
      return await work(db);
    } finally {
      db.close();
    }
  };
  const valid = (value: unknown): T | null => (isKey(value) ? value : null);
  return {
    /**
     * Clé rangée, ou `null` s'il n'y en a pas. Lève KeyUnreadableError si la lecture échoue deux fois : ne
     * jamais prendre une panne pour « pas de clé », sinon une nouvelle clé écraserait la vraie.
     */
    read: async (): Promise<T | null> => {
      if (!keyStorageAvailable()) return null;
      let cause: unknown;
      for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
        try {
          return valid(await access(db => db.get(id)));
        } catch (e) {
          cause = e;
        }
      }
      throw new KeyUnreadableError(cause);
    },
    write: (key: T): Promise<void> => access(db => db.put(id, key)),
    /** Range cette clé, sauf si un autre onglet vient d'en ranger une : rend celle qui est gardée. */
    keepFirst: async (key: T): Promise<T | null> => valid(await access(db => db.getOrPut(id, key))),
    clear: async (): Promise<void> => {
      if (keyStorageAvailable()) await access(db => db.remove(id));
    },
  };
};
