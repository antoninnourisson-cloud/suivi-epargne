// Avertissement : un effacement des copies du serveur est programmé, et annulable.
import React from 'react';
import { Button } from '../../ui';
import { Notice } from '../SettingsCard';
import { dateTimeLabel } from './cloudBackupText';

export const CloudDeletionNotice: React.FC<{
  deletion: { requestedAt: string; purgeAt: string };
  busy: boolean;
  onCancel: () => void;
}> = ({ deletion, busy, onCancel: cancelDeletion }) => (
  <Notice tone="error" className="mt-3 p-4!">
    <p className="text-sm font-medium">Effacement des copies programmé</p>
    <p className="mt-1">
      Demandé le {dateTimeLabel(deletion.requestedAt)}. Les copies présentes à cette date seront effacées d'ici le{' '}
      {dateTimeLabel(deletion.purgeAt)} ; celles envoyées depuis ne sont pas concernées. Ce n'est pas vous ? Annulez
      l'effacement, puis déconnectez les appareils que vous ne reconnaissez pas.
    </p>
    <Button variant="tonal" className="mt-3" onClick={cancelDeletion} disabled={busy}>
      Annuler l'effacement
    </Button>
  </Notice>
);
