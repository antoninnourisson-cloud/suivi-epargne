// Écran de connexion pendant une réinitialisation du verrou. À part de AppLockScreen, chargé
// à la demande : l'écran de connexion fait partie du code de démarrage.
import React from 'react';
import { LockKeyhole } from 'lucide-react';
import { Button, Notice } from './ui';

/**
 * Sur l'écran de connexion, pendant une réinitialisation du verrou : ce qui reste à faire,
 * et la possibilité de revenir au verrou si le code est retrouvé.
 */
export const LockResetNotice: React.FC<{ onCancel: () => void }> = ({ onCancel }) => (
  <Notice
    tone="good"
    size="lg"
    className="mb-6 text-left"
    icon={LockKeyhole}
    title="Réinitialisation du verrou"
    action={
      <Button variant="text" className="-ml-3" onClick={onCancel}>
        J'ai retrouvé mon code
      </Button>
    }
  >
    Reconnectez-vous avec votre compte Google. Le verrou de cet appareil sera retiré une fois vos données chargées
    depuis Drive.
  </Notice>
);
