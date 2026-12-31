// Encadré d'une demande de retrait du verrou en cours (« Code oublié »).
import React from 'react';
import { Clock } from 'lucide-react';
import type { LockResetRequest } from '../../services/appLockService';
import { Button } from '../ui';
import { formatWhen } from './lockText';

export const ResetRequestCard: React.FC<{
  resetRequest: LockResetRequest;
  titleRef: React.Ref<HTMLHeadingElement>;
  onRemove: () => void;
  onCancel: () => void;
}> = ({ resetRequest, titleRef: requestTitleRef, onRemove: openConfirm, onCancel: cancelRequest }) => (
  <section
    aria-labelledby="lock-request-title"
    className="text-left rounded-2xl bg-secondary-container text-on-secondary-container p-4 mb-6 text-sm"
  >
    <h2
      id="lock-request-title"
      ref={requestTitleRef}
      tabIndex={-1}
      className="font-medium mb-1 flex items-center gap-2 outline-none"
    >
      <Clock className="w-4 h-4 shrink-0" aria-hidden="true" /> Retrait du verrou demandé
    </h2>
    <p className="mb-1">Demandé le {formatWhen(resetRequest.requestedAt)}.</p>
    <p className="mb-2">
      {resetRequest.ready
        ? `Vous pouvez maintenant retirer le verrou, jusqu'au ${formatWhen(resetRequest.expiresAt)}.`
        : `Le retrait sera possible à partir du ${formatWhen(resetRequest.availableAt)}.`}
    </p>
    <p className="mb-2">Ce n'est pas vous ? Déverrouillez Pécule normalement : la demande sera annulée.</p>
    <div className="flex flex-wrap gap-2 -ml-1">
      {resetRequest.ready && (
        <Button variant="tonal" onClick={openConfirm}>
          Retirer le verrou
        </Button>
      )}
      <Button variant="text" onClick={cancelRequest}>
        Annuler la demande
      </Button>
    </div>
  </section>
);
