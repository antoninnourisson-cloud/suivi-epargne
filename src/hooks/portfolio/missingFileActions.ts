// Fichier de données introuvable, illisible ou vide sur Drive : les choix de l'utilisateur (voir
// missingFile et MissingFileDialog). Rien n'est créé ni remplacé sans son choix, et la copie de
// l'appareil est mise de côté (30 jours) avant de céder sa place à autre chose.
import { emptyData, isFromNewerApp, validateImport } from '../../lib/schema';
import { withWriteStamp } from '../../lib/writeStamp';
import { SessionClosed } from '../../lib/sync/engine';
import {
  connectedAccount,
  createConfigFile,
  findConfigFiles,
  getFileMeta,
  readConfigFile,
  updateConfigFile,
  type FileMeta,
} from '../../services/googleDriveService';
import { attachSetAside, setAsideVersion } from '../../services/setAsideVersions';
import { browserOnline, type StoredSnapshot } from './syncShared';
import { isOtherAccount, type PendingStore } from './localCopies';
import type { FindOutcome, MissingFileOutcome, MissingFileStore, ReplaceTarget } from './missingFile';
import type { SyncContext } from './syncContext';

interface MissingDeps extends SyncContext {
  pending: PendingStore;
  missingFile: MissingFileStore;
  loadDriveData: (opts?: { acceptEmpty?: boolean }) => Promise<boolean>;
}

export const createMissingFileActions = ({
  engine,
  ui,
  retries,
  docState,
  makeStamp,
  pending,
  missingFile,
  loadDriveData,
}: MissingDeps) => {
  const { dispatch } = ui;

  /** Drive a changé pendant le choix : rien n'est écrit, le chargement normal reprend (et peut reposer la question). */
  const reopen = async (): Promise<MissingFileOutcome> => ((await loadDriveData()) ? 'found' : 'failed');

  /**
   * Remplace le contenu du fichier illisible ou vide, avec contrôle de révision : seul le fichier vu tel
   * quel est remplacé (son contenu reste dans l'historique des versions de Drive). null s'il a changé.
   */
  const overwrite = async (target: ReplaceTarget, written: object): Promise<FileMeta | null> => {
    const seen = await engine.live(getFileMeta(target.fileId));
    if (target.revision === null || seen.headRevisionId !== target.revision) return null;
    return {
      headRevisionId: await engine.live(updateConfigFile(target.fileId, written, target.revision)),
      modifiedTime: null,
    };
  };

  /**
   * Écrit `data` sur Drive (nouveau fichier, ou à la place du fichier inutilisable), puis ouvre l'app
   * dessus comme après un chargement. Si un fichier est réapparu entre-temps, rien n'est écrit.
   * `keptId` : copie de l'appareil mise de côté juste avant, à rattacher au fichier. `source` : la copie de
   * l'appareil d'où vient `data`.
   */
  const recreate = async (
    data: object,
    { keptId, source }: { keptId?: string; source?: StoredSnapshot } = {},
  ): Promise<MissingFileOutcome> => {
    const target = missingFile.target();
    try {
      const [files, account] = await engine.live(Promise.all([findConfigFiles(), connectedAccount()]));
      // Un autre onglet est passé à un autre compte Google depuis la question : cette copie n'est pas à lui.
      if (source && isOtherAccount(source, { account, files: [] })) return await reopen();
      if (target ? !files.some(f => f.id === target.fileId) : files.length > 0) return await reopen();
      const stamp = makeStamp();
      const written = withWriteStamp(data, stamp);
      let fileId: string;
      // Révision lue après la création : en cas d'échec elle reste inconnue, et la prochaine
      // sauvegarde compare d'abord le contenu de Drive (jamais d'écriture à l'aveugle).
      let meta: FileMeta | null = null;
      if (target) {
        fileId = target.fileId;
        meta = await overwrite(target, written);
        if (!meta) return await reopen();
      } else {
        fileId = await engine.live(createConfigFile(written));
        try {
          meta = await engine.live(getFileMeta(fileId));
        } catch (err) {
          if (err instanceof SessionClosed) throw err;
        }
      }
      // La copie de l'appareil est ce qu'on écrit ici, ou vient d'être mise de côté par l'appelant.
      engine.showDrive(
        {
          fileId,
          account,
          revision: meta?.headRevisionId ?? null,
          content: written,
          savedAt: meta?.modifiedTime ?? stamp.at,
        },
        { kept: true },
      );
      const view = 'lastView' in data ? data.lastView : undefined;
      if (typeof view === 'string' && view) docState.setLastView(view);
      ui.setDriveFileId(fileId);
      ui.setOtherFiles(files.filter(f => f.id !== fileId));
      dispatch({ type: 'outdated', value: isFromNewerApp(written) });
      engine.markLoaded();
      ui.setOfflineDataAt(null);
      ui.setDataShown(true);
      ui.setLoadCount(n => n + 1);
      missingFile.clear();
      // Plus de chargement raté : les sauvegardes reprennent, avec contrôle de révision.
      dispatch({ type: 'load-start' });
      dispatch({ type: 'load-end' });
      if (browserOnline()) dispatch({ type: 'online' });
      retries.resetRetry();
      attach(keptId, fileId);
      void pending.dropIf(data).catch(err => {
        console.warn('Copie déjà sur Drive non effacée', err);
      }); // au pire, proposée de nouveau
      return 'done';
    } catch (error) {
      if (!(error instanceof SessionClosed)) console.error('Écriture du fichier Drive échouée', error);
      return 'failed';
    }
  };

  /** La copie mise de côté suit le fichier : sans cela, elle ne survivrait pas à une session expirée. */
  const attach = (keptId: string | undefined, fileId: string) => {
    if (keptId)
      attachSetAside(keptId, fileId).catch(err => {
        console.warn('Copie mise de côté non rattachée au fichier', err);
      });
  };

  /** Met la copie de l'appareil de côté (30 jours) avant qu'un autre contenu ne prenne sa place. */
  const keepDeviceCopy = async (label: string): Promise<{ ok: boolean; id?: string }> => {
    const copy = missingFile.copy();
    if (!copy) return { ok: true }; // rien à garder
    try {
      return {
        ok: true,
        id: await engine.live(
          setAsideVersion({
            reason: 'unsent',
            label,
            savedAt: copy.savedAt ?? null,
            account: copy.account,
            data: copy.data,
          }),
        ),
      };
    } catch (error) {
      if (!(error instanceof SessionClosed)) console.warn("Copie de l'appareil non mise de côté", error);
      return { ok: false };
    }
  };

  /** « Restaurer la copie de cet appareil » : le fichier est réécrit à partir d'elle. */
  const restoreFromDevice = async (): Promise<MissingFileOutcome> => {
    const copy = missingFile.copy();
    if (!copy || typeof copy.data !== 'object') return 'invalid';
    return recreate(copy.data, { source: copy });
  };

  /**
   * « Repartir de zéro » : un fichier vide ; ou, si Drive en a déjà un, l'ouvrir tel quel (il peut porter
   * des réglages). La copie de l'appareil est d'abord mise de côté.
   */
  const startOver = async (): Promise<MissingFileOutcome> => {
    const kept = await keepDeviceCopy('Copie de cet appareil avant de repartir de zéro');
    if (!kept.ok) return 'set-aside-failed';
    if (missingFile.getSnapshot()?.problem !== 'empty') return recreate(emptyData(), { keptId: kept.id });
    if (!(await loadDriveData({ acceptEmpty: true }))) return 'failed';
    if (engine.drive.fileId) attach(kept.id, engine.drive.fileId);
    return 'opened';
  };

  /** Une copie mensuelle Drive devient le fichier. La copie de l'appareil est d'abord mise de côté. */
  const restoreFromBackup = async (backupId: string, label?: string): Promise<MissingFileOutcome> => {
    let raw: unknown;
    try {
      raw = await engine.live(readConfigFile(backupId));
    } catch (error) {
      if (!(error instanceof SessionClosed)) console.error('Copie mensuelle non lue', error);
      return error instanceof SyntaxError ? 'backup-invalid' : 'failed';
    }
    if (!raw || typeof raw !== 'object' || validateImport(raw).length > 0) return 'backup-invalid';
    const kept = await keepDeviceCopy(`Copie de cet appareil avant le retour à la copie${label ? ` ${label}` : ''}`);
    return kept.ok ? recreate(raw, { keptId: kept.id }) : 'set-aside-failed';
  };

  /** « Chercher à nouveau » (fichier sorti de la corbeille ou réparé entre-temps). Une panne n'est pas une réponse. */
  const retryFind = async (): Promise<FindOutcome> => {
    const before = missingFile.asked();
    if (await loadDriveData()) return 'found';
    return missingFile.asked() > before ? 'still' : 'unreachable';
  };

  return { restoreFromDevice, startOver, restoreFromBackup, retryFind };
};
