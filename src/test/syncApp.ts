// L'app et son appareil, réduits à l'essentiel pour les tests du moteur de synchronisation : un stockage en
// mémoire, une app qu'on ouvre, qu'on ferme et qu'on rouvre, et le faux Drive (fakeDriveService).
import { afterEach, beforeEach, vi } from 'vitest';
import type { SetStateAction } from 'react';
import { clockMs } from '../lib/clock';
import { emptyData, migrate } from '../lib/schema';
import { initialSyncStatus, syncReducer } from '../lib/sync/syncStatus';
import type { AppDoc } from '../types';
import { withPortfolioPoint } from '../lib/monthlyPoints';
import { createSyncController, type SyncController } from '../hooks/portfolio/syncController';
import type { LastSave, StatusSnapshot } from '../hooks/portfolio/syncContext';
import type { StoredSnapshot } from '../hooks/portfolio/syncShared';
import { BACKUP_KEY, HELD_KEY, OFFLINE_KEY, PENDING_KEY } from '../hooks/portfolio/keys';
import { drive } from './fakeDriveService';

export const SET_ASIDE_KEY = 'suivi_epargne_set_aside';
export const MAIN = 'fichier-1';

/** Un document avec un compte, reconnaissable à ses marques (une par saisie, gardées comme charges fixes). */
export const docWith = (...marks: string[]): AppDoc =>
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
export const marksOf = (data: unknown): string[] =>
  data && typeof data === 'object' && 'expenses' in data && Array.isArray(data.expenses)
    ? data.expenses.flatMap((e: unknown) => (e && typeof e === 'object' && 'id' in e ? [String(e.id)] : []))
    : [];

// --- stockage du navigateur, en mémoire
export const storage = { items: new Map<string, string>(), refuse: new Set<string>(), quota: Infinity };
export const used = () => [...storage.items].reduce((n, [k, v]) => n + k.length + v.length, 0);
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
export const stored = (key: string): unknown => {
  const raw = storage.items.get(key);
  return raw ? (JSON.parse(raw) as unknown) : null;
};

/** L'app ouverte sur cet appareil : le moteur et un écran réduit à des variables. */
export const openApp = (create: typeof createSyncController = createSyncController) => {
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
export type App = ReturnType<typeof openApp>;
/** Les écritures locales chiffrées ne sont pas attendues par l'app : on leur laisse le temps d'arriver. */
export const settle = async () => {
  for (let i = 0; i < 6; i++) await new Promise(resolve => setImmediate(resolve));
};

/** Laisse l'horloge avancer : deux copies écrites à la suite n'ont pas la même date. */
export const later = async () => {
  const from = clockMs();
  while (clockMs() <= from) await new Promise(resolve => setImmediate(resolve));
};

export const mainFile = () => {
  const f = drive.files.get(MAIN);
  if (!f) throw new Error('fichier principal absent');
  return f;
};
/** Tout ce dont une marque peut encore revenir : écran, Drive (historique compris), copies de l'appareil. */
export const recoverable = (app: App): Set<string> => {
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
export const otherDeviceWrites = (mark: string) => {
  const f = mainFile();
  const content = docWith(...marksOf(f.content), mark);
  Object.assign(f, {
    content,
    revision: f.revision + 1,
    modifiedTime: new Date(Date.UTC(2026, 9, 14, 8, 0, drive.clock++)).toISOString(),
  });
  f.history.set(f.revision, content);
};
export const putFile = (id: string, content: unknown) =>
  drive.files.set(id, {
    content,
    revision: 1,
    modifiedTime: new Date(Date.UTC(2026, 9, 14, 8, 0, drive.clock++)).toISOString(),
    history: new Map([[1, content]]),
  });

/** À appeler en tête d'un fichier de test : Drive, stockage et console remis à neuf avant chaque test. */
export const freshDevice = () => {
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
};
