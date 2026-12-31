// Petite base IndexedDB à un seul magasin, clé → valeur. Pour ce qui ne tient pas dans localStorage
// (environ 5 Mo pour toute l'app). Tout échec est une promesse rejetée : à l'appelant de dire ce qu'il perd.
import { ignore } from './ignore';

/**
 * Au-delà, le navigateur ne répondra plus (base verrouillée par une autre page, onglet gelé en pleine
 * écriture) : c'est un échec, pas une attente de plus. Large : une très grosse copie, sur un téléphone lent.
 */
export const IDB_SILENCE_MS = 10_000;

const answered = <T>(work: Promise<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('IDB_SILENT')), IDB_SILENCE_MS);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });

export const createKeyValueDb = (name: string, store: string) => {
  let opening: Promise<IDBDatabase> | null = null;
  const forget = () => {
    opening = null;
  };
  const connect = (): Promise<IDBDatabase> => {
    if (!opening) {
      opening = new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open(name, 1);
        req.onupgradeneeded = () => {
          req.result.createObjectStore(store);
        };
        req.onsuccess = () => {
          const db = req.result;
          // Fermée par le navigateur, ou une autre page la met à jour : rouverte au prochain besoin.
          db.onclose = forget;
          db.onversionchange = () => {
            db.close();
            forget();
          };
          resolve(db);
        };
        req.onerror = () => reject(req.error);
        req.onblocked = () => reject(new Error('IDB_BLOCKED'));
      });
      opening.catch(forget); // échec passager : un nouvel essai au prochain appel
    }
    return opening;
  };
  const transact = async <T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => () => T): Promise<T> => {
    const db = await connect();
    return new Promise((resolve, reject) => {
      let tx: IDBTransaction;
      try {
        tx = db.transaction(store, mode);
      } catch (err) {
        forget();
        reject(err);
        return;
      } // connexion perdue
      const result = work(tx.objectStore(store));
      tx.oncomplete = () => resolve(result());
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('IDB_ABORTED'));
    });
  };
  /**
   * `work` lance ses demandes et rend de quoi lire leur résultat. Résout quand la transaction est vraiment
   * terminée (donc écrite), pas seulement demandée.
   */
  const run = async <T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => () => T): Promise<T> => {
    try {
      return await answered(transact(mode, work));
    } catch (err) {
      if (err instanceof Error && err.message === 'IDB_SILENT') forget(); // une connexion neuve au prochain appel
      throw err;
    }
  };
  return {
    /** Referme la base ; elle se rouvre au prochain besoin. */
    close: () => {
      void opening?.then(db => db.close()).catch(ignore('jamais ouverte : rien à refermer'));
      forget();
    },
    get: (key: string): Promise<unknown> =>
      run<unknown>('readonly', s => {
        const r = s.get(key);
        return () => r.result;
      }),
    put: (key: string, value: unknown): Promise<void> =>
      run('readwrite', s => {
        s.put(value, key);
        return () => {};
      }),
    remove: (key: string): Promise<void> =>
      run('readwrite', s => {
        s.delete(key);
        return () => {};
      }),
    /**
     * Valeur déjà rangée là, sinon celle-ci : lue et écrite dans UNE transaction. Deux onglets qui le demandent
     * en même temps passent l'un après l'autre, et reçoivent la même valeur.
     */
    getOrPut: (key: string, value: unknown): Promise<unknown> =>
      run<unknown>('readwrite', s => {
        let kept = value;
        const r = s.get(key);
        r.onsuccess = () => {
          if (r.result) kept = r.result;
          else s.put(value, key);
        };
        return () => kept;
      }),
    /** Toutes les clés. */
    keys: (): Promise<string[]> =>
      run('readonly', s => {
        const r = s.getAllKeys();
        return () => r.result.filter((k): k is string => typeof k === 'string');
      }),
  };
};
