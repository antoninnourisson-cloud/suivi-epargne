// Panneau de Paramètres « Sauvegarde de secours chiffrée » : mise en page, un composant par mode.
import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { Term } from '../../glossary/Term';
import { Disclosure } from '../../pilot/Disclosure';
import { LoadFailure, StateView } from '../../ui';
import { CardSubheading, Hint } from '../SettingsCard';
import { RecoveryCodeCheck } from '../RecoveryCodeCheck';
import { useCloudBackupPanel, type CloudBackupPanelProps } from './useCloudBackupPanel';
import { errorMessage } from './cloudBackupText';
import { CloudDeletionNotice } from './CloudDeletionNotice';
import { CloudStatusLine } from './CloudStatusLine';
import { CloudIdleActions } from './CloudIdleActions';
import { CloudNewCode } from './CloudNewCode';
import { CloudJoinForm } from './CloudJoinForm';
import { CloudRestoreForm } from './CloudRestoreForm';
import { CloudCheckForm } from './CloudCheckForm';

/**
 * Sauvegarde de secours chiffrée de bout en bout, gardée par le serveur (conservation
 * échelonnée, effacement différé de 7 jours). Le code de secours n'est montré qu'UNE fois,
 * et n'est activé qu'après en avoir recopié deux groupes ; la restauration passe par le même contrôle qu'un
 * import de fichier (validateImport, puis migrate dans importData), qui met d'abord les
 * données actuelles de côté et ne remplace rien s'il ne le peut pas (SET_ASIDE_FAILED).
 */
export const CloudBackupPanel: React.FC<CloudBackupPanelProps> = props => {
  const panel = useCloudBackupPanel(props);
  const { device, copies, deletion, dates, mode, newCode, busy, error, reset } = panel;

  if (!panel.available) return null;

  const form = {
    codeInput: panel.codeInput,
    onCodeChange: panel.setCodeInput,
    error,
    busy,
    onCancel: reset,
  };

  return (
    <div className="pt-5 mt-5 border-t border-outline-variant" data-testid="cloud-backup-panel">
      <CardSubheading icon={ShieldCheck}>Sauvegarde de secours chiffrée</CardSubheading>
      <Hint className="mt-1">
        Une <Term id="copie-secours">copie que seul votre code de secours peut rouvrir</Term>, au cas où le fichier
        Drive serait perdu.
      </Hint>
      <Disclosure title="En savoir plus" appearance="inline" headingLevel={4}>
        <Hint>
          Une copie part au plus une fois par semaine, si vos données ont changé. Le serveur garde les copies récentes
          et au moins une par mois sur un an. Il ne les efface jamais sur-le-champ : vous avez 7 jours pour annuler.
        </Hint>
      </Disclosure>

      {deletion && <CloudDeletionNotice deletion={deletion} busy={busy} onCancel={panel.cancelDeletion} />}

      <StateView of={device} onRetry={panel.retryDevice} failed={errorMessage}>
        {enrolled => (
          <>
            <CloudStatusLine enrolled={enrolled} status={panel.status} dates={dates} />

            {copies.state === 'failed' && (
              <LoadFailure onRetry={panel.retryCopies}>
                Les copies gardées par le serveur n'ont pas pu être lues : {errorMessage(copies.error)} Il en existe
                peut-être.
              </LoadFailure>
            )}

            {mode === 'idle' && (
              <CloudIdleActions
                enrolled={!!enrolled}
                maybeCopies={panel.maybeCopies}
                busy={busy}
                onSendNow={panel.sendNow}
                onCheck={() => panel.openMode('check')}
                onRestore={panel.startRestore}
                onDisable={panel.disable}
                onEnable={panel.startEnable}
                onJoin={() => panel.openMode('join')}
              />
            )}

            {mode === 'newCode' && newCode && (
              <CloudNewCode
                code={newCode}
                hasCopies={panel.hasCopies}
                copied={panel.copied}
                busy={busy}
                onCopy={panel.copyCode}
                onSaved={() => {
                  panel.setError(null);
                  panel.setMode('verify');
                }}
                onCancel={reset}
              />
            )}

            {mode === 'verify' && newCode && (
              <RecoveryCodeCheck
                code={newCode}
                busy={busy}
                onConfirmed={() => {
                  void panel.confirmSaved();
                }}
                onShowAgain={() => panel.setMode('newCode')}
                onCancel={reset}
              />
            )}

            {mode === 'join' && <CloudJoinForm {...form} onSubmit={panel.join} />}
            {mode === 'restore' && (
              <CloudRestoreForm
                {...form}
                dates={dates}
                restoreDate={panel.restoreDate}
                onDateChange={panel.setRestoreDate}
                onSubmit={panel.restore}
              />
            )}
            {mode === 'check' && <CloudCheckForm {...form} onSubmit={panel.checkCode} />}

            {error && mode !== 'join' && mode !== 'restore' && mode !== 'check' && (
              <p role="alert" className="mt-2 text-xs font-medium text-error">
                {error}
              </p>
            )}
          </>
        )}
      </StateView>
    </div>
  );
};
