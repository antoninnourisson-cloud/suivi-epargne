// Encadré d'une demande de retrait du verrou en cours (« Code oublié »).
import React from 'react';
import { Clock } from 'lucide-react';
import type { LockResetRequest } from '../../services/appLockService';
import { Button, Notice } from '../ui';
import { formatWhen } from './lockText';

export const ResetRequestCard: React.FC<{
  resetRequest: LockResetRequest;
  titleRef: React.Ref<HTMLHeadingElement>;
  onRemove: () => void;
  onCancel: () => void;
}> = ({ resetRequest, titleRef: requestTitleRef, onRemove: openConfirm, onCancel: cancelRequest }) => (
  <Notice
    role="region"
    aria-labelledby="lock-request-title"
    tone="good"
    size="lg"
    icon={Clock}
    className="mb-6 text-left"
    title={
      <h2 id="lock-request-title" ref={requestTitleRef} tabIndex={-1} className="outline-none">
        Retrait du verrou demandé
      </h2>
    }
    action={
      <>
        {resetRequest.ready && (
          <Button variant="tonal" onClick={openConfirm}>
            Retirer le verrou
          </Button>
        )}
        <Button variant="text" onClick={cancelRequest}>
          Annuler la demande
        </Button>
      </>
    }
  >
    <p>Demandé le {formatWhen(resetRequest.requestedAt)}.</p>
    <p>
      {resetRequest.ready
        ? `Vous pouvez maintenant retirer le verrou, jusqu'au ${formatWhen(resetRequest.expiresAt)}.`
        : `Le retrait sera possible à partir du ${formatWhen(resetRequest.availableAt)}.`}
    </p>
    <p>Ce n'est pas vous ? Déverrouillez Pécule normalement : la demande sera annulée.</p>
  </Notice>
);
