// « Des saisies de cet appareil ne sont jamais arrivées sur Drive » : ce qu'elles changent, et deux
// issues sans perte. Les restaurer met de côté l'état affiché (« Annuler » le remet) ; les ignorer les
// garde 30 jours dans « Versions mises de côté ».
import React, { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '../ui';
import { useToast } from '../Toast';
import { diffVersions, localBackupSummary } from '../../lib/versionDiff';
import { NOT_LOADED_MESSAGE, SET_ASIDE_FAILED_MESSAGE } from '../../lib/restoreMessages';
import type { LocalBackupOutcome, StoredSnapshot } from '../../hooks/portfolio/syncShared';
import type { GlobalAppData } from '../../types';

const REFUSALS: Record<Extract<LocalBackupOutcome, { ok: false }>['why'], string | null> = {
  'set-aside-failed': SET_ASIDE_FAILED_MESSAGE,
  'not-loaded': NOT_LOADED_MESSAGE,
  'conflict-open': "Un choix entre deux versions vous attend déjà : réglez-le d'abord.",
  'offline-changed':
    'Drive a changé depuis ces saisies : il faut du réseau pour comparer les deux versions. Elles restent sur cet appareil.',
  closed: null, // déconnexion entre-temps
};

export const LocalBackupBanner: React.FC<{
  backup: StoredSnapshot;
  /** Données affichées, pour dire ce que la copie change. */
  shown: GlobalAppData;
  onRestore: () => Promise<LocalBackupOutcome>;
  onIgnore: () => Promise<boolean>;
  /** Remet l'état mis de côté par la restauration. */
  undo: (undoId: string) => Promise<boolean>;
}> = ({ backup, shown, onRestore, onIgnore, undo }) => {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const diff = useMemo(() => diffVersions(backup.data, shown), [backup, shown]);
  const lines = localBackupSummary(diff);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      console.error("Copie de l'appareil : action échouée", err);
      toast?.({
        message: "L'action n'a pas abouti : rien n'a été perdu, cette sauvegarde reste sur l'appareil.",
        kind: 'error',
      });
    } finally {
      setBusy(false);
    }
  };
  const restore = () =>
    run(async () => {
      const done = await onRestore();
      if (!done.ok) {
        const refusal = REFUSALS[done.why];
        if (refusal) toast?.({ message: refusal, kind: 'error' });
        return;
      }
      if (done.compare) return; // l'écran de choix vient de s'ouvrir
      const { undoId } = done;
      toast?.({
        message: 'Sauvegarde restaurée',
        kind: 'success',
        action: undoId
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
    });
  const dismiss = () =>
    run(async () => {
      const kept = await onIgnore();
      toast?.(
        kept
          ? { message: 'Sauvegarde ignorée. Elle est gardée 30 jours (Paramètres, Sauvegardes).', kind: 'success' }
          : { message: 'Impossible de garder cette sauvegarde de côté : elle reste proposée ici.', kind: 'error' },
      );
    });

  return (
    <div
      role="status"
      className="mb-4 bg-secondary-container text-on-secondary-container rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="flex items-start gap-2 text-sm min-w-0">
        <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0 wrap-anywhere">
          <p className="font-medium">
            Des saisies faites sur cet appareil jusqu'au{' '}
            {new Date(backup.savedAt).toLocaleString('fr-FR', {
              day: 'numeric',
              month: 'long',
              hour: '2-digit',
              minute: '2-digit',
            })}{' '}
            ne sont jamais arrivées sur Drive.
          </p>
          {lines.map(line => (
            <p key={line} className="mt-1">
              {line}
            </p>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <Button variant="filled" disabled={busy} onClick={() => void restore()}>
          Restaurer cette sauvegarde
        </Button>
        <Button variant="text" disabled={busy} onClick={() => void dismiss()}>
          Ignorer
        </Button>
      </div>
    </div>
  );
};
