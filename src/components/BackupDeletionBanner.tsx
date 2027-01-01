// Bandeau de l'effacement programmé des copies de secours : chargé seulement quand il y en a un
// (BackupDeletionNotice.tsx).
import React, { useState } from 'react';
import { Button, Notice } from './ui';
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
    <Notice
      tone="error"
      size="lg"
      data-testid="backup-deletion-notice"
      className="mb-4"
      title={<>Vos copies de secours seront effacées le {frenchDay(deletion.purgeAt)}.</>}
      action={
        <>
          <Button variant="filled" isLoading={busy} loadingLabel="Annulation…" onClick={() => void cancel()}>
            Annuler l'effacement
          </Button>
          <Button
            variant="text"
            onClick={() => {
              openSettingsSection('data');
              onOpenSettings();
            }}
          >
            Voir dans Paramètres
          </Button>
        </>
      }
    >
      <p>
        L'effacement a été demandé le {dayAndTime(deletion.requestedAt)}. Ce n'est pas vous ? Annulez-le, puis
        déconnectez dans Paramètres les appareils que vous ne reconnaissez pas.
      </p>
      {error && <p className="font-medium">{error}</p>}
    </Notice>
  );
};
