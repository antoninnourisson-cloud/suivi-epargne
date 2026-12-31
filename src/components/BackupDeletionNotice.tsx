// Effacement des copies de secours programmé sur le serveur (7 jours, annulable) : affiché en
// haut de l'app à chaque ouverture. Il reste ainsi visible même si quelqu'un qui aurait pris
// la main sur une session a d'abord coupé les notifications du propriétaire, puis demandé
// l'effacement (voir scheduleBackupDeletion dans worker/src/handlers/backup.ts).
import React, { Suspense, useEffect, useRef, useState } from 'react';
import { ErrorBoundary, lazyWithRetry } from './ErrorBoundary';
import { hasBackendSession, isBackendEnabled } from '../services/backendService';
import type { ServerDeletion } from '../services/cloudBackup';

// Rare : son code n'est chargé que s'il y a quelque chose à dire.
const BackupDeletionBanner = lazyWithRetry(() =>
  import('./BackupDeletionBanner').then(m => ({ default: m.BackupDeletionBanner })),
);

export const BackupDeletionNotice: React.FC<{
  /** Données affichées (après le chargement) : la vérification part à ce moment-là, une fois. */
  active: boolean;
  /** Affiche l'écran Paramètres (la carte « Données » est ouverte d'abord). */
  onOpenSettings: () => void;
}> = ({ active, onOpenSettings }) => {
  const [deletion, setDeletion] = useState<ServerDeletion | null>(null);
  const checked = useRef(false);

  useEffect(() => {
    if (!active || checked.current || !isBackendEnabled() || !hasBackendSession()) return;
    checked.current = true;
    // Code de la sauvegarde chargé à la demande (comme l'envoi automatique).
    import('../services/cloudBackup')
      .then(m => m.getServerDeletion())
      .then(setDeletion)
      .catch(() => {
        checked.current = false;
      }); // hors ligne : nouvel essai à la prochaine activation
  }, [active]);

  if (!deletion) return null;

  return (
    <ErrorBoundary>
      <Suspense fallback={null}>
        <BackupDeletionBanner
          deletion={deletion}
          onCancelled={() => setDeletion(null)}
          onOpenSettings={onOpenSettings}
        />
      </Suspense>
    </ErrorBoundary>
  );
};
