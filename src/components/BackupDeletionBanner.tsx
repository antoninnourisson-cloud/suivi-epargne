// Bandeau de l'effacement programmé des copies de secours : chargé seulement quand il y en a un
// (BackupDeletionNotice.tsx).
import React, { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from './ui';
import { useToast } from './Toast';
import { openSettingsSection } from './settings/sections';
import type { ServerDeletion } from '../services/cloudBackup';
import { frenchDay, dayAndTime } from '../lib/format';

export const BackupDeletionBanner: React.FC<{
  deletion: ServerDeletion;
  onCancelled: () => void;
  onOpenSettings: () => void;
}> = ({ deletion, onCancelled, onOpenSettings }) => {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const cancel = async () => {
    setBusy(true);
    setError('');
    try {
      const m = await import('../services/cloudBackup');
      await m.cancelServerDeletion();
      onCancelled();
      toast?.({ kind: 'success', message: 'Effacement annulé : vos copies de secours sont gardées.' });
    } catch {
      setError("Le serveur est injoignable : l'effacement n'est pas annulé. Réessayez.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="alert"
      data-testid="backup-deletion-notice"
      className="mb-4 bg-error-container text-on-error-container rounded-2xl p-4 flex flex-col gap-3"
    >
      <p className="flex items-start gap-2 text-sm">
        <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
        <span>
          <strong className="font-bold">Vos copies de secours seront effacées le {frenchDay(deletion.purgeAt)}.</strong>{' '}
          L'effacement a été demandé le {dayAndTime(deletion.requestedAt)}. Ce n'est pas vous ? Annulez-le, puis
          déconnectez dans Paramètres les appareils que vous ne reconnaissez pas.
        </span>
      </p>
      {error && <p className="text-sm font-medium">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="filled"
          className="min-h-12 sm:min-h-10"
          isLoading={busy}
          loadingLabel="Annulation…"
          onClick={() => void cancel()}
        >
          Annuler l'effacement
        </Button>
        <Button
          variant="text"
          className="min-h-12 sm:min-h-10"
          onClick={() => {
            openSettingsSection('data');
            onOpenSettings();
          }}
        >
          Voir dans Paramètres
        </Button>
      </div>
    </div>
  );
};
