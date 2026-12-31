// @vitest-environment jsdom
// Versions mises de côté : gardées 30 jours, 6 au plus, jamais écrasées si illisibles.
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import {
  setAsideVersion,
  listSetAside,
  getSetAside,
  removeSetAside,
  pruneSetAside,
  clearSetAside,
  attachSetAside,
  dropUnattachedSetAside,
  storeUnsent,
  type SetAsideVersion,
} from './setAsideVersions';

const KEY = 'suivi_epargne_set_aside';
const NOW = Date.parse('2026-10-14T10:00:00Z');
const DAY = 86_400_000;

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('versions mises de côté', () => {
  it('garde, liste par fichier Drive, relit puis retire', async () => {
    const a = await setAsideVersion(
      { reason: 'conflict', label: 'Version de Drive écartée', fileId: 'f1', data: { v: 1 } },
      NOW,
    );
    await setAsideVersion({ reason: 'restore', label: 'Avant restauration', fileId: 'f2', data: { v: 2 } }, NOW + 1000);
    expect((await listSetAside('f1', NOW + 2000)).map(e => e.id)).toEqual([a]);
    expect(await listSetAside(null, NOW + 2000)).toHaveLength(2);
    expect((await getSetAside(a))?.data).toEqual({ v: 1 });
    await removeSetAside(a);
    expect(await getSetAside(a)).toBeNull();
    expect(await listSetAside(null, NOW + 2000)).toHaveLength(1);
  });

  it('au-delà de 30 jours ou de 6 versions, les plus anciennes partent', () => {
    const entry = (i: number, ageDays: number): SetAsideVersion => ({
      id: String(i),
      setAsideAt: new Date(NOW - ageDays * DAY).toISOString(),
      reason: 'conflict',
      label: 'x',
      data: null,
    });
    const list = [
      entry(1, 31),
      entry(2, 1),
      entry(3, 2),
      entry(4, 3),
      entry(5, 4),
      entry(6, 5),
      entry(7, 6),
      entry(8, 7),
    ];
    expect(pruneSetAside(list, NOW).map(e => e.id)).toEqual(['2', '3', '4', '5', '6', '7']);
  });

  it('une liste illisible n’est jamais écrasée : la mise de côté échoue', async () => {
    localStorage.setItem(KEY, 'enc1:illisible');
    await expect(setAsideVersion({ reason: 'conflict', label: 'x', data: {} }, NOW)).rejects.toThrow();
    expect(localStorage.getItem(KEY)).toBe('enc1:illisible');
    // « Illisible » n'est pas « aucune version » : l'écran doit pouvoir le dire (AUDIT-DATA-16).
    await expect(listSetAside(null, NOW)).rejects.toMatchObject({ name: 'SetAsideUnreadable', lost: false }); // pas de stockage protégé ici : peut-être plus tard
    localStorage.setItem(KEY, '{"abîmé');
    await expect(listSetAside(null, NOW)).rejects.toMatchObject({ name: 'SetAsideUnreadable', lost: true });
    // « Les supprimer » : les mises de côté redeviennent possibles.
    await clearSetAside();
    await setAsideVersion({ reason: 'restore', label: 'y', fileId: 'f1', data: { v: 1 } }, NOW);
    expect(await listSetAside('f1', NOW)).toHaveLength(1);
  });

  it('session expirée seule : chaque version reste avec son fichier, celles sans fichier partent', async () => {
    const lost = await setAsideVersion({ reason: 'unsent', label: 'sans fichier', data: { v: 1 } }, NOW);
    const attached = await setAsideVersion({ reason: 'unsent', label: 'rattachée ensuite', data: { v: 2 } }, NOW + 1);
    await setAsideVersion({ reason: 'conflict', label: 'avec fichier', fileId: 'f1', data: { v: 3 } }, NOW + 2);
    await attachSetAside(attached, 'f1');
    await dropUnattachedSetAside();
    expect((await listSetAside('f1', NOW + 3)).map(e => e.label)).toEqual(['avec fichier', 'rattachée ensuite']);
    expect(await getSetAside(lost)).toBeNull();
    // Un autre compte Google, donc un autre fichier : rien à voir.
    expect(await listSetAside('f2', NOW + 3)).toEqual([]);
  });

  it('stockage plein : les plus anciennes sont abandonnées, sinon échec signalé', async () => {
    await setAsideVersion({ reason: 'conflict', label: 'ancienne', data: { big: 'x' } }, NOW);
    const real = Storage.prototype.setItem;
    // Refuse toute liste de plus d'une version.
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      if (k === KEY && (JSON.parse(v) as unknown[]).length > 1) throw new DOMException('plein', 'QuotaExceededError');
      real.call(this, k, v);
    });
    const id = await setAsideVersion({ reason: 'conflict', label: 'nouvelle', data: {} }, NOW + 1000);
    expect((await listSetAside(null, NOW + 2000)).map(e => e.id)).toEqual([id]);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('plein', 'QuotaExceededError');
    });
    await expect(setAsideVersion({ reason: 'conflict', label: 'refusée', data: {} }, NOW + 3000)).rejects.toThrow(
      'SET_ASIDE_FULL',
    );
    // Ce qui était déjà gardé reste en place.
    expect((await listSetAside(null, NOW + 4000)).map(e => e.id)).toEqual([id]);
  });

  it('la déconnexion efface tout, y compris une mise de côté en cours', async () => {
    await setAsideVersion({ reason: 'conflict', label: 'a', data: {} }, NOW);
    const pending = setAsideVersion({ reason: 'restore', label: 'b', data: {} }, NOW + 1000);
    await clearSetAside();
    await pending;
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(await listSetAside(null, NOW + 2000)).toEqual([]);
  });

  it('le miroir des saisies passe avant : les versions les plus anciennes lui laissent la place', async () => {
    const oldest = await setAsideVersion({ reason: 'conflict', label: 'ancienne', data: {} }, NOW);
    const middle = await setAsideVersion({ reason: 'conflict', label: 'moyenne', data: {} }, NOW + 1000);
    const newest = await setAsideVersion({ reason: 'conflict', label: 'récente', data: {} }, NOW + 2000);
    const real = Storage.prototype.setItem;
    // Plein tant que plus d'une version est gardée.
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      const kept = (JSON.parse(this.getItem(KEY) ?? '[]') as unknown[]).length;
      const full =
        k === 'miroir'
          ? kept > 1
          : k === KEY && this.getItem('miroir') !== null && (JSON.parse(v) as unknown[]).length > 1;
      if (full) throw new DOMException('plein', 'QuotaExceededError');
      real.call(this, k, v);
    });
    expect(await storeUnsent('miroir', 'saisies')).toBe('saisies');
    expect(localStorage.getItem('miroir')).toBe('saisies');
    const left = (await listSetAside(null, NOW + 3000)).map(e => e.id);
    expect(left).toEqual([newest]);
    expect(left).not.toContain(oldest);
    expect(left).not.toContain(middle);
  });

  it('rien à abandonner, ou écriture devenue inutile : échec sans rien retirer de plus', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('plein', 'QuotaExceededError');
    });
    expect(await storeUnsent('miroir', 'saisies')).toBeNull();
    vi.restoreAllMocks();
    await setAsideVersion({ reason: 'conflict', label: 'a', data: {} }, NOW);
    await setAsideVersion({ reason: 'conflict', label: 'b', data: {} }, NOW + 1000);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new DOMException('plein', 'QuotaExceededError');
    });
    // Une écriture plus récente l'a remplacée : aucune version n'est abandonnée pour elle.
    expect(await storeUnsent('miroir', 'ancienne saisie', { stillWanted: () => false })).toBeNull();
    expect(await listSetAside(null, NOW + 2000)).toHaveLength(2);
  });

  it('grosse copie et IndexedDB refusée : elle prend la place libre, sans rien sacrifier', async () => {
    await setAsideVersion({ reason: 'conflict', label: 'a', data: {} }, NOW);
    await setAsideVersion({ reason: 'conflict', label: 'b', data: {} }, NOW + 1000);
    localStorage.setItem('pecule_offline_copy', 'double de Drive');
    const big = 'x'.repeat(1_100_000);
    expect(await storeUnsent('miroir', big)).toBe(big);
    expect(localStorage.getItem('pecule_offline_copy')).toBe('double de Drive');
    expect(await listSetAside(null, NOW + 2000)).toHaveLength(2);
    // Une grosse version se met de côté de la même façon.
    localStorage.removeItem('miroir');
    await setAsideVersion({ reason: 'conflict', label: 'c', data: { note: big } }, NOW + 2000);
    expect(await listSetAside(null, NOW + 3000)).toHaveLength(3);
  });

  it("aucun sacrifice n'y suffit : les versions mises de côté reviennent toutes", async () => {
    const ids: string[] = [];
    for (const n of [0, 1, 2])
      ids.push(await setAsideVersion({ reason: 'conflict', label: `v${n}`, data: {} }, NOW + n * 1000));
    const real = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      if (k === 'miroir') throw new DOMException('plein', 'QuotaExceededError');
      real.call(this, k, v);
    });
    expect(await storeUnsent('miroir', 'saisies')).toBeNull();
    expect((await listSetAside(null, NOW + 5000)).map(e => e.id)).toEqual([...ids].reverse());
  });

  it("« Se déconnecter » n'efface que les versions du compte qui part", async () => {
    await setAsideVersion({ reason: 'conflict', label: 'à moi', fileId: 'f1', account: 'moi', data: {} }, NOW);
    await setAsideVersion({ reason: 'conflict', label: 'ancienne, sans compte', fileId: 'f1', data: {} }, NOW);
    const other = await setAsideVersion(
      { reason: 'unsent', label: "à l'autre", fileId: 'f2', account: 'autre', data: {} },
      NOW,
    );
    await clearSetAside('moi');
    expect((await listSetAside(null, NOW + 1000)).map(e => e.id)).toEqual([other]);
    await clearSetAside();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('stockage plein : la copie hors ligne part avant toute version mise de côté (AUDIT-DATA-10)', async () => {
    await setAsideVersion({ reason: 'conflict', label: 'a', data: {} }, NOW);
    localStorage.setItem('pecule_offline_copy', 'double de Drive');
    const real = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      if (k === 'miroir' && this.getItem('pecule_offline_copy') !== null)
        throw new DOMException('plein', 'QuotaExceededError');
      real.call(this, k, v);
    });
    expect(await storeUnsent('miroir', 'saisies')).toBe('saisies');
    expect(localStorage.getItem('pecule_offline_copy')).toBeNull();
    expect(await listSetAside(null, NOW + 1000)).toHaveLength(1);
  });
});

describe('versions mises de côté illisibles ou abîmées (AUDIT-TEST-03)', () => {
  it('liste illisible : aucune version rendue, et rien n’est effacé en la consultant', async () => {
    localStorage.setItem(KEY, '{"abîmé');
    expect(await getSetAside('a')).toBeNull();
    await removeSetAside('a');
    await dropUnattachedSetAside();
    expect(localStorage.getItem(KEY)).toBe('{"abîmé');
  });

  it('liste illisible et mémoire pleine : elle n’est pas sacrifiée pour ranger une saisie', async () => {
    localStorage.setItem(KEY, '{"abîmé');
    const real = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      if (k === 'miroir') throw new DOMException('plein', 'QuotaExceededError');
      real.call(this, k, v);
    });
    expect(await storeUnsent('miroir', 'saisies')).toBeNull();
    expect(localStorage.getItem(KEY)).toBe('{"abîmé');
  });

  it('entrées incomplètes ou contenu qui n’est pas une liste : écartés sans erreur', async () => {
    const good = { id: 'ok', setAsideAt: new Date(NOW).toISOString(), reason: 'conflict', label: 'x', data: 1 };
    localStorage.setItem(
      KEY,
      JSON.stringify([good, null, { ...good, id: 2 }, { ...good, id: 'd', setAsideAt: 'hier' }, { id: 'e' }]),
    );
    expect((await listSetAside(null, NOW)).map(e => e.id)).toEqual(['ok']);
    localStorage.setItem(KEY, '{"pas":"une liste"}');
    expect(await listSetAside(null, NOW)).toEqual([]);
  });
});
