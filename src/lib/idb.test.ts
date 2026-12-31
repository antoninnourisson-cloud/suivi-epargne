// @vitest-environment node
// Une base qui ne répond plus (verrouillée par une autre page, onglet gelé) est un échec, jamais une attente
// sans fin : le chargement de l'app attend ces lectures.
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createKeyValueDb, IDB_SILENCE_MS } from './idb';

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('petite base clé → valeur', () => {
  it('garde, relit, liste, efface', async () => {
    const db = createKeyValueDb('essai', 'copies');
    await db.put('a', { n: 1 });
    await db.put('b', 2);
    expect(await db.get('a')).toEqual({ n: 1 });
    expect(await db.keys()).toEqual(['a', 'b']);
    await db.remove('a');
    expect(await db.get('a')).toBeUndefined();
  });

  it('deux onglets créent la même valeur au même moment : la première gagne, les deux la reçoivent', async () => {
    const [one, two] = [createKeyValueDb('essai', 'cles'), createKeyValueDb('essai', 'cles')];
    const [a, b] = await Promise.all([one.getOrPut('cle', 'première'), two.getOrPut('cle', 'seconde')]);
    expect(a).toBe(b);
    expect(await two.get('cle')).toBe(a);
  });

  it("ouverture sans réponse : échec au bout du délai, et l'appel suivant repart d'une connexion neuve", async () => {
    const real = indexedDB;
    let silent = true;
    vi.stubGlobal('indexedDB', { open: (...a: Parameters<IDBFactory['open']>) => (silent ? {} : real.open(...a)) });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const db = createKeyValueDb('essai', 'copies');
    const outcome = expect(db.get('a')).rejects.toThrow('IDB_SILENT');
    await vi.advanceTimersByTimeAsync(IDB_SILENCE_MS);
    await outcome;
    vi.useRealTimers();
    silent = false;
    await db.put('a', 1);
    expect(await db.get('a')).toBe(1);
  });
});
