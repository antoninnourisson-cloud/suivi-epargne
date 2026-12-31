// Panneaux de Paramètres liés à la sécurité et à la sauvegarde : copies mensuelles Drive,
// sauvegarde de secours chiffrée, appareils et données gardés par le serveur, modèle Gemini.
// Ils s'affichent dans les cartes repliables de l'écran (voir settings/SettingsCard) et y
// signalent leur état pour le résumé de la carte (useCardSummary).
import { clockDate } from '../lib/clock';
import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArchiveRestore,
  Smartphone,
  Loader2,
  Trash2,
  LogOut,
  Activity,
  ShieldCheck,
  Copy,
  CloudUpload,
  CloudDownload,
  KeyRound,
} from 'lucide-react';
import type { DriveBackup } from '../services/googleDriveService';
import type { GlobalAppData } from '../types';
import {
  isCloudBackupAvailable,
  getDeviceEnrollment,
  getServerBackups,
  readStatus,
  generateRecoveryCode,
  enableWithNewCode,
  enableWithExistingCode,
  uploadNow,
  decryptServerBackup,
  disableAndScheduleDeletion,
  cancelServerDeletion,
  failureCode,
  FAILURE_MESSAGES,
  verifyRecoveryCode,
  tryBackup,
  type BackupTrial,
  type CloudBackupStatus,
} from '../services/cloudBackup';
import { backupCodeCheckDue, type BackupEnrollment } from '../lib/recoveryCodeCheck';
import { RecoveryCodeCheck, DownloadCodeButton } from './settings/RecoveryCodeCheck';
import { ServerSessionsList } from './settings/ServerSessionsList';
import { validateImport } from '../lib/schema';
import { Button, IconButton, LoadFailure, TextField } from './ui';
import {
  isBackendEnabled,
  listPushDevices,
  removePushDevice,
  logoutAllDevices,
  deleteServerAccount,
  getServerHealth,
  PushDevice,
} from '../services/backendService';
import { DEFAULT_GEMINI_MODEL, getGeminiModelOverride, setGeminiModelOverride } from '../services/geminiModel';
import { useToast } from './Toast';
import { CardSubheading, Hint, Notice, useCardSummary } from './settings/SettingsCard';
import { SwitchRow } from './settings/fields';
import { MonthlyCopies } from './sync/MonthlyCopies';
import { useLoaded } from '../hooks/useLoaded';
import { restoreFailureMessage } from '../lib/restoreMessages';
import {
  attemptMonthlyBackup,
  monthlyBackupMessage,
  monthlyBackupProblem,
  subscribeMonthlyBackup,
} from '../hooks/portfolio/monthlyBackup';
import { ignore } from '../lib/ignore';

const shortDay = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

/**
 * Copies mensuelles du fichier sur Drive, restaurables en un clic (après confirmation). Les
 * données actuelles sont d'abord mises de côté : « Annuler » dans le message qui suit, ou
 * « Versions mises de côté » pendant 30 jours.
 */
export const DriveBackupsPanel: React.FC<{
  list: () => Promise<DriveBackup[]>;
  /** Restaure ; renvoie de quoi annuler (identifiant de la version mise de côté). */
  restore: (id: string, label: string) => Promise<string | void>;
  /** Annule une restauration (remet la version mise de côté). */
  undo?: (undoId: string) => Promise<boolean>;
  confirm: (title: string, message: string, onOk: () => void | Promise<void>, confirmLabel?: string) => void;
  /** Données à copier pour « Réessayer maintenant » (sans elles, le bouton n'est pas proposé). */
  getData?: () => GlobalAppData;
}> = ({ list, restore, undo, confirm, getData }) => {
  const toast = useToast();
  const { result: copies, reload, retry } = useLoaded(list);
  const [busy, setBusy] = useState(false);
  const [retrying, setRetrying] = useState(false);
  // Copie mensuelle en échec depuis plus de 45 jours : dite clairement, avec un nouvel essai à la demande.
  const [problem, setProblem] = useState(() => monthlyBackupProblem());
  useEffect(() => subscribeMonthlyBackup(() => setProblem(monthlyBackupProblem())), []);
  const retryNow = async () => {
    if (!getData) return;
    setRetrying(true);
    try {
      const ok = await attemptMonthlyBackup(getData(), { force: true });
      toast?.(
        ok
          ? { message: 'Copie mensuelle créée sur Drive', kind: 'success' }
          : { message: "La copie n'a pas pu être faite. Pécule réessaiera demain.", kind: 'error' },
      );
      if (ok) await reload();
    } finally {
      setRetrying(false);
    }
  };
  const latest =
    copies.state === 'ready'
      ? copies.value.reduce<string | null>((last, b) => (last && last > b.createdTime ? last : b.createdTime), null)
      : null;
  // Liste illisible : pas de résumé, plutôt qu'un « pas encore de copie » peut-être faux.
  useCardSummary(
    'drive',
    copies.state !== 'ready'
      ? null
      : latest
        ? `Dernière copie Drive : ${shortDay(latest)}`
        : 'Pas encore de copie Drive',
  );
  const goBack = async (id: string, of: string) => {
    setBusy(true);
    try {
      const undoId = await restore(id, of);
      toast?.({
        message: `Copie ${of} restaurée`,
        kind: 'success',
        action:
          undoId && undo
            ? {
                label: 'Annuler',
                onClick: () => {
                  void undo(undoId).then(ok =>
                    toast?.(
                      ok
                        ? { message: 'Restauration annulée', kind: 'success' }
                        : { message: 'Annulation impossible : voyez « Versions mises de côté ».', kind: 'error' },
                    ),
                  );
                },
              }
            : undefined,
      });
    } catch (e) {
      toast?.({
        message: restoreFailureMessage(e, {
          invalid: "Copie illisible : rien n'a été remplacé.",
          unreachable:
            "La copie n'a pas pu être lue sur Drive pour l'instant : rien n'a été remplacé. Réessayez dans un moment.",
        }),
        kind: 'error',
      });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="pt-5 mt-5 border-t border-outline-variant">
      <CardSubheading icon={ArchiveRestore}>Copies mensuelles sur Drive</CardSubheading>
      <Hint className="mt-1">
        Une copie complète est créée au premier enregistrement de chaque mois ; les 12 dernières sont gardées.
        Choisissez un mois pour y revenir.
      </Hint>
      {problem && (
        <Notice tone="warning" icon={AlertTriangle} className="mt-3">
          <p role="status">{monthlyBackupMessage(problem)}</p>
          {getData && (
            <Button
              variant="tonal"
              className="mt-2"
              onClick={() => {
                void retryNow();
              }}
              disabled={retrying}
            >
              {retrying && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />} Réessayer maintenant
            </Button>
          )}
        </Notice>
      )}
      <MonthlyCopies
        copies={copies}
        onRetry={retry}
        busy={busy}
        confirm={confirm}
        onChoose={goBack}
        empty="Pas encore de copie : la première sera créée au prochain enregistrement."
        consequence="Toutes vos données actuelles seront remplacées par cette copie, puis enregistrées sur Drive. Elles sont d'abord mises de côté sur cet appareil : vous pourrez annuler juste après, ou les récupérer pendant 30 jours (« Versions mises de côté »)."
      />
    </div>
  );
};

const dayLabel = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const dateTimeLabel = (iso: string) => new Date(iso).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
const errorMessage = (e: unknown) => FAILURE_MESSAGES[failureCode(e)];

type CloudMode = 'idle' | 'newCode' | 'verify' | 'join' | 'restore' | 'check';

/**
 * Sauvegarde de secours chiffrée de bout en bout, gardée par le serveur (conservation
 * échelonnée, effacement différé de 7 jours). Le code de secours n'est montré qu'UNE fois,
 * et n'est activé qu'après en avoir recopié deux groupes ; la restauration passe par le même contrôle qu'un
 * import de fichier (validateImport, puis migrate dans importData), qui met d'abord les
 * données actuelles de côté et ne remplace rien s'il ne le peut pas (SET_ASIDE_FAILED).
 */
export const CloudBackupPanel: React.FC<{
  getData: () => GlobalAppData;
  /** `undoId` : version mise de côté juste avant (« Annuler » la remet, via `undo`). */
  onImport: (
    file: File,
    opts?: { requireSetAside?: boolean },
  ) => Promise<{ ok: boolean; undoId?: string; error?: string }>;
  undo?: (undoId: string) => Promise<boolean>;
  confirm: (
    title: string,
    message: string,
    onOk: () => void | Promise<void>,
    danger?: boolean,
    confirmLabel?: string,
  ) => void;
}> = ({ getData, onImport, undo, confirm }) => {
  const toast = useToast();
  const [available] = useState(isCloudBackupAvailable);
  const [enrolled, setEnrolled] = useState<BackupEnrollment | null | undefined>(undefined);
  const { result: copies, reload: reloadCopies, retry: retryCopies } = useLoaded(getServerBackups, available);
  const deletion = copies.state === 'ready' ? copies.value.deletion : null;
  const dates = copies.state === 'ready' ? copies.value.dates : null;
  const [status, setStatus] = useState<CloudBackupStatus>(readStatus);
  const [mode, setMode] = useState<CloudMode>('idle');
  const [newCode, setNewCode] = useState<string | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [pickedDate, setRestoreDate] = useState('');
  const restoreDate = dates?.includes(pickedDate) ? pickedDate : (dates?.[0] ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const refreshDevice = useCallback(() => {
    void getDeviceEnrollment().then(setEnrolled);
    setStatus(readStatus());
  }, []);
  useEffect(() => {
    if (available) refreshDevice();
  }, [available, refreshDevice]);
  const refresh = () => {
    refreshDevice();
    void reloadCopies();
  };
  // Un effacement programmé passe avant tout le reste dans le résumé : visible carte fermée.
  useCardSummary(
    'cloud',
    !available
      ? null
      : deletion
        ? `Effacement des copies prévu le ${new Date(deletion.purgeAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`
        : enrolled === undefined
          ? null
          : enrolled
            ? 'Secours chiffré activé'
            : 'Secours chiffré désactivé',
  );

  if (!available) return null;

  const reset = () => {
    setMode('idle');
    setNewCode(null);
    setCodeInput('');
    setError(null);
    setCopied(false);
  };
  const run = async (action: () => Promise<void>, { reread = true } = {}) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      if (reread) refresh();
    }
  };

  const startEnable = () => {
    reset();
    setNewCode(generateRecoveryCode().code);
    setMode('newCode');
  };
  const copyCode = async () => {
    if (!newCode) return;
    try {
      await navigator.clipboard.writeText(newCode);
      setCopied(true);
    } catch {
      setError('Copie impossible : recopiez le code à la main.');
    }
  };
  // « Je l'ai noté » : d'abord recopier deux groupes du code (RecoveryCodeCheck), puis activer.
  const confirmSaved = () =>
    run(async () => {
      await enableWithNewCode(newCode!);
      reset();
      try {
        await uploadNow(getData());
        toast?.({ message: 'Sauvegarde de secours activée et première copie envoyée', kind: 'success' });
      } catch (e) {
        toast?.({ message: `Sauvegarde activée, mais le premier envoi a échoué : ${errorMessage(e)}`, kind: 'error' });
      }
    });
  const join = () =>
    run(async () => {
      await enableWithExistingCode(codeInput);
      reset();
      toast?.({ message: 'Sauvegarde de secours activée sur cet appareil', kind: 'success' });
    });
  // Vérification annuelle : le code retapé est comparé sur l'appareil (rien n'est envoyé).
  const checkCode = () =>
    run(async () => {
      if (!(await verifyRecoveryCode(codeInput))) {
        setError(
          'Ce code ne correspond pas à la sauvegarde de cet appareil. Code perdu ? Désactivez puis réactivez la sauvegarde pour en créer un nouveau.',
        );
        return;
      }
      // Le bon code : on ouvre pour de bon la dernière copie. Sans copie ou sans réseau, le code reste vérifié.
      const trial = await tryBackup(codeInput, getData()).catch((e: unknown) => e);
      reset();
      if (trial instanceof Error) {
        const code = failureCode(trial);
        const notTried =
          code === 'OFFLINE' ||
          code === 'SESSION_EXPIRED' ||
          code === 'RATE_LIMITED' ||
          code === 'NO_BACKUP' ||
          code === 'SERVER';
        toast?.({
          message: `Code de secours vérifié : c'est le bon. ${notTried ? `Copie pas essayée : ${FAILURE_MESSAGES[code]}` : `Mais la copie ne s'ouvre pas : ${FAILURE_MESSAGES[code]} Envoyez-en une nouvelle.`}`,
          kind: notTried ? 'success' : 'error',
        });
        return;
      }
      const t = trial as BackupTrial;
      toast?.({
        message: `Code de secours vérifié, et la copie du ${dayLabel(t.date)} s'ouvre : ${t.accounts} compte${t.accounts > 1 ? 's' : ''}${t.same ? ', identique à vos données' : ''}. Prochain rappel dans un an.`,
        kind: 'success',
      });
    });
  const sendNow = () =>
    run(async () => {
      await uploadNow(getData());
      toast?.({ message: 'Copie de secours envoyée', kind: 'success' });
    });
  const restore = () =>
    run(async () => {
      const json = await decryptServerBackup(restoreDate, codeInput);
      let parsed: unknown;
      try {
        parsed = JSON.parse(json);
      } catch (e) {
        parsed = ignore('JSON illisible : dit juste après', null)(e);
      }
      if (validateImport(parsed).length > 0) {
        setError("Copie déchiffrée mais illisible par cette version de Pécule : rien n'a été remplacé.");
        return;
      }
      const label = dayLabel(restoreDate);
      confirm(
        `Remplacer vos données par la copie du ${label} ?`,
        "Toutes vos données actuelles (comptes, mouvements, fiches de paie, réglages) seront remplacées par cette copie, puis enregistrées sur Drive. Elles sont d'abord mises de côté sur cet appareil : vous pourrez annuler juste après, ou les récupérer pendant 30 jours (« Versions mises de côté »).",
        async () => {
          let outcome: { ok: boolean; undoId?: string; error?: string };
          try {
            outcome = await onImport(
              new File([json], `pecule-secours-${restoreDate}.json`, { type: 'application/json' }),
              { requireSetAside: true },
            );
          } catch (e) {
            // La promesse « mises de côté d'abord » ne peut pas être tenue : rien n'est remplacé.
            toast?.({
              message: restoreFailureMessage(e, {
                invalid: "Copie refusée : rien n'a été remplacé.",
                unreachable: "Copie refusée : rien n'a été remplacé.",
              }),
              kind: 'error',
            });
            return;
          }
          const { undoId } = outcome;
          if (outcome.ok) {
            reset();
            toast?.({
              message: `Copie de secours du ${label} restaurée`,
              kind: 'success',
              action:
                undoId && undo
                  ? {
                      label: 'Annuler',
                      onClick: () => {
                        void undo(undoId).then(done =>
                          toast?.(
                            done
                              ? { message: 'Restauration annulée', kind: 'success' }
                              : { message: 'Annulation impossible : voyez « Versions mises de côté ».', kind: 'error' },
                          ),
                        );
                      },
                    }
                  : undefined,
            });
          } else toast?.({ message: outcome.error ?? "Copie refusée : rien n'a été remplacé.", kind: 'error' });
        },
        true,
        `Remplacer par la copie du ${label}`,
      );
    });
  const disable = () =>
    confirm(
      'Désactiver la sauvegarde de secours ?',
      "Cet appareil n'enverra plus de copie. Les copies chiffrées gardées par le serveur seront effacées dans 7 jours : d'ici là, vous pourrez annuler cet effacement ici, et vos appareils qui reçoivent les notifications en sont prévenus. Votre fichier Drive et ses copies mensuelles ne changent pas.",
      () =>
        run(async () => {
          const { copies, purgeAt } = await disableAndScheduleDeletion();
          reset();
          toast?.({
            message: purgeAt
              ? `Sauvegarde de secours désactivée : ${copies} copie${copies > 1 ? 's' : ''} effacée${copies > 1 ? 's' : ''} d'ici le ${dateTimeLabel(purgeAt)}`
              : 'Sauvegarde de secours désactivée',
            kind: 'success',
          });
        }),
      true,
    );
  const cancelDeletion = () =>
    run(async () => {
      await cancelServerDeletion();
      toast?.({ message: 'Effacement des copies de secours annulé', kind: 'success' });
    });

  const hasCopies = !!dates && dates.length > 0;
  // Liste illisible : on ne sait pas s'il y a des copies, « Restaurer » reste donc proposé (il relit d'abord la liste).
  const maybeCopies = hasCopies || copies.state === 'failed';
  const startRestore = () => {
    reset();
    if (hasCopies) {
      setMode('restore');
      return;
    }
    void run(
      async () => {
        const known = await retryCopies();
        if (known.state !== 'ready') return; // le message d'échec est toujours là
        if (known.value.dates.length > 0) setMode('restore');
        else toast?.({ message: FAILURE_MESSAGES.NO_BACKUP, kind: 'info' });
      },
      { reread: false },
    );
  };

  return (
    <div className="pt-5 mt-5 border-t border-outline-variant" data-testid="cloud-backup-panel">
      <CardSubheading icon={ShieldCheck}>Sauvegarde de secours chiffrée</CardSubheading>
      <Hint className="mt-1">
        Une copie de vos données, chiffrée sur cet appareil avant l'envoi, gardée par le serveur de Pécule au cas où le
        fichier Drive serait abîmé ou supprimé. Le serveur ne peut pas la lire : seul votre{' '}
        <strong className="font-medium text-on-surface">code de secours</strong> permet de la déchiffrer. Envoi
        automatique au plus une fois par semaine si vos données ont changé ; le serveur garde les copies récentes et au
        moins une par mois sur un an, et ne les efface jamais sur-le-champ (7 jours de délai, annulable).
      </Hint>

      {deletion && (
        <Notice tone="error" className="mt-3 p-4!">
          <p className="text-sm font-medium">Effacement des copies programmé</p>
          <p className="mt-1">
            Demandé le {dateTimeLabel(deletion.requestedAt)}. Les copies présentes à cette date seront effacées d'ici le{' '}
            {dateTimeLabel(deletion.purgeAt)} ; celles envoyées depuis ne sont pas concernées. Ce n'est pas vous ?
            Annulez l'effacement, puis déconnectez les appareils que vous ne reconnaissez pas.
          </p>
          <Button variant="tonal" className="mt-3" onClick={cancelDeletion} disabled={busy}>
            Annuler l'effacement
          </Button>
        </Notice>
      )}

      {enrolled === undefined ? (
        <Loader2 className="w-4 h-4 animate-spin mt-3 text-on-surface-variant" aria-label="Chargement" />
      ) : (
        <>
          <p role="status" className="mt-3 text-sm text-on-surface">
            {enrolled ? (
              <>
                Activée sur cet appareil.{' '}
                {status.lastUploadAt
                  ? `Dernier envoi : ${dateTimeLabel(status.lastUploadAt)}.`
                  : "Aucun envoi pour l'instant."}
                {status.lastError &&
                  status.lastErrorAt &&
                  (!status.lastUploadAt || status.lastErrorAt > status.lastUploadAt) && (
                    <span className="block text-error">
                      Échec du dernier essai ({dateTimeLabel(status.lastErrorAt)}) :{' '}
                      {FAILURE_MESSAGES[status.lastError as keyof typeof FAILURE_MESSAGES] ?? status.lastError}
                    </span>
                  )}
              </>
            ) : (
              'Pas activée sur cet appareil.'
            )}
            {enrolled &&
              (backupCodeCheckDue(enrolled, clockDate()) ? (
                <span className="block font-medium text-tertiary">
                  Votre code de secours n'a pas été retapé depuis un an : vérifiez qu'il est toujours à portée de main.
                </span>
              ) : (
                enrolled.codeCheckedAt && (
                  <span className="block text-on-surface-variant">
                    {status.openedAt && status.openedAt >= enrolled.codeCheckedAt
                      ? 'Dernier essai réussi'
                      : 'Code de secours vérifié'}{' '}
                    le{' '}
                    {new Date(enrolled.codeCheckedAt).toLocaleDateString('fr-FR', {
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                    })}
                    .
                  </span>
                )
              ))}
            {dates && (
              <span className="block text-on-surface-variant">
                {dates[0] !== undefined
                  ? `${dates.length} copie${dates.length > 1 ? 's' : ''} sur le serveur, la dernière du ${dayLabel(dates[0])}.${enrolled && status.intactAt ? ` Contrôlée le ${new Date(status.intactAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} : intacte.` : ''}`
                  : 'Aucune copie sur le serveur.'}
              </span>
            )}
          </p>

          {copies.state === 'failed' && (
            <LoadFailure onRetry={retryCopies}>
              Les copies gardées par le serveur n'ont pas pu être lues : {errorMessage(copies.error)} Il en existe
              peut-être.
            </LoadFailure>
          )}

          {mode === 'idle' && (
            <div className="mt-3 flex flex-wrap gap-2">
              {enrolled ? (
                <>
                  <Button variant="tonal" onClick={sendNow} disabled={busy}>
                    <CloudUpload className="w-4 h-4" aria-hidden="true" /> Envoyer maintenant
                  </Button>
                  <Button
                    variant="outlined"
                    onClick={() => {
                      reset();
                      setMode('check');
                    }}
                    disabled={busy}
                  >
                    <KeyRound className="w-4 h-4" aria-hidden="true" /> Essayer la sauvegarde
                  </Button>
                  {maybeCopies && (
                    <Button variant="outlined" onClick={startRestore} disabled={busy}>
                      <CloudDownload className="w-4 h-4" aria-hidden="true" /> Restaurer
                    </Button>
                  )}
                  <Button variant="text" onClick={disable} disabled={busy}>
                    <Trash2 className="w-4 h-4" aria-hidden="true" /> Désactiver
                  </Button>
                </>
              ) : (
                <>
                  <Button variant="tonal" onClick={startEnable} disabled={busy}>
                    <ShieldCheck className="w-4 h-4" aria-hidden="true" /> Activer
                  </Button>
                  {maybeCopies && (
                    <Button
                      variant="outlined"
                      onClick={() => {
                        reset();
                        setMode('join');
                      }}
                      disabled={busy}
                    >
                      <KeyRound className="w-4 h-4" aria-hidden="true" /> J'ai déjà un code de secours
                    </Button>
                  )}
                  {maybeCopies && (
                    <Button variant="outlined" onClick={startRestore} disabled={busy}>
                      <CloudDownload className="w-4 h-4" aria-hidden="true" /> Restaurer
                    </Button>
                  )}
                </>
              )}
            </div>
          )}

          {mode === 'newCode' && newCode && (
            <Notice tone="warning" className="mt-3 p-4!">
              <p className="text-sm font-medium">Votre code de secours</p>
              <p
                className="mt-2 font-code text-base sm:text-lg font-medium tracking-wider text-on-surface break-all select-all"
                data-testid="recovery-code"
              >
                {newCode}
              </p>
              <p className="mt-2">
                Notez-le ou rangez-le dans un gestionnaire de mots de passe,{' '}
                <strong className="font-medium">hors de cet appareil</strong>. Il ne sera{' '}
                <strong className="font-medium">plus jamais affiché</strong> et n'est enregistré nulle part : sans lui,
                les copies de secours sont illisibles, pour vous comme pour le serveur.
                {hasCopies && ' Les copies déjà sur le serveur restent lisibles avec votre ancien code seulement.'}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="outlined" onClick={copyCode}>
                  <Copy className="w-4 h-4" aria-hidden="true" /> {copied ? 'Copié' : 'Copier'}
                </Button>
                <DownloadCodeButton code={newCode} />
                <Button
                  onClick={() => {
                    setError(null);
                    setMode('verify');
                  }}
                  disabled={busy}
                >
                  Je l'ai mis en lieu sûr
                </Button>
                <Button variant="text" onClick={reset} disabled={busy}>
                  Annuler
                </Button>
              </div>
            </Notice>
          )}

          {mode === 'verify' && newCode && (
            <RecoveryCodeCheck
              code={newCode}
              busy={busy}
              onConfirmed={() => {
                void confirmSaved();
              }}
              onShowAgain={() => setMode('newCode')}
              onCancel={reset}
            />
          )}

          {(mode === 'join' || mode === 'restore' || mode === 'check') && (
            <div className="mt-3 rounded-xl border border-outline-variant p-4 space-y-3">
              {mode === 'restore' && dates && (
                <div>
                  <label
                    htmlFor="cloud-restore-date"
                    className="block text-sm font-medium text-on-surface-variant mb-1.5"
                  >
                    Copie à restaurer
                  </label>
                  <select
                    id="cloud-restore-date"
                    value={restoreDate}
                    onChange={e => setRestoreDate(e.target.value)}
                    className="w-full h-14 px-4 rounded-xs bg-transparent border border-outline text-base text-on-surface"
                  >
                    {dates.map(d => (
                      <option key={d} value={d}>
                        {dayLabel(d)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <TextField
                label="Code de secours"
                value={codeInput}
                onChange={e => setCodeInput(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
                className="font-code"
                error={error ?? undefined}
                supporting={
                  mode === 'join'
                    ? "Le code montré lors de l'activation sur un autre appareil."
                    : mode === 'check'
                      ? "Retapez-le depuis votre note : la dernière copie est ouverte sur cet appareil et comparée à vos données. Rien n'est remplacé, le code n'est pas envoyé."
                      : "Le déchiffrement a lieu sur cet appareil ; le code n'est pas envoyé."
                }
              />
              <div className="flex flex-wrap gap-2">
                {mode === 'check' ? (
                  <Button
                    onClick={checkCode}
                    disabled={busy || !codeInput.trim()}
                    isLoading={busy}
                    loadingLabel="Ouverture de la copie…"
                  >
                    Essayer avec ce code
                  </Button>
                ) : mode === 'join' ? (
                  <Button
                    onClick={join}
                    disabled={busy || !codeInput.trim()}
                    isLoading={busy}
                    loadingLabel="Activation…"
                  >
                    Activer avec ce code
                  </Button>
                ) : (
                  <Button onClick={restore} disabled={busy || !codeInput.trim() || !restoreDate}>
                    {busy ? 'Déchiffrement…' : 'Déchiffrer et restaurer'}
                  </Button>
                )}
                <Button variant="text" onClick={reset} disabled={busy}>
                  Annuler
                </Button>
              </div>
            </div>
          )}

          {error && mode !== 'join' && mode !== 'restore' && mode !== 'check' && (
            <p role="alert" className="mt-2 text-xs font-medium text-error">
              {error}
            </p>
          )}
        </>
      )}
    </div>
  );
};

const deviceName = (host: string) =>
  host.includes('apple')
    ? 'iPhone / Mac'
    : host.includes('fcm')
      ? 'Android / Chrome'
      : host.includes('mozilla')
        ? 'Firefox'
        : host.includes('windows')
          ? 'Windows'
          : host;

/** Appareils qui reçoivent les notifications, dernière vérification du serveur, déconnexions. */
export const ServerSecurityPanel: React.FC<{
  discreet: boolean;
  onToggleDiscreet: (v: boolean) => void;
  confirm: (title: string, message: string, onOk: () => void | Promise<void>, danger?: boolean) => void;
  onSignedOutEverywhere: () => void;
}> = ({ discreet, onToggleDiscreet, confirm, onSignedOutEverywhere }) => {
  const toast = useToast();
  const backend = isBackendEnabled();
  const { result: devices, reload: reloadDevices, retry: retryDevices } = useLoaded(listPushDevices, backend);
  const { result: health, retry: retryHealth } = useLoaded(getServerHealth, backend);
  const remove = async (d: PushDevice) => {
    try {
      await removePushDevice(d.id);
    } catch (err) {
      console.warn('Appareil notifié non retiré', err);
      toast?.({ message: "Serveur injoignable : l'appareil n'a pas été retiré. Réessayez.", kind: 'error' });
    }
    await reloadDevices();
  };
  useCardSummary(
    'devices',
    devices.state === 'ready'
      ? `${devices.value.length} appareil${devices.value.length > 1 ? 's' : ''} notifié${devices.value.length > 1 ? 's' : ''}`
      : null,
  );
  useCardSummary('discreet', discreet ? 'Notifications discrètes' : 'Notifications avec montants');

  return (
    <div>
      <SwitchRow
        label="Notifications discrètes"
        hint="Aucun montant dans les notifications (salaire, restitution…) : rien de lisible sur l'écran verrouillé."
        checked={discreet}
        onChange={onToggleDiscreet}
      />

      {backend && (
        <>
          <div className="pt-5 mt-5 border-t border-outline-variant">
            <CardSubheading icon={Smartphone}>Appareils qui reçoivent les notifications</CardSubheading>
            {devices.state === 'loading' ? (
              <Loader2 className="w-4 h-4 animate-spin mt-3 text-on-surface-variant" aria-label="Chargement" />
            ) : devices.state === 'failed' ? (
              <LoadFailure
                onRetry={() => {
                  void retryDevices();
                  void retryHealth();
                }}
              >
                La liste des appareils n'a pas pu être lue : serveur injoignable pour l'instant.
              </LoadFailure>
            ) : devices.value.length === 0 ? (
              <p className="text-sm text-on-surface-variant mt-2">Aucun appareil.</p>
            ) : (
              <ul className="mt-2 divide-y divide-outline-variant">
                {devices.value.map(d => (
                  <li key={d.id} className="flex items-center justify-between gap-2 py-1.5 text-sm text-on-surface">
                    <span>
                      {deviceName(d.host)}
                      {d.current && <span className="ml-1 font-medium text-primary">(cet appareil)</span>}
                      {d.createdAt && (
                        <span className="text-on-surface-variant">
                          {' '}
                          · depuis le {new Date(d.createdAt).toLocaleDateString('fr-FR')}
                        </span>
                      )}
                    </span>
                    {!d.current && (
                      <IconButton
                        label={`Retirer l'appareil ${d.host}`}
                        icon={Trash2}
                        tone="danger"
                        className="-my-2"
                        onClick={() => {
                          void remove(d);
                        }}
                      />
                    )}
                  </li>
                ))}
              </ul>
            )}

            {health.state === 'ready' && (
              <p className="mt-3 text-xs text-on-surface-variant flex items-center gap-2">
                <Activity className="w-4 h-4" aria-hidden="true" />
                {health.value.lastRunAt
                  ? `Dernière vérification des rappels : ${new Date(health.value.lastRunAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}${health.value.ok === false ? ' (en échec)' : ''}`
                  : "Les rappels n'ont pas encore tourné."}
              </p>
            )}
          </div>

          <ServerSessionsList confirm={confirm} onSignedOut={onSignedOutEverywhere} />

          <div className="pt-5 mt-5 border-t border-outline-variant">
            <CardSubheading>Sessions et données du serveur</CardSubheading>
            <Hint className="mt-1">
              Vos données financières restent sur votre Drive : le serveur ne garde que vos sessions, vos appareils,
              l'accès qui sert aux rappels et, si vous l'avez activée, la sauvegarde de secours chiffrée.
            </Hint>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                variant="outlined"
                onClick={() =>
                  confirm(
                    'Déconnecter tous les appareils ?',
                    'Toutes les sessions Pécule (téléphone, ordinateur…) seront fermées et plus aucune notification ne sera envoyée. Il faudra vous reconnecter partout.',
                    async () => {
                      try {
                        await logoutAllDevices();
                        onSignedOutEverywhere();
                      } catch {
                        toast?.({ message: 'Serveur injoignable, réessayez.', kind: 'error' });
                      }
                    },
                    true,
                  )
                }
              >
                <LogOut className="w-4 h-4" aria-hidden="true" /> Déconnecter tous les appareils
              </Button>
              <Button
                variant="text"
                className="text-error! hover:bg-error/8!"
                onClick={() =>
                  confirm(
                    'Supprimer mes données serveur ?',
                    "Le serveur efface tout de suite vos sessions, vos appareils et l'accès Google qu'il garde, puis révoque cet accès. Les notifications s'arrêtent. Vos copies de secours chiffrées, s'il y en a, sont effacées 7 jours plus tard : en vous reconnectant d'ici là, vous pourrez annuler. Vos données financières restent sur votre Drive.",
                    async () => {
                      try {
                        await deleteServerAccount();
                        onSignedOutEverywhere();
                      } catch {
                        toast?.({ message: 'Serveur injoignable, réessayez.', kind: 'error' });
                      }
                    },
                    true,
                  )
                }
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" /> Supprimer mes données serveur
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

/** Modèle Gemini (sur cet appareil) : à changer si Google retire celui par défaut. */
export const GeminiModelField: React.FC = () => {
  const [value, setValue] = useState(getGeminiModelOverride());
  return (
    <TextField
      id="gemini-model"
      label="Modèle Gemini (facultatif)"
      value={value}
      placeholder={DEFAULT_GEMINI_MODEL}
      autoComplete="off"
      spellCheck={false}
      onChange={e => setValue(e.target.value)}
      onBlur={() => setGeminiModelOverride(value)}
      supporting="Laissez vide pour le modèle par défaut. Si Google retire un modèle, son message d'erreur indique le nom du remplaçant."
    />
  );
};
