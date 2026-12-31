// @vitest-environment jsdom
// Rangement des copies de l'appareil : petites dans localStorage comme avant, grosses dans IndexedDB
// (AUDIT-DATA-10). Rien n'est remplacé avant que la nouvelle copie ne soit écrite.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Store = typeof import('./copyStore');
/** Page neuve : la connexion à IndexedDB et les lectures en cours repartent de zéro, les données restent. */
const openPage = async (): Promise<Store> => {
  vi.resetModules();
  return import('./copyStore');
};
const KEY = 'suivi_epargne_backup';
const small = (n: number) => `petite-${n}`;
const big = (n: number) => `${n}-`.padEnd(1_000_001, 'x');
const blobs = (): Promise<string[]> =>
  new Promise((resolve, reject) => {
    const open = indexedDB.open('pecule-copies', 1);
    open.onupgradeneeded = () => {
      open.result.createObjectStore('copies');
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const all = open.result.transaction('copies').objectStore('copies').getAllKeys();
      all.onsuccess = () => {
        open.result.close();
        resolve(all.result.map(String));
      };
      all.onerror = () => reject(all.error);
    };
  });
const full = (refuses: (key: string, value: string) => boolean) => {
  const real = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
    if (refuses(k, v)) throw new DOMException('plein', 'QuotaExceededError');
    real.call(this, k, v);
  });
};

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('indexedDB', new IDBFactory());
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('rangement des copies', () => {
  it("petite copie : dans localStorage telle quelle, une version précédente de l'app la relit", async () => {
    const store = await openPage();
    expect(await store.writeCopy(KEY, small(1))).toBe(small(1));
    expect(localStorage.getItem(KEY)).toBe(small(1));
    expect(await store.readContent(small(1))).toBe(small(1));
  });

  it('grosse copie : un renvoi, relu après un rechargement de la page ; la précédente est effacée', async () => {
    const store = await openPage();
    const first = await store.writeCopy(KEY, big(1));
    expect(first).toMatch(/^idb1:/);
    const second = await store.writeCopy(KEY, big(2));
    expect(localStorage.getItem(KEY)).toBe(second);
    await vi.waitFor(async () => expect(await blobs()).toHaveLength(1));
    const later = await openPage();
    expect(await later.readContent(localStorage.getItem(KEY) ?? '')).toBe(big(2));
    await expect(later.readContent(first ?? '')).rejects.toThrow('COPY_GONE');
  });

  it("ancienne grosse copie restée dans localStorage : toujours lisible, déplacée à l'écriture suivante", async () => {
    localStorage.setItem(KEY, big(1));
    const store = await openPage();
    expect(await store.readContent(big(1))).toBe(big(1));
    await store.writeCopy(KEY, big(2));
    expect(localStorage.getItem(KEY)).toMatch(/^idb1:/);
  });

  it('localStorage plein : une petite copie passe dans IndexedDB', async () => {
    full((_k, v) => v.startsWith('petite'));
    const store = await openPage();
    const stored = await store.writeCopy(KEY, small(1));
    expect(await store.readContent(stored ?? '')).toBe(small(1));
  });

  it.each(['IndexedDB refuse aussi', 'même le renvoi ne tient plus'])(
    "%s : échec dit, l'ancienne copie reste",
    async which => {
      const store = await openPage();
      const before = await store.writeCopy(KEY, small(1));
      full((_k, v) => v !== small(1));
      if (which === 'IndexedDB refuse aussi')
        vi.stubGlobal('indexedDB', {
          open: () => {
            throw new Error('bloqué');
          },
        });
      expect(await store.writeCopy(KEY, small(2))).toBeNull();
      expect(localStorage.getItem(KEY)).toBe(before);
      vi.unstubAllGlobals();
    },
  );

  it("copie devenue inutile pendant l'écriture : elle ne prend pas la place, et ne laisse rien derrière elle", async () => {
    const store = await openPage();
    expect(await store.writeCopy(KEY, big(1), { stillWanted: () => false })).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
    await vi.waitFor(async () => expect(await blobs()).toHaveLength(0));
  });

  it("place occupée par une copie à garder : rien n'est remplacé", async () => {
    const store = await openPage();
    localStorage.setItem(KEY, 'autre onglet');
    expect(await store.writeCopy(KEY, small(1), { mayReplace: () => false })).toBeNull();
    expect(localStorage.getItem(KEY)).toBe('autre onglet');
  });

  it('chargement en cours : la copie relevée se lit même si sa place est reprise entre-temps', async () => {
    const store = await openPage();
    const first = await store.writeCopy(KEY, big(1));
    const release = store.keepReadable([first, null, small(9)]);
    await store.writeCopy(KEY, big(2));
    await vi.waitFor(async () => expect(await blobs()).toHaveLength(1));
    expect(await store.readContent(first ?? '')).toBe(big(1));
    release();
    await expect(store.readContent(first ?? '')).rejects.toThrow('COPY_GONE');
  });

  it("IndexedDB indisponible : « pas lisible pour l'instant », jamais « perdue »", async () => {
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw new Error('bloqué');
      },
    });
    const store = await openPage();
    await expect(store.readContent('idb1:abc')).rejects.toThrow('VAULT_UNAVAILABLE');
  });

  it('effacer la place efface la copie, sauf si une autre place y renvoie encore', async () => {
    const store = await openPage();
    const stored = await store.writeCopy(KEY, big(1));
    localStorage.setItem('suivi_epargne_held', JSON.stringify([stored]));
    void store.dropCopy(KEY);
    expect(await store.readContent(stored ?? '')).toBe(big(1));
    localStorage.removeItem('suivi_epargne_held');
    store.forgetCopy(stored ?? '');
    await vi.waitFor(async () => expect(await blobs()).toHaveLength(0));
  });

  it("app arrêtée au milieu d'une écriture : le reste est balayé, pas une écriture d'un autre onglet", async () => {
    const store = await openPage();
    await store.writeCopy(KEY, big(1));
    localStorage.removeItem(KEY); // sans renvoi, comme après un arrêt brutal
    await store.writeCopy('pecule_offline_copy', big(2));
    await store.sweepCopies();
    expect(await blobs()).toHaveLength(2); // vient d'être écrite : peut-être un autre onglet
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 120_000 });
    await store.sweepCopies();
    expect(await blobs()).toHaveLength(1);
    expect(await store.readContent(localStorage.getItem('pecule_offline_copy') ?? '')).toBe(big(2));
  });
});
