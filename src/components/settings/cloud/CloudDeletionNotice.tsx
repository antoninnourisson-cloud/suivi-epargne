// Avertissement : un effacement des copies du serveur est programmé, et annulable.
import React from 'react';
import { Button, Notice } from '../../ui';
import { dateTimeLabel } from './cloudBackupText';

export const CloudDeletionNotice: React.FC<{
  deletion: { requestedAt: string; purgeAt: string };
  busy: boolean;
  onCancel: () => void;
}> = ({ deletion, busy, onCancel: cancelDeletion }) => (
  <Notice
    tone="error"
    size="lg"
    className="mt-3"
    title="Effacement des copies programmé"
    action={
      <Button variant="tonal" onClick={cancelDeletion} disabled={busy}>
        Annuler l'effacement
      </Button>
    }
  >
    <p>
      Demandé le {dateTimeLabel(deletion.requestedAt)}. Les copies présentes à cette date seront effacées d'ici le{' '}
      {dateTimeLabel(deletion.purgeAt)} ; celles envoyées depuis ne sont pas concernées. Ce n'est pas vous ? Annulez
      l'effacement, puis déconnectez les appareils que vous ne reconnaissez pas.
    </p>
  </Notice>
);
