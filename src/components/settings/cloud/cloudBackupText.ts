// Textes et règles d'affichage de la sauvegarde de secours (aucun état, aucun accès au réseau).
import { failureCode, FAILURE_MESSAGES, type BackupTrial, type CloudBackupStatus } from '../../../services/cloudBackup';
import { longDay, timeOf, frenchDay } from '../../../lib/format';

export const dateTimeLabel = (iso: string) => `${longDay(iso)} à ${timeOf(iso)}`;
export const errorMessage = (e: unknown) => FAILURE_MESSAGES[failureCode(e)];

/** Résumé de la carte. `enrolled` : `undefined` tant qu'on ne sait pas. */
export const cloudSummary = (
  available: boolean,
  deletion: { purgeAt: string } | null,
  enrolled: object | null | undefined,
): string | null => {
  if (!available) return null;
  if (deletion) return `Effacement des copies prévu le ${frenchDay(deletion.purgeAt)}`;
  if (enrolled === undefined) return null;
  return enrolled ? 'Secours chiffré activé' : 'Secours chiffré désactivé';
};

/** La copie choisie si elle existe encore, sinon la plus récente. */
export const pickRestoreDate = (dates: string[] | null, picked: string) =>
  dates?.includes(picked) ? picked : (dates?.[0] ?? '');

/** Échec à signaler : seulement s'il est plus récent que le dernier envoi réussi. */
export const lastFailure = ({ lastError, lastErrorAt, lastUploadAt }: CloudBackupStatus) =>
  lastError && lastErrorAt && (!lastUploadAt || lastErrorAt > lastUploadAt)
    ? { at: lastErrorAt, message: FAILURE_MESSAGES[lastError as keyof typeof FAILURE_MESSAGES] ?? lastError }
    : null;

export const codeCheckLabel = (openedAt: string | undefined, codeCheckedAt: string) =>
  openedAt && openedAt >= codeCheckedAt ? 'Dernier essai réussi' : 'Code de secours vérifié';

export const serverCopiesLine = (dates: string[], enrolled: boolean, intactAt: string | undefined) =>
  dates[0] !== undefined
    ? `${dates.length} copie${dates.length > 1 ? 's' : ''} sur le serveur, la dernière du ${longDay(dates[0])}.${enrolled && intactAt ? ` Contrôlée le ${frenchDay(intactAt)} : intacte.` : ''}`
    : 'Aucune copie sur le serveur.';

/** Le code est bon, mais la dernière copie n'a pas été ouverte : pas essayée, ou illisible. */
export const failedTrialToast = (trial: Error): { message: string; kind: 'success' | 'error' } => {
  const code = failureCode(trial);
  const notTried =
    code === 'OFFLINE' ||
    code === 'SESSION_EXPIRED' ||
    code === 'RATE_LIMITED' ||
    code === 'NO_BACKUP' ||
    code === 'SERVER';
  return {
    message: `Code de secours vérifié : c'est le bon. ${notTried ? `Copie pas essayée : ${FAILURE_MESSAGES[code]}` : `Mais la copie ne s'ouvre pas : ${FAILURE_MESSAGES[code]} Envoyez-en une nouvelle.`}`,
    kind: notTried ? 'success' : 'error',
  };
};

export const openedTrialMessage = (t: BackupTrial) =>
  `Code de secours vérifié, et la copie du ${longDay(t.date)} s'ouvre : ${t.accounts} compte${t.accounts > 1 ? 's' : ''}${t.same ? ', identique à vos données' : ''}. Prochain rappel dans un an.`;

export const disabledMessage = (copies: number, purgeAt: string | null | undefined) =>
  purgeAt
    ? `Sauvegarde de secours désactivée : ${copies} copie${copies > 1 ? 's' : ''} effacée${copies > 1 ? 's' : ''} d'ici le ${dateTimeLabel(purgeAt)}`
    : 'Sauvegarde de secours désactivée';
