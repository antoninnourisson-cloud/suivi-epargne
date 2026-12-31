// État et actions du panneau « Sauvegarde de secours chiffrée ».
import { useState } from 'react';
import type { GlobalAppData } from '../../../types';
import {
  isCloudBackupAvailable,
  getDeviceEnrollment,
  getServerBackups,
  readStatus,
  generateRecoveryCode,
  enableWithNewCode,
  enableWithExistingCode,
  uploadNow,
  disableAndScheduleDeletion,
  cancelServerDeletion,
  FAILURE_MESSAGES,
  verifyRecoveryCode,
  tryBackup,
  type BackupTrial,
  type CloudBackupStatus,
} from '../../../services/cloudBackup';
import { useToast } from '../../Toast';
import { useCardSummary } from '../SettingsCard';
import { useLoaded } from '../../../hooks/useLoaded';
import { must } from '../../../lib/must';
import {
  cloudSummary,
  disabledMessage,
  errorMessage,
  failedTrialToast,
  openedTrialMessage,
  pickRestoreDate,
} from './cloudBackupText';
import { restoreCloudCopy } from './restoreCloudCopy';

export interface CloudBackupPanelProps {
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
}

type CloudMode = 'idle' | 'newCode' | 'verify' | 'join' | 'restore' | 'check';

export const useCloudBackupPanel = ({ getData, onImport, undo, confirm }: CloudBackupPanelProps) => {
  const toast = useToast();
  const [available] = useState(isCloudBackupAvailable);
  const { result: device, reload: reloadDevice, retry: retryDevice } = useLoaded(getDeviceEnrollment, available);
  const enrolled = device.state === 'ready' ? device.value : undefined;
  const { result: copies, reload: reloadCopies, retry: retryCopies } = useLoaded(getServerBackups, available);
  const deletion = copies.state === 'ready' ? copies.value.deletion : null;
  const dates = copies.state === 'ready' ? copies.value.dates : null;
  const [status, setStatus] = useState<CloudBackupStatus>(readStatus);
  const [mode, setMode] = useState<CloudMode>('idle');
  const [newCode, setNewCode] = useState<string | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [pickedDate, setRestoreDate] = useState('');
  const restoreDate = pickRestoreDate(dates, pickedDate);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const refresh = () => {
    void reloadDevice();
    setStatus(readStatus());
    void reloadCopies();
  };
  // Un effacement programmé passe avant tout le reste dans le résumé : visible carte fermée.
  useCardSummary('cloud', cloudSummary(available, deletion, enrolled));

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
      await enableWithNewCode(must(newCode, 'le code montré avant sa vérification'));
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
        toast?.(failedTrialToast(trial));
        return;
      }
      toast?.({ message: openedTrialMessage(trial as BackupTrial), kind: 'success' });
    });
  const sendNow = () =>
    run(async () => {
      await uploadNow(getData());
      toast?.({ message: 'Copie de secours envoyée', kind: 'success' });
    });
  const restore = () =>
    run(() => restoreCloudCopy({ restoreDate, codeInput, onImport, undo, confirm, toast, setError, reset }));
  const disable = () =>
    confirm(
      'Désactiver la sauvegarde de secours ?',
      "Cet appareil n'enverra plus de copie. Les copies chiffrées gardées par le serveur seront effacées dans 7 jours : d'ici là, vous pourrez annuler cet effacement ici, et vos appareils qui reçoivent les notifications en sont prévenus. Votre fichier Drive et ses copies mensuelles ne changent pas.",
      () =>
        run(async () => {
          const { copies, purgeAt } = await disableAndScheduleDeletion();
          reset();
          toast?.({ message: disabledMessage(copies, purgeAt), kind: 'success' });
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

  // Passer d'un mode à l'autre repart d'une saisie vide.
  const openMode = (next: CloudMode) => {
    reset();
    setMode(next);
  };

  return {
    available,
    enrolled,
    device,
    retryDevice,
    copies,
    retryCopies,
    deletion,
    dates,
    status,
    mode,
    setMode,
    newCode,
    codeInput,
    setCodeInput,
    restoreDate,
    setRestoreDate,
    busy,
    error,
    setError,
    copied,
    hasCopies,
    maybeCopies,
    reset,
    openMode,
    startEnable,
    copyCode,
    confirmSaved,
    join,
    checkCode,
    sendNow,
    restore,
    startRestore,
    disable,
    cancelDeletion,
  };
};
