// Remplacer les données affichées par une autre version : import d'un fichier, copie
// mensuelle Drive, version mise de côté. Le moteur met TOUJOURS les données actuelles de côté
// d'abord (30 jours, chiffrées, voir engine.replace) : chaque remplacement se défait. La
// sauvegarde automatique envoie ensuite la nouvelle version, avec contrôle de révision.
import { IMPORT_MAX_BYTES, IMPORT_TOO_LARGE_MESSAGE, validateImport } from '../../lib/schema';
import { unreadableEntries } from '../../lib/schemaLists';
import { clearSetAside, getSetAside, removeSetAside, listSetAside } from '../../services/setAsideVersions';
import { listBackups, readConfigFile, type DriveBackup } from '../../services/googleDriveService';
import type { ImportOutcome } from './syncShared';
import { NOT_LOADED_MESSAGE } from '../../lib/restoreMessages';
import type { SyncContext } from './syncContext';

/** Une clé Picker déjà réglée n'est jamais remplacée par celle d'un fichier importé (il peut être piégé). */
const withPickerKey = (parsed: unknown, key: string | undefined): unknown => {
  if (!key || !parsed || typeof parsed !== 'object') return parsed;
  const config = 'config' in parsed && parsed.config && typeof parsed.config === 'object' ? parsed.config : {};
  return { ...parsed, config: { ...config, pickerApiKey: key } };
};

interface RestoreDeps extends Pick<SyncContext, 'engine' | 'docState'> {
  /** Voir syncController : true une fois l'état affiché sur Drive ou dans le miroir. */
  secureShown: () => Promise<boolean>;
}

export const createRestoreActions = ({ engine, docState, secureShown }: RestoreDeps) => {
  /**
   * Import d'un fichier local. Le fichier est contrôlé avant de remplacer quoi que ce soit, et
   * les données actuelles sont d'abord mises de côté (récupérables 30 jours).
   * `requireSetAside` (restauration de la sauvegarde de secours, qui le promet) : si elles ne
   * peuvent pas l'être, rien n'est remplacé et l'erreur SET_ASIDE_FAILED est levée. Sinon
   * (import d'un fichier), la mise de côté est tentée sans bloquer l'import.
   * Renvoie l'identifiant de la version mise de côté (`undoId`) : « Annuler » la remet
   * (`recoverSetAside`).
   */
  const importData = async (file: File, opts?: { requireSetAside?: boolean }): Promise<ImportOutcome> => {
    // Refus AVANT toute lecture : un fichier énorme ne doit pas être chargé en mémoire.
    if (file.size > IMPORT_MAX_BYTES) return { ok: false, error: IMPORT_TOO_LARGE_MESSAGE };
    try {
      const parsed: unknown = JSON.parse(await file.text());
      const errors = validateImport(parsed);
      if (errors.length > 0) {
        console.error('Import refusé', errors);
        return { ok: false };
      }
      // La clé Gemini d'un fichier importé n'est jamais reprise non plus (voir applyData).
      const done = await engine.replace(
        withPickerKey(parsed, docState.docRef.current.config.pickerApiKey),
        opts?.requireSetAside
          ? { reason: 'restore', label: 'Vos données avant le retour à une copie de secours' }
          : { reason: 'import', label: 'Vos données avant un import', optional: true },
      );
      if (!done.ok) {
        if (done.why === 'not-loaded') return { ok: false, error: NOT_LOADED_MESSAGE };
        throw new Error('SET_ASIDE_FAILED');
      }
      const unreadable = unreadableEntries(parsed);
      return { ok: true, undoId: done.undoId, ...(unreadable.length > 0 ? { unreadable } : {}) };
    } catch (e) {
      if (e instanceof Error && e.message === 'SET_ASIDE_FAILED') throw e; // rien n'a été remplacé
      console.error('Import échoué', e);
      return { ok: false };
    }
  };

  // --- COPIES MENSUELLES DRIVE ---
  const listDriveBackups = (): Promise<DriveBackup[]> => listBackups();
  /**
   * Revient à une copie mensuelle. Les données actuelles sont d'abord mises de côté : la
   * restauration se défait (`recoverSetAside` avec l'identifiant renvoyé). Si elles ne
   * peuvent pas l'être, rien n'est remplacé (erreur SET_ASIDE_FAILED).
   */
  const restoreDriveBackup = async (id: string, label?: string): Promise<string> => {
    const raw: unknown = await readConfigFile(id);
    if (validateImport(raw).length > 0) throw new Error('BACKUP_INVALID');
    const done = await engine.replace(raw, {
      reason: 'restore',
      label: `Vos données avant le retour à la copie${label ? ` ${label}` : ''}`,
    });
    if (!done.ok) throw new Error(done.why === 'not-loaded' ? 'NOT_LOADED' : 'SET_ASIDE_FAILED');
    return done.undoId ?? '';
  };

  /** Versions mises de côté pour le fichier ouvert (les plus récentes d'abord). Lève si elles sont illisibles. */
  const listSetAsideVersions = () => (engine.hasData ? listSetAside(engine.drive.fileId) : Promise.resolve([])); // sans fichier ouvert, celles de quel compte ?
  /** Versions devenues illisibles : effacées à la demande, pour que les mises de côté redeviennent possibles. */
  const clearSetAsideVersions = () => clearSetAside();
  /**
   * Remet une version mise de côté. L'état actuel est mis de côté à son tour (on peut donc
   * revenir en arrière) ; false si la version est illisible ou si l'état actuel n'a pas pu
   * être gardé (rien n'est alors remplacé).
   */
  const recoverSetAside = async (entryId: string): Promise<boolean> => {
    const entry = await getSetAside(entryId);
    if (!entry || validateImport(entry.data).length > 0) return false;
    const done = await engine.replace(entry.data, {
      reason: 'recover',
      label: "Vos données avant la récupération d'une version mise de côté",
    });
    if (!done.ok) return false;
    // Elle ne quitte la liste qu'une fois à l'abri ailleurs (sinon elle y reste, en double : sans conséquence).
    try {
      if (await secureShown()) await removeSetAside(entryId);
    } catch (err) {
      console.warn('Version récupérée, encore dans la liste', err);
    }
    return true;
  };

  return {
    importData,
    listDriveBackups,
    restoreDriveBackup,
    listSetAsideVersions,
    clearSetAsideVersions,
    recoverSetAside,
  };
};
