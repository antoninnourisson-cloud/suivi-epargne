// @vitest-environment node
// Une clé illisible n'est pas une clé absente : la confondre ferait créer une nouvelle clé par-dessus la vraie.
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createKeyStore, KeyUnreadableError } from './keyStore';

const isText = (v: unknown): v is string => typeof v === 'string';
const store = () => createKeyStore('essai-cles', 'moi', isText);

/** Base dont les ouvertures ratent `failures` fois avant de répondre. */
const flaky = (failures: number) => {
  const real = indexedDB;
  let left = failures;
  const open = vi.fn((...a: Parameters<IDBFactory['open']>) => {
    if (left-- > 0) throw new Error('base occupée');
    return real.open(...a);
  });
  vi.stubGlobal('indexedDB', { open });
  return open;
};

beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()));
afterEach(() => vi.unstubAllGlobals());

describe('clé rangée sur l’appareil', () => {
  it('range, relit, efface', async () => {
    expect(await store().read()).toBeNull();
    await store().write('clé');
    expect(await store().read()).toBe('clé');
    await store().clear();
    expect(await store().read()).toBeNull();
  });

  it('un échec passager : relue au second essai', async () => {
    await store().write('clé');
    const open = flaky(1);
    expect(await store().read()).toBe('clé');
    expect(open).toHaveBeenCalledTimes(2);
  });

  it('base bloquée : illisible, jamais « absente » ; rétablie, la même clé revient', async () => {
    await store().write('clé');
    flaky(2);
    await expect(store().read()).rejects.toBeInstanceOf(KeyUnreadableError);
    expect(await store().read()).toBe('clé');
  });

  it("deux onglets rangent leur première clé ensemble : la première gagne, les deux l'utilisent", async () => {
    const [one, two] = await Promise.all([store().keepFirst('première'), store().keepFirst('seconde')]);
    expect(one).toBe(two);
    expect(await store().read()).toBe(one);
  });

  it("une valeur d'une autre forme compte comme absente", async () => {
    await createKeyStore('essai-cles', 'moi', (v: unknown): v is number => typeof v === 'number').write(3);
    expect(await store().read()).toBeNull();
  });

  it("rien ne reste ouvert : la base s'efface aussitôt", async () => {
    await store().write('clé');
    const outcome = await new Promise(resolve => {
      const request = indexedDB.deleteDatabase('essai-cles');
      request.onsuccess = () => resolve('effacée');
      request.onblocked = () => resolve('bloquée');
    });
    expect(outcome).toBe('effacée');
  });

  it('navigateur sans stockage : pas de clé, et rien à effacer', async () => {
    vi.stubGlobal('indexedDB', undefined);
    expect(await store().read()).toBeNull();
    await store().clear();
  });
});
