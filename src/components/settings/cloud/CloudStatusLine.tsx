// Ligne d'état : activée ou non, dernier envoi, code vérifié, copies gardées par le serveur.
import React from 'react';
import type { CloudBackupStatus, getDeviceEnrollment } from '../../../services/cloudBackup';
import { backupCodeCheckDue } from '../../../lib/recoveryCodeCheck';
import { clockDate } from '../../../lib/clock';
import { longDay } from '../../../lib/format';
import { codeCheckLabel, dateTimeLabel, lastFailure, serverCopiesLine } from './cloudBackupText';

export const CloudStatusLine: React.FC<{
  enrolled: Awaited<ReturnType<typeof getDeviceEnrollment>>;
  status: CloudBackupStatus;
  dates: string[] | null;
}> = ({ enrolled, status, dates }) => {
  const failure = lastFailure(status);
  return (
    <p role="status" className="mt-3 text-sm text-on-surface">
      {enrolled ? (
        <>
          Activée sur cet appareil.{' '}
          {status.lastUploadAt
            ? `Dernier envoi : ${dateTimeLabel(status.lastUploadAt)}.`
            : "Aucun envoi pour l'instant."}
          {failure && (
            <span className="block text-error">
              Échec du dernier essai ({dateTimeLabel(failure.at)}) : {failure.message}
            </span>
          )}
        </>
      ) : (
        'Pas activée sur cet appareil.'
      )}
      {enrolled &&
        (backupCodeCheckDue(enrolled, clockDate()) ? (
          <span className="block font-medium text-attention">
            Votre code de secours n'a pas été retapé depuis un an : vérifiez qu'il est toujours à portée de main.
          </span>
        ) : (
          enrolled.codeCheckedAt && (
            <span className="block text-on-surface-variant">
              {codeCheckLabel(status.openedAt, enrolled.codeCheckedAt)} le {longDay(enrolled.codeCheckedAt)}.
            </span>
          )
        ))}
      {dates && (
        <span className="block text-on-surface-variant">{serverCopiesLine(dates, !!enrolled, status.intactAt)}</span>
      )}
    </p>
  );
};
