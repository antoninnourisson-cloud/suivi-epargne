// Moteur de synchronisation complet (gestes compris), sans navigateur ni React : un faux Drive et un faux
// stockage en mémoire, une app qu'on ferme et qu'on rouvre. Une seule question, posée après chaque geste
// et chaque panne : ce que l'utilisateur a saisi est-il encore quelque part ?
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { IDBFactory } from 'fake-indexeddb';

interface FakeFile {
  content: unknown;
  revision: number;
  modifiedTime: string;
  history: Map<number, unknown>;
  damaged?: boolean;
}
const drive = vi.hoisted(() => ({
  files: new Map<string, FakeFile>(),
  created: 0,
  clock: 0,
  fault: null as null | 'network' | 'session',
  /** Écritures retenues : la réponse n'arrive qu'à l'appel. */
  gate: null as null | Promise<void>,
  /** Lectures du fichier retenues de la même façon. */
  readGate: null as null | Promise<void>,
  /** Compte Google connecté (null : Drive ne le dit pas), et à qui sont les fichiers (absent : au compte connecté). */
  account: null as string | null,
  owners: new Map<string, string>(),
}));

vi.mock('../../services/googleDriveService', async () => {
  const { NetworkError } = await import('../../lib/networkError');
  class ConflictError extends Error {
    constructor() {
      super('CONFLICT');
      this.name = 'ConflictError';
    }
  }
  class ConcurrentWriteError extends ConflictError {}
  class ApiError extends Error {
    status: number;
    constructor(m: string, s: number) {
      super(m);
      this.name = 'ApiError';
      this.status = s;
    }
  }
  const copy = (x: unknown): unknown => JSON.parse(JSON.stringify(x));
  const reach = () => {
    if (drive.fault === 'network') throw new NetworkError('Failed to fetch');
    if (drive.fault === 'session') throw new Error('SESSION_EXPIRED');
  };
  const stamp = () => new Date(Date.UTC(2026, 9, 14, 8, 0, drive.clock++)).toISOString();
  const get = (id: string) => {
    const f = isMine(id) ? drive.files.get(id) : undefined;
    if (!f) throw new ApiError('Google API 404', 404);
    return f;
  };
  const isMine = (id: string) => (drive.owners.get(id) ?? drive.account) === drive.account;
  const isMain = (id: string) => !id.startsWith('copie-') && isMine(id);
  return {
    ConflictError,
    ConcurrentWriteError,
    ApiError,
    setOnAuthLost: () => {},
    connectedAccount: async () => (drive.fault ? null : drive.account),
    findConfigFiles: async () => {
      reach();
      return [...drive.files]
        .filter(([id]) => isMain(id))
        .map(([id, f]) => ({ id, modifiedTime: f.modifiedTime, headRevisionId: String(f.revision) }))
        .sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime));
    },
    createConfigFile: async (data: unknown) => {
      reach();
      const id = `fichier-${++drive.created + 1}`;
      drive.files.set(id, {
        content: copy(data),
        revision: 1,
        modifiedTime: stamp(),
        history: new Map([[1, copy(data)]]),
      });
      if (drive.account) drive.owners.set(id, drive.account);
      return id;
    },
    readConfigFile: async (id: string) => {
      reach();
      if (drive.readGate) await drive.readGate;
      const f = get(id);
      if (f.damaged) throw new SyntaxError('Unexpected end of JSON input');
      return copy(f.content);
    },
    getFileMeta: async (id: string) => {
      reach();
      const f = get(id);
      return { headRevisionId: String(f.revision), modifiedTime: f.modifiedTime };
    },
    getFileRevision: async (id: string) => {
      reach();
      return String(get(id).revision);
    },
    fetchRevisionContent: async (id: string, rev: string) => {
      reach();
      return copy(get(id).history.get(Number(rev)));
    },
    updateConfigFile: async (id: string, data: unknown, expected?: string | null) => {
      reach();
      const f = get(id);
      if (expected != null && expected !== String(f.revision)) throw new ConflictError();
      Object.assign(f, { content: copy(data), revision: f.revision + 1, modifiedTime: stamp(), damaged: false });
      f.history.set(f.revision, f.content);
      const ours = String(f.revision);
      if (drive.gate) await drive.gate;
      return ours;
    },
    writeMonthlyBackup: async () => true,
    listBackups: async () => {
      reach();
      return drive.files.has('copie-novembre') && isMine('copie-novembre')
        ? [{ id: 'copie-novembre', month: '2026-11', createdTime: '2026-11-01T08:00:00.000Z' }]
        : [];
    },
  };
});

import { emptyData, migrate, canonicalize } from '../../lib/schema';
import { initialSyncStatus, syncReducer } from '../../lib/sync/syncStatus';
import type { AppDoc } from '../../types';
import type { SetStateAction } from 'react';
import { listSetAside } from '../../services/setAsideVersions';
import { withPortfolioPoint } from '../../lib/monthlyPoints';
import { createSyncController, type SyncController } from './syncController';
import type { LastSave, StatusSnapshot } from './syncContext';
import type { StoredSnapshot } from './syncShared';
import { BACKUP_KEY, HELD_KEY, OFFLINE_KEY, PENDING_KEY } from './keys';

const SET_ASIDE_KEY = 'suivi_epargne_set_aside';
const MAIN = 'fichier-1';

/** Un document avec un compte, reconnaissable à ses marques (une par saisie, gardées comme charges fixes). */
const docWith = (...marks: string[]): AppDoc =>
  migrate({
    ...emptyData(),
    accounts: [
      {
        id: 'a',
        name: 'Livret A',
        institution: 'B',
        type: 'Livret A',
        totalAmount: 100,
        ownedAmount: 100,
        parentalCapital: 0,
        movements: [],
      },
    ],
    expenses: marks.map(m => ({ id: m, name: m, amount: 10 })),
  });
const marksOf = (data: unknown): string[] =>
  data && typeof data === 'object' && 'expenses' in data && Array.isArray(data.expenses)
    ? data.expenses.flatMap((e: unknown) => (e && typeof e === 'object' && 'id' in e ? [String(e.id)] : []))
    : [];

// --- stockage du navigateur, en mémoire
const storage = { items: new Map<string, string>(), refuse: new Set<string>(), quota: Infinity };
const used = () => [...storage.items].reduce((n, [k, v]) => n + k.length + v.length, 0);
const fakeStorage = {
  getItem: (k: string) => storage.items.get(k) ?? null,
  setItem: (k: string, v: string) => {
    if (storage.refuse.has(k) || used() - (storage.items.get(k)?.length ?? 0) + v.length > storage.quota)
      throw new Error('QuotaExceededError');
    storage.items.set(k, String(v));
  },
  removeItem: (k: string) => {
    storage.items.delete(k);
  },
};
const stored = (key: string): unknown => {
  const raw = storage.items.get(key);
  return raw ? (JSON.parse(raw) as unknown) : null;
};

/** L'app ouverte sur cet appareil : le moteur et un écran réduit à des variables. */
const openApp = (create: typeof createSyncController = createSyncController) => {
  const docRef = { current: migrate(emptyData()) };
  let status = initialSyncStatus(true);
  const state = {
    localBackup: null as StoredSnapshot | null,
    conflict: false,
    dataShown: false,
    otherFiles: [] as { id: string }[],
    lastSave: null as LastSave | null,
  };
  const next = <T>(prev: T, action: SetStateAction<T>): T =>
    typeof action === 'function' ? (action as (p: T) => T)(prev) : action;
  const ignore = () => {};
  const controller: SyncController = create({
    docState: {
      docRef,
      currentData: () => docRef.current,
      setLastView: ignore,
      applyData: raw => {
        docRef.current = migrate(raw);
      },
      setDoc: a => {
        docRef.current = migrate(next(docRef.current, a));
      },
    },
    status: (): StatusSnapshot => ({
      ...status,
      syncConflict: state.conflict,
      localBackup: state.localBackup,
      isAuthenticated: true,
    }),
    otherFiles: () => [],
    localEditedAt: () => '2026-10-14T09:00:00.000Z',
    deviceId: () => 'téléphone',
    makeStamp: () => ({ at: '2026-10-14T09:00:00.000Z', device: 'téléphone', deviceId: 'téléphone' }),
    ui: {
      dispatch: e => {
        status = syncReducer(status, e);
      },
      setLocalBackup: a => {
        state.localBackup = next(state.localBackup, a);
      },
      setConflictState: a => {
        state.conflict = next<{ kind: string } | null>(null, a as never) !== null;
      },
      setDataShown: a => {
        state.dataShown = next(state.dataShown, a);
      },
      setDriveFileId: ignore,
      setLastSave: a => {
        state.lastSave = next(state.lastSave, a);
      },
      setUnreadableCopies: ignore,
      setRemoteUpdatedAt: ignore,
      setOtherFiles: a => {
        state.otherFiles = next(state.otherFiles, a as never);
      },
      setOfflineDataAt: ignore,
      setLoadCount: ignore,
      setRetryTick: ignore,
    },
  });
  return {
    controller,
    state,
    get status() {
      return status;
    },
    get shown() {
      return docRef.current;
    },
    edit: (mark: string) => {
      docRef.current = migrate({
        ...docRef.current,
        expenses: [...docRef.current.expenses, { id: mark, name: mark, amount: 10 }],
      });
    },
    /** Le point du mois, ajouté par l'app (useMonthlySnapshots). */
    addMonthPoint: (day: string) => {
      docRef.current = {
        ...docRef.current,
        history:
          withPortfolioPoint(docRef.current.history, { totalAmount: 100, ownedAmount: 100 }, day.slice(0, 7), day) ??
          docRef.current.history,
      };
    },
    /** Miroir des saisies (0,6 s après chacune dans l'app). */
    mirror: async () => {
      controller.secureEdits();
      await settle();
    },
    save: async () => {
      await controller.saving.saveNow();
      await settle();
    },
    load: async () => {
      const ok = await controller.loading.loadDriveData();
      await settle();
      return ok;
    },
  };
};
type App = ReturnType<typeof openApp>;
/** Les écritures locales chiffrées ne sont pas attendues par l'app : on leur laisse le temps d'arriver. */
const settle = async () => {
  for (let i = 0; i < 6; i++) await new Promise(resolve => setImmediate(resolve));
};

/** Laisse l'horloge avancer : deux copies écrites à la suite n'ont pas la même date. */
const later = async () => {
  const from = Date.now();
  while (Date.now() <= from) await new Promise(resolve => setImmediate(resolve));
};

const mainFile = () => {
  const f = drive.files.get(MAIN);
  if (!f) throw new Error('fichier principal absent');
  return f;
};
/** Tout ce dont une marque peut encore revenir : écran, Drive (historique compris), copies de l'appareil. */
const recoverable = (app: App): Set<string> => {
  const aside = stored(SET_ASIDE_KEY);
  const held = stored(HELD_KEY);
  const local = [
    ...[PENDING_KEY, BACKUP_KEY, OFFLINE_KEY].map(stored),
    ...(Array.isArray(held) ? held.map((s: string) => JSON.parse(s) as unknown) : []),
  ].map(s => (s && typeof s === 'object' && 'data' in s ? s.data : null));
  return new Set(
    [
      app.shown,
      ...local,
      ...(Array.isArray(aside) ? aside.map((e: { data: unknown }) => e.data) : []),
      ...[...drive.files.values()].flatMap(f => [...f.history.values()]),
    ].flatMap(marksOf),
  );
};
const otherDeviceWrites = (mark: string) => {
  const f = mainFile();
  const content = docWith(...marksOf(f.content), mark);
  Object.assign(f, {
    content,
    revision: f.revision + 1,
    modifiedTime: new Date(Date.UTC(2026, 9, 14, 8, 0, drive.clock++)).toISOString(),
  });
  f.history.set(f.revision, content);
};
const putFile = (id: string, content: unknown) =>
  drive.files.set(id, {
    content,
    revision: 1,
    modifiedTime: new Date(Date.UTC(2026, 9, 14, 8, 0, drive.clock++)).toISOString(),
    history: new Map([[1, content]]),
  });

const quiet: { mockRestore: () => void }[] = [];
beforeEach(() => {
  vi.stubGlobal('localStorage', fakeStorage);
  storage.items.clear();
  storage.refuse.clear();
  storage.quota = Infinity;
  Object.assign(drive, {
    files: new Map(),
    created: 0,
    clock: 0,
    fault: null,
    gate: null,
    readGate: null,
    account: null,
    owners: new Map(),
  });
  putFile(MAIN, docWith('départ'));
  putFile('copie-novembre', docWith('novembre'));
  quiet.push(
    vi.spyOn(console, 'error').mockImplementation(() => {}),
    vi.spyOn(console, 'warn').mockImplementation(() => {}),
  );
});
afterEach(() => {
  quiet.splice(0).forEach(s => s.mockRestore());
  vi.unstubAllGlobals();
});

/** Une saisie jamais envoyée, puis l'app balayée ; l'app rouverte la propose. */
const reopenWithUnsent = async () => {
  const first = openApp();
  await first.load();
  first.edit('dépôt 200');
  await first.mirror();
  const app = openApp();
  await app.load();
  expect(marksOf(app.state.localBackup?.data)).toEqual(['départ', 'dépôt 200']);
  return app;
};

describe('« Restaurer cette sauvegarde » (AUDIT-DATA-07)', () => {
  it("Drive n'a pas changé : la copie revient, l'état remplacé est gardé, et cela s'annule", async () => {
    const app = await reopenWithUnsent();
    app.edit('saisie pas encore envoyée');
    const done = await app.controller.conflicts.restoreLocalBackup();
    expect(done).toEqual({ ok: true, undoId: expect.any(String) });
    expect(marksOf(app.shown)).toEqual(['départ', 'dépôt 200']);
    expect(app.state).toMatchObject({ localBackup: null, conflict: false });
    expect((await listSetAside(MAIN)).map(e => marksOf(e.data))).toEqual([['départ', 'saisie pas encore envoyée']]);
    await app.save();
    expect(marksOf(mainFile().content)).toEqual(['départ', 'dépôt 200']);
    expect(stored(PENDING_KEY)).toBeNull();
    expect(await app.controller.restore.recoverSetAside(done.ok ? (done.undoId ?? '') : '')).toBe(true);
    expect(marksOf(app.shown)).toEqual(['départ', 'saisie pas encore envoyée']);
  });

  it.each([
    [
      'une saisie faite ici a déjà été enregistrée',
      async (app: App) => {
        app.edit('dépôt 50');
        await app.save();
      },
      'dépôt 50',
    ],
    [
      'un autre appareil a enregistré',
      async (app: App) => {
        otherDeviceWrites('virement 1000');
        await app.controller.checkRemote(true);
      },
      'virement 1000',
    ],
  ] as const)("%s depuis : l'écran de choix s'ouvre, rien n'est écrit avant", async (_, meanwhile, mark) => {
    const app = await reopenWithUnsent();
    await meanwhile(app);
    const before = mainFile().revision;
    expect(await app.controller.conflicts.restoreLocalBackup()).toEqual({ ok: true, compare: true });
    await settle();
    expect(app.state.conflict).toBe(true);
    await app.save();
    expect(mainFile().revision).toBe(before);
    // « Garder la version de cet appareil » : celle de Drive est mise de côté, puis remplacée.
    expect(await app.controller.conflicts.resolveConflict('local')).toBe('done');
    await app.save();
    expect(marksOf(mainFile().content)).toEqual(['départ', 'dépôt 200']);
    expect((await listSetAside(MAIN)).flatMap(e => marksOf(e.data))).toContain(mark);
  });

  it('un choix resté ouvert à la fermeture revient comparé à Drive, jamais remis par-dessus', async () => {
    const app = openApp();
    await app.load();
    app.edit('ici');
    otherDeviceWrites('ailleurs');
    await app.save();
    expect(app.state.conflict).toBe(true);
    const again = openApp();
    await again.load();
    expect(marksOf(again.state.localBackup?.data)).toEqual(['départ', 'ici']);
    expect(await again.controller.conflicts.restoreLocalBackup()).toEqual({ ok: true, compare: true });
  });

  it.each([
    [
      'ouvert par « Restaurer »',
      async () => {
        const app = await reopenWithUnsent();
        otherDeviceWrites('virement 1000');
        await app.controller.checkRemote(true);
        expect(await app.controller.conflicts.restoreLocalBackup()).toEqual({ ok: true, compare: true });
        return app;
      },
    ],
    [
      'ouvert au retour du réseau',
      async () => {
        await openApp().load();
        drive.fault = 'network';
        const app = openApp();
        await app.load();
        app.edit('dépôt 200');
        await app.mirror();
        drive.fault = null;
        otherDeviceWrites('virement 1000');
        await app.load();
        return app;
      },
    ],
    [
      'ouvert quand le fichier a disparu au profit d’un autre',
      async () => {
        const app = openApp();
        await app.load();
        app.edit('dépôt 200');
        drive.files.delete(MAIN);
        putFile('fichier-2', docWith('départ', 'virement 1000'));
        await app.save();
        return app;
      },
    ],
  ] as const)(
    "choix %s, puis app fermée : le miroir n'efface pas la divergence, tout est recomparé",
    async (_, conflicted) => {
      const app = await conflicted();
      await settle();
      expect(app.state.conflict).toBe(true);
      await later(); // le miroir est donc la copie la plus récente
      await app.mirror(); // l'app passe en arrière-plan, le choix n'est pas fait
      const again = openApp();
      await again.load();
      expect(marksOf(again.state.localBackup?.data)).toEqual(['départ', 'dépôt 200']);
      expect(await again.controller.conflicts.restoreLocalBackup()).toEqual({ ok: true, compare: true });
      await settle();
      await again.save();
      const [head] = [...drive.files].filter(([id]) => id.startsWith('fichier-')).map(([, f]) => f);
      expect(marksOf(head.content)).toEqual(['départ', 'virement 1000']);
      // Une fois le choix fait, les saisies suivantes partent normalement.
      expect(await again.controller.conflicts.resolveConflict('local')).toBe('done');
      await again.save();
      expect(marksOf(head.content)).toEqual(['départ', 'dépôt 200']);
      again.edit('suite');
      await again.mirror();
      expect(stored(BACKUP_KEY)).toMatchObject({ base: String(head.revision) });
    },
  );

  it('hors ligne et Drive déjà changé depuis : refus expliqué, rien ne bouge', async () => {
    const first = await reopenWithUnsent();
    otherDeviceWrites('ailleurs');
    await first.load(); // cet appareil connaît la nouvelle version, la copie reste proposée
    drive.fault = 'network';
    const app = openApp();
    await app.load();
    expect(marksOf(app.shown)).toEqual(['départ', 'ailleurs']);
    expect(await app.controller.conflicts.restoreLocalBackup()).toEqual({ ok: false, why: 'offline-changed' });
    expect(marksOf(app.shown)).toEqual(['départ', 'ailleurs']);
    expect(app.state.localBackup).not.toBeNull();
  });

  it("« Ignorer » garde la copie 30 jours ; si c'est impossible, elle reste proposée", async () => {
    const app = await reopenWithUnsent();
    storage.refuse.add(SET_ASIDE_KEY);
    expect(await app.controller.conflicts.dismissLocalBackup()).toBe(false);
    expect(marksOf(app.state.localBackup?.data)).toContain('dépôt 200');
    expect(stored(PENDING_KEY)).not.toBeNull();
    storage.refuse.clear();
    expect(await app.controller.conflicts.dismissLocalBackup()).toBe(true);
    await settle();
    expect(app.state.localBackup).toBeNull();
    expect(stored(PENDING_KEY)).toBeNull();
    expect((await listSetAside(MAIN)).map(e => marksOf(e.data))).toEqual([['départ', 'dépôt 200']]);
  });
});

describe('app arrêtée juste après une reprise : la copie n’a pas été effacée trop tôt', () => {
  /** Rouverte sans qu'aucune copie automatique (0,6 s plus tard dans l'app) n'ait eu le temps de partir. */
  const killed = async () => {
    const app = openApp();
    await app.load();
    return recoverable(app);
  };

  it('« Restaurer cette sauvegarde »', async () => {
    const app = await reopenWithUnsent();
    await app.controller.conflicts.restoreLocalBackup();
    await settle();
    expect(await killed()).toContain('dépôt 200');
  });

  it('« Garder la version de cet appareil »', async () => {
    const app = await reopenWithUnsent();
    otherDeviceWrites('ailleurs');
    await app.controller.checkRemote(true);
    await app.controller.conflicts.restoreLocalBackup();
    await settle();
    expect(await app.controller.conflicts.resolveConflict('local')).toBe('done');
    await settle();
    const after = await killed();
    expect(after).toContain('dépôt 200');
    expect(after).toContain('ailleurs');
  });

  it('récupérer une version mise de côté', async () => {
    const app = openApp();
    await app.load();
    app.edit('écartée');
    const undoId = await app.controller.restore.restoreDriveBackup('copie-novembre');
    expect(await app.controller.restore.recoverSetAside(undoId)).toBe(true);
    await settle();
    expect(await killed()).toContain('écartée');
    // À l'abri dans le miroir : elle a quitté la liste.
    expect((await listSetAside(MAIN)).flatMap(e => marksOf(e.data))).not.toContain('écartée');
  });

  it("stockage plein pour le miroir : la copie d'origine reste", async () => {
    const app = await reopenWithUnsent();
    storage.refuse.add(BACKUP_KEY);
    await app.controller.conflicts.restoreLocalBackup();
    await settle();
    expect(marksOf((stored(PENDING_KEY) as { data: unknown }).data)).toContain('dépôt 200');
  });
});

describe('fichier Drive illisible (AUDIT-DATA-08)', () => {
  it("la copie de l'appareil le remplace : écrite sur Drive, et les saisies suivantes aussi", async () => {
    await (async () => {
      const a = openApp();
      await a.load();
    })();
    mainFile().damaged = true;
    const app = openApp();
    expect(await app.load()).toBe(false);
    expect(app.controller.missingFile.getSnapshot()).toMatchObject({ problem: 'damaged', copyAt: expect.any(String) });
    expect(await app.controller.missing.restoreFromDevice()).toBe('done');
    expect(app.status.loadFailed).toBe(false);
    app.edit('après');
    await app.save();
    const again = openApp();
    expect(await again.load()).toBe(true);
    expect(marksOf(again.shown)).toEqual(['départ', 'après']);
    expect(drive.created).toBe(0);
  });

  it("une copie mensuelle aussi, sur un appareil qui n'avait rien", async () => {
    mainFile().damaged = true;
    const app = openApp();
    await app.load();
    expect(app.controller.missingFile.getSnapshot()).toEqual({ problem: 'damaged', copyAt: null, unreadable: false });
    expect(await app.controller.missing.restoreFromBackup('copie-novembre', 'de novembre')).toBe('done');
    expect(marksOf(mainFile().content)).toEqual(['novembre']);
  });

  it("la copie d'un autre fichier, peut-être d'un autre compte Google, n'est jamais proposée à sa place", async () => {
    const first = openApp();
    await first.load();
    first.edit('secret du premier compte');
    await first.mirror();
    first.controller.resetData(); // déconnexion, saisies gardées
    await settle();
    drive.files.delete(MAIN);
    putFile('fichier-du-second', docWith('second'));
    drive.files.get('fichier-du-second')!.damaged = true;
    const app = openApp();
    await app.load();
    expect(app.controller.missingFile.getSnapshot()).toEqual({ problem: 'damaged', copyAt: null, unreadable: false });
    expect(await app.controller.missing.restoreFromDevice()).toBe('invalid');
    expect(marksOf((stored(BACKUP_KEY) as { data: unknown }).data)).toContain('secret du premier compte'); // gardée pour son fichier
  });

  it("réparé ailleurs entre-temps : rien n'est écrasé, il s'ouvre", async () => {
    mainFile().damaged = true;
    const app = openApp();
    await app.load();
    otherDeviceWrites('réparé');
    mainFile().damaged = false;
    expect(await app.controller.missing.restoreFromBackup('copie-novembre')).toBe('found');
    expect(marksOf(app.shown)).toEqual(['départ', 'réparé']);
  });

  it("rien d'affiché : importer ou restaurer est refusé, avec une phrase", async () => {
    drive.fault = 'network';
    const app = openApp();
    await app.load();
    expect(await app.controller.restore.importData(new File([JSON.stringify(docWith('importé'))], 'x.json'))).toEqual({
      ok: false,
      error: expect.stringContaining("rien n'a été remplacé"),
    });
    drive.fault = null;
    await expect(app.controller.restore.restoreDriveBackup('copie-novembre')).rejects.toThrow('NOT_LOADED');
    expect(marksOf(app.shown)).toEqual([]);
  });
});

describe('nouveau fichier vide sur Drive (AUDIT-DATA-09)', () => {
  const phoneThenEmptyFile = async () => {
    const first = openApp();
    await first.load();
    drive.files.delete(MAIN);
    putFile('fichier-vide', emptyData());
    const app = openApp();
    await app.load();
    return app;
  };

  it("il ne remplace pas la copie de l'appareil : le choix est proposé", async () => {
    const app = await phoneThenEmptyFile();
    expect(app.controller.missingFile.getSnapshot()?.problem).toBe('empty');
    expect(app.state.dataShown).toBe(false);
    expect(marksOf((stored(OFFLINE_KEY) as { data: unknown }).data)).toEqual(['départ']);
    // « Chercher à nouveau » repose la même question.
    expect(await app.controller.missing.retryFind()).toBe('still');
    // Drive injoignable : on ne sait pas, et on ne prétend pas savoir.
    drive.fault = 'network';
    expect(await app.controller.missing.retryFind()).toBe('unreachable');
    expect(app.controller.missingFile.getSnapshot()?.problem).toBe('empty');
    drive.fault = null;
    expect(marksOf((stored(OFFLINE_KEY) as { data: unknown }).data)).toEqual(['départ']);
    // La copie de l'appareil prend la place du fichier vide, sans en créer un autre.
    expect(await app.controller.missing.restoreFromDevice()).toBe('done');
    expect(marksOf(drive.files.get('fichier-vide')?.content)).toEqual(['départ']);
    expect(drive.created).toBe(0);
  });

  it("l'ancien fichier est toujours là : c'est lui qui s'ouvre, le vide est signalé", async () => {
    const first = openApp();
    await first.load();
    putFile('fichier-vide', emptyData());
    const app = openApp();
    expect(await app.load()).toBe(true);
    expect(marksOf(app.shown)).toEqual(['départ']);
    expect(app.controller.engine.drive.fileId).toBe(MAIN);
    expect(app.controller.missingFile.getSnapshot()).toBeNull();
    expect(app.state.otherFiles.map(f => f.id)).toEqual(['fichier-vide']);
  });

  it("appareil sans copie (reconnexion, appareil neuf) : l'ancien fichier s'ouvre, même moins récent que le vide", async () => {
    putFile('fichier-abîmé', null);
    drive.files.get('fichier-abîmé')!.damaged = true;
    putFile('fichier-vide', emptyData());
    const app = openApp();
    expect(await app.load()).toBe(true);
    expect(marksOf(app.shown)).toEqual(['départ']);
    expect(app.state.otherFiles.map(f => f.id)).toEqual(['fichier-vide', 'fichier-abîmé']);
  });

  it('appareil sans copie, ancien fichier disparu : les copies mensuelles de Drive posent la question', async () => {
    drive.files.delete(MAIN);
    putFile('fichier-vide', emptyData());
    const app = openApp();
    expect(await app.load()).toBe(false);
    expect(app.controller.missingFile.getSnapshot()).toEqual({ problem: 'empty', copyAt: null, unreadable: false });
    expect(app.state.dataShown).toBe(false);
    expect(await app.controller.missing.restoreFromBackup('copie-novembre')).toBe('done');
    expect(marksOf(drive.files.get('fichier-vide')?.content)).toEqual(['novembre']);
  });

  it("fichier vide choisi, ou vraiment nouveau : il s'ouvre sans question les fois suivantes", async () => {
    const app = await phoneThenEmptyFile();
    await app.controller.missing.startOver();
    await settle();
    const again = openApp();
    expect(await again.load()).toBe(true);
    storage.items.clear();
    drive.files.delete('copie-novembre');
    expect(await openApp().load()).toBe(true);
  });

  it('aucun fichier : créé pour un vrai premier démarrage seulement, jamais si Drive a des copies mensuelles', async () => {
    drive.files.delete(MAIN);
    const app = openApp();
    expect(await app.load()).toBe(false);
    expect(app.controller.missingFile.getSnapshot()).toEqual({ problem: 'missing', copyAt: null, unreadable: false });
    expect(drive.created).toBe(0);
    drive.files.delete('copie-novembre');
    expect(await openApp().load()).toBe(true);
    expect(drive.created).toBe(1);
  });

  it("« Ouvrir ce fichier vide » garde la copie de l'appareil 30 jours", async () => {
    const app = await phoneThenEmptyFile();
    expect(await app.controller.missing.startOver()).toBe('opened');
    await settle();
    expect(app.shown.accounts).toEqual([]);
    expect((await listSetAside('fichier-vide')).map(e => marksOf(e.data))).toEqual([['départ']]);
    expect(drive.files.get('fichier-vide')?.revision).toBe(1); // rien d'écrit
  });

  it("un autre fichier, avec des comptes : il s'ouvre, et l'ancienne copie est mise de côté", async () => {
    const first = openApp();
    await first.load();
    drive.files.delete(MAIN);
    putFile('fichier-2', docWith('ordinateur'));
    const app = openApp();
    expect(await app.load()).toBe(true);
    expect(marksOf(app.shown)).toEqual(['ordinateur']);
    expect((await listSetAside('fichier-2')).map(e => marksOf(e.data))).toEqual([['départ']]);
  });
});

describe("reprise d'une copie mensuelle, fichier disparu (AUDIT-BUG-26)", () => {
  const lost = async () => {
    const first = openApp();
    await first.load();
    drive.files.delete(MAIN);
    const app = openApp();
    await app.load();
    expect(app.controller.missingFile.getSnapshot()?.problem).toBe('missing');
    return app;
  };
  it("reprise : fichier recréé, copie de l'appareil gardée et rattachée au nouveau fichier", async () => {
    const app = await lost();
    expect(await app.controller.missing.restoreFromBackup('copie-novembre', 'de novembre')).toBe('done');
    await settle();
    expect(marksOf(app.shown)).toEqual(['novembre']);
    expect((await listSetAside(app.controller.engine.drive.fileId)).map(e => [e.fileId, marksOf(e.data)])).toEqual([
      ['fichier-2', ['départ']],
    ]);
  });
  it("copie invalide, réseau coupé, stockage plein : chacun son résultat, rien n'est créé", async () => {
    const app = await lost();
    drive.files.set('copie-novembre', { ...drive.files.get('copie-novembre')!, content: { accounts: 'non' } });
    expect(await app.controller.missing.restoreFromBackup('copie-novembre')).toBe('backup-invalid');
    drive.files.get('copie-novembre')!.damaged = true;
    expect(await app.controller.missing.restoreFromBackup('copie-novembre')).toBe('backup-invalid');
    drive.fault = 'network';
    expect(await app.controller.missing.restoreFromBackup('copie-novembre')).toBe('failed');
    drive.fault = null;
    Object.assign(drive.files.get('copie-novembre')!, { damaged: false, content: docWith('novembre') });
    storage.refuse.add(SET_ASIDE_KEY);
    expect(await app.controller.missing.restoreFromBackup('copie-novembre')).toBe('set-aside-failed');
    expect(drive.created).toBe(0);
    expect(app.controller.missingFile.getSnapshot()).not.toBeNull();
  });
  it("fichier réapparu : il s'ouvre, la copie mensuelle n'est pas reprise", async () => {
    const app = await lost();
    putFile(MAIN, docWith('départ', 'réapparu'));
    expect(await app.controller.missing.restoreFromBackup('copie-novembre')).toBe('found');
    expect(marksOf(app.shown)).toEqual(['départ', 'réapparu']);
  });
});

describe('fin de session pendant un envoi (AUDIT-DATA-13)', () => {
  it.each([
    ['écriture ordinaire', () => {}],
    [
      'fichier recréé après un 404',
      () => {
        drive.files.delete(MAIN);
      },
    ],
  ] as const)("%s : la réponse de Drive n'écrit plus rien sur l'appareil", async (_, before) => {
    const app = openApp();
    await app.load();
    app.edit('dépôt 50');
    before();
    let release = () => {};
    drive.gate = new Promise<void>(resolve => {
      release = resolve;
    });
    const sending = app.controller.saving.saveNow();
    await settle();
    app.controller.resetData({ discardUnsynced: true });
    release();
    await sending;
    await settle();
    expect([PENDING_KEY, BACKUP_KEY, OFFLINE_KEY, SET_ASIDE_KEY].map(k => storage.items.get(k) ?? null)).toEqual([
      null,
      null,
      null,
      null,
    ]);
    drive.gate = null;
    const again = openApp();
    await again.load();
    expect(again.state.localBackup).toBeNull();
  });

  it("une copie sans aucun compte n'est jamais proposée quand Drive en a", async () => {
    storage.items.set(PENDING_KEY, JSON.stringify({ savedAt: '2026-10-14T09:00:00.000Z', data: emptyData() }));
    const app = openApp();
    await app.load();
    expect(app.state.localBackup).toBeNull();
    expect(stored(PENDING_KEY)).toBeNull();
  });
});

describe('versions mises de côté et session (AUDIT-DATA-14)', () => {
  const withAside = async () => {
    const app = openApp();
    await app.load();
    app.edit('écartée');
    await app.controller.restore.restoreDriveBackup('copie-novembre');
    return app;
  };
  it('session expirée seule : elles restent, visibles avec leur fichier seulement', async () => {
    (await withAside()).controller.resetData({ sessionExpired: true });
    await settle();
    expect((await listSetAside(MAIN)).map(e => marksOf(e.data))).toEqual([['départ', 'écartée']]);
    // Un autre compte Google sur ce téléphone : son fichier à lui, rien de l'ancien.
    drive.files.clear();
    putFile('fichier-voisin', docWith('voisin'));
    const app = openApp();
    await app.load();
    expect(await app.controller.restore.listSetAsideVersions()).toEqual([]);
  });
  it('« Se déconnecter » les efface', async () => {
    (await withAside()).controller.resetData();
    await settle();
    expect(storage.items.get(SET_ASIDE_KEY)).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Chaque chemin qui remplace vos données × chaque panne.
// ---------------------------------------------------------------------------
type Fault = 'réseau coupé' | 'session expirée' | 'stockage plein';
const setFault = (f: Fault | null) => {
  drive.fault = f === 'réseau coupé' ? 'network' : f === 'session expirée' ? 'session' : null;
  storage.refuse.clear();
  if (f === 'stockage plein') storage.refuse.add(SET_ASIDE_KEY);
};
const missingApp = async () => {
  const first = openApp();
  await first.load();
  first.edit('dernière saisie');
  await first.save();
  drive.files.set('corbeille', mainFile()); // l'historique du fichier disparu reste consultable par le test…
  const trash = drive.files.get('corbeille')!;
  drive.files.delete(MAIN);
  drive.files.delete('corbeille');
  const app = openApp();
  await app.load();
  return { app, trash };
};
const PATHS: [string, () => Promise<App>, (app: App) => Promise<unknown>][] = [
  ['restaurer la copie proposée', reopenWithUnsent, app => app.controller.conflicts.restoreLocalBackup()],
  ['ignorer la copie proposée', reopenWithUnsent, app => app.controller.conflicts.dismissLocalBackup()],
  [
    'revenir à une copie mensuelle',
    reopenWithUnsent,
    app => app.controller.restore.restoreDriveBackup('copie-novembre').catch(() => 'refus'),
  ],
  [
    'importer un fichier',
    reopenWithUnsent,
    app => app.controller.restore.importData(new File([JSON.stringify(docWith('importé'))], 'x.json')),
  ],
  [
    'restaurer la sauvegarde de secours',
    reopenWithUnsent,
    app =>
      app.controller.restore
        .importData(new File([JSON.stringify(docWith('secours'))], 'x.json'), { requireSetAside: true })
        .catch(() => 'refus'),
  ],
  [
    'choisir la version de Drive',
    async () => {
      const app = openApp();
      await app.load();
      app.edit('ici');
      otherDeviceWrites('ailleurs');
      await app.save();
      return app;
    },
    app => app.controller.conflicts.resolveConflict('remote'),
  ],
  [
    "choisir la version de l'appareil",
    async () => {
      const app = openApp();
      await app.load();
      app.edit('ici');
      otherDeviceWrites('ailleurs');
      await app.save();
      return app;
    },
    app => app.controller.conflicts.resolveConflict('local'),
  ],
  [
    'relire Drive',
    async () => {
      const app = openApp();
      await app.load();
      app.edit('ici');
      otherDeviceWrites('ailleurs');
      return app;
    },
    app => app.controller.checkRemote(true),
  ],
];
const FAULTS: (Fault | null)[] = [null, 'réseau coupé', 'session expirée', 'stockage plein'];

describe('chaque remplacement, avec chaque panne : rien de saisi ne disparaît', () => {
  it.each(PATHS.flatMap(([name, prepare, run]) => FAULTS.map(f => [name, f, prepare, run] as const)))(
    '%s, %s',
    async (_, fault, prepare, run) => {
      const app = await prepare();
      const made = [...recoverable(app)];
      setFault(fault);
      await run(app);
      await settle();
      await app.save();
      expect(made.filter(m => !recoverable(app).has(m))).toEqual([]);
      // La panne passe, l'app est fermée puis rouverte.
      setFault(null);
      await app.mirror();
      const again = openApp();
      await again.load();
      expect(made.filter(m => !recoverable(again).has(m))).toEqual([]);
    },
  );

  it.each(
    (['réseau coupé', 'session expirée', 'stockage plein'] as const).flatMap(f =>
      (['restoreFromDevice', 'startOver', 'restoreFromBackup'] as const).map(a => [a, f] as const),
    ),
  )("fichier disparu, %s, %s : la copie de l'appareil reste", async (action, fault) => {
    const { app } = await missingApp();
    setFault(fault);
    const outcome =
      action === 'restoreFromBackup'
        ? await app.controller.missing.restoreFromBackup('copie-novembre')
        : await app.controller.missing[action]();
    await settle();
    expect(recoverable(app)).toContain('dernière saisie');
    if (fault !== 'stockage plein') expect(outcome).toBe('failed');
    else expect(outcome).toBe(action === 'restoreFromDevice' ? 'done' : 'set-aside-failed');
  });
});

// ---------------------------------------------------------------------------
// Suites d'actions tirées au hasard, sur le moteur complet.
// ---------------------------------------------------------------------------
const ACTIONS = [
  'saisir',
  'saisir',
  'saisir',
  'autre appareil',
  'enregistrer',
  'enregistrer',
  'relire',
  'rouvrir',
  'rouvrir',
  'restaurer la copie',
  'ignorer la copie',
  'garder ici',
  'garder Drive',
  'copie mensuelle',
  'récupérer',
  'coupure',
  'réseau',
  'déconnexion',
  'session expirée',
] as const;

describe("suites d'actions au hasard", () => {
  it("une saisie est toujours à l'écran, sur Drive ou dans une copie de l'appareil", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.constantFrom(...ACTIONS), { minLength: 4, maxLength: 14 }), async actions => {
        storage.items.clear();
        storage.refuse.clear();
        Object.assign(drive, { files: new Map(), created: 0, clock: 0, fault: null, gate: null });
        putFile(MAIN, docWith('départ'));
        putFile('copie-novembre', docWith('novembre'));
        let app = openApp();
        await app.load();
        const made: string[] = ['départ'];
        for (const action of actions) {
          const { conflicts, restore } = app.controller;
          if (action === 'saisir') {
            if (!app.controller.engine.hasData) continue; // rien d'affiché : l'app ne laisse rien saisir
            const m = `ici-${made.length}`;
            made.push(m);
            app.edit(m);
            await app.mirror();
          } else if (action === 'autre appareil') {
            const m = `ailleurs-${made.length}`;
            made.push(m);
            otherDeviceWrites(m);
          } else if (action === 'enregistrer') await app.save();
          else if (action === 'relire') await app.controller.checkRemote(true);
          else if (action === 'rouvrir') {
            app = openApp();
            await app.load();
          } else if (action === 'restaurer la copie') await conflicts.restoreLocalBackup();
          else if (action === 'ignorer la copie') await conflicts.dismissLocalBackup();
          else if (action === 'garder ici') await conflicts.resolveConflict('local');
          else if (action === 'garder Drive') await conflicts.resolveConflict('remote');
          else if (action === 'copie mensuelle')
            await restore.restoreDriveBackup('copie-novembre').catch(() => 'refus');
          else if (action === 'récupérer') {
            const [latest] = await restore.listSetAsideVersions();
            if (latest) await restore.recoverSetAside(latest.id);
          } else if (action === 'coupure') drive.fault = 'network';
          else if (action === 'réseau') drive.fault = null;
          else {
            // « Se déconnecter » efface, comme promis, les versions mises de côté ; pas les saisies jamais envoyées.
            app.controller.resetData({ sessionExpired: action === 'session expirée' });
            await settle();
            if (action === 'déconnexion') made.splice(0, made.length, ...recoverable(app));
            app = openApp();
            await app.load();
          }
          await settle();
          const kept = recoverable(app);
          expect(made.filter(m => !kept.has(m))).toEqual([]);
          // La référence correspond toujours à une version réelle du fichier.
          const { revision, canon, fileId } = app.controller.engine.drive;
          if (fileId && revision)
            expect(canonicalize(drive.files.get(fileId)?.history.get(Number(revision)))).toBe(canon);
        }
      }),
      { numRuns: 60 },
    );
  }, 60_000);
});

describe('changement de mois sans aucune saisie (AUDIT-BUG-10)', () => {
  const december = { date: '2026-12-01', totalAmount: 100, ownedAmount: 100 };
  const withHistory = (doc: AppDoc, ...days: string[]): AppDoc => ({
    ...doc,
    history: [december, ...days.map(date => ({ ...december, date }))],
  });
  /** L'ordinateur a enregistré le point de janvier daté du 1er ; le téléphone, réveillé le 2, vient d'ajouter le sien. */
  const wakeInJanuary = async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 0, 2, 9, 0));
    putFile(MAIN, withHistory(docWith('départ')));
    const phone = openApp();
    await phone.load();
    const f = mainFile();
    Object.assign(f, { content: withHistory(docWith('départ'), '2027-01-01'), revision: 2 });
    f.history.set(2, f.content);
    phone.addMonthPoint('2027-01-02');
    return phone;
  };
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['à la relecture de Drive', (app: App) => app.controller.checkRemote(true)],
    ["à l'envoi automatique", (app: App) => app.save()],
  ] as const)("%s : la version de Drive s'affiche, aucun choix demandé", async (_, act) => {
    const phone = await wakeInJanuary();
    expect(phone.controller.hasUnsyncedChanges()).toBe(false);
    await act(phone);
    await settle();
    expect(phone.state.conflict).toBe(false);
    expect(phone.shown.history.map(p => p.date)).toEqual(['2026-12-01', '2027-01-01']);
    expect(mainFile().revision).toBe(2);
    expect(stored(BACKUP_KEY)).toBeNull();
  });

  it("avec une vraie saisie en plus : l'écran de choix s'ouvre toujours", async () => {
    const phone = await wakeInJanuary();
    phone.edit('dépôt 200');
    await phone.controller.checkRemote(true);
    expect(phone.state.conflict).toBe(true);
    expect(marksOf(phone.shown)).toContain('dépôt 200');
  });

  it('seul le point du mois en cours se recalcule : un ancien mois présent ici seulement reste protégé', async () => {
    const phone = await wakeInJanuary();
    phone.addMonthPoint('2026-11-02');
    expect(phone.controller.engine.hasUserEdits()).toBe(true);
    await phone.controller.checkRemote(true);
    expect(phone.state.conflict).toBe(true);
  });

  it("le point du mois part quand même sur Drive, sans « Enregistré » : personne n'a rien saisi", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 0, 2, 9, 0));
    const app = openApp();
    await app.load();
    app.addMonthPoint('2027-01-02');
    await app.save();
    expect(app.state.lastSave).toMatchObject({ complete: true, quiet: true });
    app.edit('dépôt 200');
    await app.save();
    expect(app.state.lastSave).toMatchObject({ complete: true, quiet: false });
  });
});

describe('ce qui est vraiment sur Drive', () => {
  it("réponse d'un envoi parti avant la dernière saisie : pas encore « tout est enregistré » (AUDIT-BUG-11)", async () => {
    const app = openApp();
    await app.load();
    app.edit('livret');
    let answer = () => {};
    drive.gate = new Promise(resolve => {
      answer = resolve;
    });
    const first = app.controller.saving.saveNow();
    await settle();
    app.edit('ldds');
    drive.gate = null;
    answer();
    await first;
    expect(app.state.lastSave).toMatchObject({ complete: false });
    await app.save();
    expect(app.state.lastSave).toMatchObject({ complete: true });
    expect(marksOf(mainFile().content)).toEqual(['départ', 'livret', 'ldds']);
  });
});

describe('deux chargements qui se croisent (AUDIT-BUG-09)', () => {
  it("le réseau revient pendant l'ouverture de la copie hors ligne : la saisie faite en attendant Drive reste", async () => {
    const before = openApp();
    await before.load();
    await settle();
    const app = openApp();
    const offline = app.controller.loading.loadDriveData({ startOffline: true });
    let answer = () => {};
    drive.readGate = new Promise(resolve => {
      answer = resolve;
    });
    const online = app.controller.loading.loadDriveData(); // le réseau revient avant que la copie ne s'affiche
    await settle();
    expect(app.state.dataShown).toBe(true);
    app.edit('dépôt 80');
    drive.readGate = null;
    answer();
    expect(await offline).toBe(false);
    expect(await online).toBe(true);
    await settle();
    expect(marksOf(app.shown)).toEqual(['départ', 'dépôt 80']);
    await app.save();
    expect(marksOf(mainFile().content)).toEqual(['départ', 'dépôt 80']);
  });
});

describe("mémoire de l'appareil pleine (AUDIT-DATA-10)", () => {
  it('la copie hors ligne cède la place à la saisie', async () => {
    const app = openApp();
    await app.load();
    expect(stored(OFFLINE_KEY)).not.toBeNull();
    storage.quota = used() + 200; // plus la place d'une copie de plus
    app.edit('dépôt 200');
    await app.mirror();
    expect(marksOf((stored(BACKUP_KEY) as StoredSnapshot).data)).toEqual(['départ', 'dépôt 200']);
    expect(stored(OFFLINE_KEY)).toBeNull();
    expect(app.status.unprotected).toBe(false);
  });

  it("rien n'y fait : c'est dit, jusqu'à l'enregistrement sur Drive", async () => {
    const app = openApp();
    await app.load();
    storage.quota = 0;
    app.edit('dépôt 200');
    await app.mirror();
    expect(app.status.unprotected).toBe(true);
    await app.save();
    expect(app.status.unprotected).toBe(false);
    expect(marksOf(mainFile().content)).toEqual(['départ', 'dépôt 200']);
  });

  it("25 000 mouvements, hors ligne : la saisie survit à la fermeture de l'app", async () => {
    // Modules neufs : la clé de chiffrement créée ici ne sert pas aux autres tests, où les copies se lisent en clair.
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.resetModules();
    const create = (await import('./syncController')).createSyncController;
    storage.quota = 5_000_000; // ce qu'un navigateur accorde
    const movements = Array.from({ length: 25_000 }, (_, i) => ({
      id: `m${i}`,
      date: `2020-${String((i % 12) + 1).padStart(2, '0')}-15`,
      amount: 1,
      type: 'IN',
      label: 'Virement mensuel vers le livret',
    }));
    const base = docWith('départ');
    putFile(MAIN, {
      ...base,
      accounts: base.accounts.map(a => ({ ...a, totalAmount: 25_100, ownedAmount: 25_100, movements })),
    });
    const wait = async (ready: () => boolean) => {
      await vi.waitFor(
        () => {
          if (!ready()) throw new Error('pas encore');
        },
        { timeout: 20_000 },
      );
    };
    const first = openApp(create);
    await first.load();
    expect(first.shown.accounts[0].movements).toHaveLength(25_000);
    await wait(() => storage.items.has(OFFLINE_KEY));
    drive.fault = 'network';
    first.edit('dépôt 200');
    first.controller.secureEdits();
    await wait(() => storage.items.has(BACKUP_KEY));
    expect(first.status.unprotected).toBe(false);
    const app = openApp(create);
    await app.controller.loading.loadDriveData({ startOffline: true });
    await wait(() => app.state.localBackup !== null || marksOf(app.shown).includes('dépôt 200'));
    expect(app.shown.accounts[0].movements).toHaveLength(25_000);
  }, 60_000);
});

describe('deux onglets ouverts (AUDIT-DATA-15)', () => {
  it("l'un enregistre : la saisie de l'autre, pas encore envoyée, reste gardée", async () => {
    const [one, two] = [openApp(), openApp()];
    await one.load();
    await two.load();
    one.edit('livret');
    await one.mirror();
    two.edit('ldds');
    await two.mirror();
    await one.save();
    expect(marksOf(mainFile().content)).toEqual(['départ', 'livret']);
    // Les deux onglets sont fermés par le téléphone : l'app rouverte propose la saisie du second.
    const app = openApp();
    await app.load();
    expect(marksOf(app.state.localBackup?.data)).toEqual(['départ', 'ldds']);
  });

  it("les deux saisies survivent, dans un ordre comme dans l'autre, et rien ne s'accumule", async () => {
    const [one, two] = [openApp(), openApp()];
    await one.load();
    await two.load();
    for (const n of [1, 2, 3]) {
      one.edit(`livret ${n}`);
      await one.mirror();
      two.edit(`ldds ${n}`);
      await two.mirror();
    }
    const kept = recoverable(openApp());
    for (const mark of ['livret 3', 'ldds 3']) expect(kept).toContain(mark);
    expect(JSON.parse(storage.items.get(HELD_KEY) ?? '[]')).toHaveLength(1);
    await one.save();
    expect(storage.items.has(HELD_KEY)).toBe(false);
    expect(storage.items.has(BACKUP_KEY)).toBe(true);
  });
});

describe('deux comptes Google sur le même appareil (AUDIT-DATA-21)', () => {
  const FIRST = 'compte-1',
    SECOND = 'compte-2';
  /** Premier compte ouvert ici, avec une saisie jamais envoyée. */
  const firstAccount = async () => {
    drive.account = FIRST;
    drive.owners = new Map([
      [MAIN, FIRST],
      ['copie-novembre', FIRST],
    ]);
    const app = openApp();
    await app.load();
    app.edit('dépôt 200');
    await app.mirror();
    return app;
  };
  const secondFile = (content: unknown) => {
    putFile('fichier-2e-compte', content);
    drive.owners.set('fichier-2e-compte', SECOND);
  };
  const asideOf = (fileId: string) => listSetAside(fileId).then(list => list.flatMap(e => marksOf(e.data)));
  /** La saisie du premier compte n'est montrée nulle part au second, mais elle attend toujours son compte. */
  const hiddenButKept = async (app: App, second: string | null) => {
    expect(marksOf(app.state.localBackup?.data)).not.toContain('dépôt 200');
    expect(marksOf(app.controller.missingFile.copy()?.data)).not.toContain('dépôt 200');
    expect(marksOf(app.shown)).not.toContain('dépôt 200');
    if (second) expect(await asideOf(second)).not.toContain('dépôt 200');
    for (const [id, f] of drive.files)
      if (id !== MAIN) for (const v of f.history.values()) expect(marksOf(v)).not.toContain('dépôt 200');
    drive.account = FIRST;
    const back = openApp();
    await back.load();
    expect(marksOf(back.state.localBackup?.data)).toEqual(['départ', 'dépôt 200']);
  };

  it.each(['déconnexion', 'app fermée'])(
    "le second n'a aucun fichier (%s) : premier démarrage normal, rien ne lui est proposé",
    async how => {
      const first = await firstAccount();
      if (how === 'déconnexion') {
        first.controller.resetData();
        await settle();
      }
      drive.account = SECOND;
      const app = how === 'déconnexion' ? first : openApp();
      app.controller.forgetOfflineCopy();
      expect(await app.load()).toBe(true);
      expect(app.controller.missingFile.getSnapshot()).toBeNull();
      app.edit('du second');
      await app.mirror(); // sa première saisie ne prend pas la place de l'autre
      await app.save();
      await hiddenButKept(app, 'fichier-2');
    },
  );

  it.each([
    ['sain', docWith('à lui'), undefined],
    ['vide', docWith(), undefined],
    ['abîmé', docWith('à lui'), true],
  ] as const)(
    "le second a un fichier %s : la saisie du premier n'est ni proposée, ni effacée",
    async (_state, content, damaged) => {
      const first = await firstAccount();
      first.controller.resetData();
      await settle();
      secondFile(content);
      if (damaged) Object.assign(drive.files.get('fichier-2e-compte') ?? {}, { damaged });
      drive.account = SECOND;
      const app = openApp();
      app.controller.forgetOfflineCopy();
      expect(await app.load()).toBe(!damaged);
      if (!damaged) {
        app.edit('du second');
        await app.mirror();
        await app.save();
      }
      await hiddenButKept(app, 'fichier-2e-compte');
    },
  );

  it("session expirée pendant une saisie, puis reconnexion avec l'autre compte : la saisie attend le sien", async () => {
    const app = await firstAccount();
    secondFile(docWith('à lui'));
    drive.fault = 'session';
    app.edit('dépôt 50');
    await app.save();
    expect(app.status.sessionExpired).toBe(true);
    drive.fault = null;
    drive.account = SECOND;
    app.controller.forgetOfflineCopy();
    expect(await app.load()).toBe(true);
    expect(marksOf(app.shown)).toEqual(['à lui']);
    expect(app.state.localBackup).toBeNull();
    app.edit('du second');
    await app.mirror();
    await app.save();
    expect(marksOf(drive.files.get('fichier-2e-compte')?.content)).toEqual(['à lui', 'du second']);
    drive.account = FIRST;
    const back = openApp();
    await back.load();
    expect(marksOf(back.state.localBackup?.data)).toEqual(['départ', 'dépôt 200', 'dépôt 50']);
  });

  it.each([false, true])(
    'le second se déconnecte (sans envoyer : %s) : les saisies du premier attendent toujours, les siennes partent',
    async discardUnsynced => {
      const first = await firstAccount();
      // Deux copies du premier : une en quarantaine, une à l'abri ; et une version mise de côté.
      const again = openApp();
      await again.load();
      again.edit('dépôt 50');
      await again.mirror();
      expect(await again.controller.conflicts.dismissLocalBackup()).toBe(true);
      await settle();
      again.controller.resetData({ sessionExpired: true });
      first.controller.engine.close();
      await settle();
      expect(await asideOf(MAIN)).toContain('dépôt 200');
      secondFile(docWith('à lui'));
      drive.account = SECOND;
      const app = openApp();
      app.controller.forgetOfflineCopy();
      await app.load();
      putFile('copie-second', docWith('copie du second'));
      drive.owners.set('copie-second', SECOND);
      await app.controller.restore.restoreDriveBackup('copie-second'); // ce qu'il avait est mis de côté
      app.edit('du second');
      await app.mirror();
      expect(await asideOf('fichier-2e-compte')).toContain('à lui');
      app.controller.resetData({ discardUnsynced });
      await settle();
      expect(await asideOf('fichier-2e-compte')).toEqual(expect.not.arrayContaining(['à lui']));
      const left = [PENDING_KEY, BACKUP_KEY, HELD_KEY].map(k => storage.items.get(k) ?? '').join();
      if (discardUnsynced) expect(left).not.toContain('du second');
      else expect(left).toContain('du second');
      drive.account = FIRST;
      const back = openApp();
      await back.load();
      expect(marksOf(back.state.localBackup?.data)).toEqual(['départ', 'dépôt 50']);
      expect(await asideOf(MAIN)).toContain('dépôt 200');
    },
  );

  it("copie déjà proposée au premier : elle quitte l'écran quand le second se connecte", async () => {
    await firstAccount();
    const app = openApp();
    await app.load();
    expect(marksOf(app.state.localBackup?.data)).toContain('dépôt 200');
    secondFile(docWith('à lui'));
    drive.account = SECOND;
    await app.load();
    expect(app.state.localBackup).toBeNull();
    await hiddenButKept(app, 'fichier-2e-compte');
  });

  it.each(['sans fichier', 'avec un fichier'])(
    "un autre onglet passe au second compte (%s) : rien du premier n'est écrit chez lui",
    async kind => {
      const app = await firstAccount();
      if (kind === 'avec un fichier') secondFile(docWith('à lui'));
      drive.account = SECOND;
      const before = [...drive.files.keys()];
      await app.save();
      expect([...drive.files.keys()]).toEqual(before);
      expect(app.state.conflict).toBe(false);
      expect(app.status).toMatchObject({ sessionExpired: true, error: { reason: 'other-account', transient: false } });
      drive.account = FIRST;
      const back = openApp();
      await back.load();
      expect(marksOf(back.state.localBackup?.data)).toEqual(['départ', 'dépôt 200']);
    },
  );

  it("fichier introuvable, puis un autre onglet passe au second compte : « Restaurer la copie » n'écrit rien chez lui", async () => {
    const first = await firstAccount();
    first.controller.resetData();
    await settle();
    drive.files.delete(MAIN);
    const app = openApp();
    await app.load();
    expect(marksOf(app.controller.missingFile.copy()?.data)).toEqual(['départ', 'dépôt 200']);
    drive.account = SECOND;
    await app.controller.missing.restoreFromDevice();
    await settle();
    for (const f of drive.files.values())
      for (const v of f.history.values()) expect(marksOf(v)).not.toContain('dépôt 200');
    expect(marksOf(app.shown)).toEqual([]);
    expect(recoverable(app)).toContain('dépôt 200');
  });

  it('même compte, fichier disparu puis recréé par un autre appareil : la saisie est proposée', async () => {
    const first = await firstAccount();
    first.controller.resetData();
    await settle();
    drive.files.delete(MAIN);
    putFile('fichier-recréé', docWith('départ'));
    drive.owners.set('fichier-recréé', FIRST);
    const app = openApp();
    await app.load();
    expect(marksOf(app.state.localBackup?.data)).toEqual(['départ', 'dépôt 200']);
    await app.controller.conflicts.restoreLocalBackup();
    await settle();
  });

  it('même compte, son fichier est toujours là mais un autre est ouvert : la copie attend le sien', async () => {
    const first = await firstAccount();
    first.controller.resetData();
    await settle();
    putFile('fichier-plus-récent', docWith('autre'));
    drive.owners.set('fichier-plus-récent', FIRST);
    const app = openApp();
    await app.load();
    expect(marksOf(app.shown)).toEqual(['autre']);
    expect(app.state.localBackup).toBeNull();
    expect(recoverable(app)).toContain('dépôt 200');
  });
});

describe("copies de l'appareil : aucune ne part sans être ailleurs", () => {
  it('déconnexion juste après une saisie : la dernière est gardée, sans fausse « version jamais envoyée »', async () => {
    const app = openApp();
    await app.load();
    app.edit('un');
    await app.mirror();
    app.edit('deux');
    app.controller.resetData();
    await settle();
    expect(marksOf((stored(BACKUP_KEY) as StoredSnapshot).data)).toEqual(['départ', 'un', 'deux']);
    expect(stored(HELD_KEY)).toBeNull();
  });

  it('la même, mémoire presque pleine : la saisie remplace la copie précédente, elle ne demande pas une place de plus', async () => {
    const app = openApp();
    await app.load();
    app.edit('un');
    await app.mirror();
    storage.quota = used() + 80;
    storage.items.delete(OFFLINE_KEY);
    storage.quota = used() + 80;
    app.edit('deux');
    app.controller.resetData();
    await settle();
    expect(marksOf((stored(BACKUP_KEY) as StoredSnapshot).data)).toEqual(['départ', 'un', 'deux']);
  });

  it("hors ligne, une saisie d'un autre fichier du même compte n'est ni proposée ici, ni rattachée à celui-ci", async () => {
    drive.account = 'compte-1';
    putFile('fichier-2', docWith('second fichier'));
    const on2 = openApp();
    await on2.load(); // le plus récent est ouvert
    on2.edit('dépôt 200');
    await on2.mirror();
    otherDeviceWrites('ailleurs'); // le premier redevient le plus récent
    await openApp().load();
    drive.fault = 'network';
    const offline = openApp();
    await offline.load();
    expect(marksOf(offline.shown)).toEqual(['départ', 'ailleurs']);
    expect(offline.state.localBackup).toBeNull();
    offline.edit('hors ligne');
    await offline.mirror();
    drive.fault = null;
    drive.files.delete(MAIN);
    const back = openApp();
    await back.load();
    const proposed = [back.state.localBackup, ...(await listSetAside('fichier-2'))].flatMap(c => marksOf(c?.data));
    expect(proposed).toContain('dépôt 200');
  });

  it('copie du miroir plus ancienne que celle proposée : mise de côté, pas effacée', async () => {
    const [one, two] = [openApp(), openApp()];
    await one.load();
    await two.load();
    one.edit('miroir ancien');
    await one.mirror();
    await later();
    storage.items.set(
      PENDING_KEY,
      JSON.stringify({
        savedAt: new Date().toISOString(),
        fileId: MAIN,
        data: docWith('départ', 'quarantaine récente'),
      }),
    );
    const app = openApp();
    await app.load();
    expect(marksOf(app.state.localBackup?.data)).toContain('quarantaine récente');
    app.edit('suite');
    await app.mirror();
    await app.save();
    expect((await listSetAside(MAIN)).flatMap(e => marksOf(e.data))).toContain('miroir ancien');
  });
});
