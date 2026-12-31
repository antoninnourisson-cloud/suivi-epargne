// Faux Drive en mémoire, avec ses pannes et ses versions, pour les tests du moteur de synchronisation.
// N'importe rien de la synchronisation : `vi.mock` charge ce fichier avant elle.
import { NetworkError } from '../lib/networkError';

interface FakeFile {
  content: unknown;
  revision: number;
  modifiedTime: string;
  history: Map<number, unknown>;
  damaged?: boolean;
}
export const drive = {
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
};

/** Le module `googleDriveService` vu par l'app : à rendre par `vi.mock`. */
export const fakeDriveModule = () => {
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
};
