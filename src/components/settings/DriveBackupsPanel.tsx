// Panneau de Paramètres : copies mensuelles du fichier sur Drive, restaurables et annulables.
import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArchiveRestore, Loader2 } from 'lucide-react';
import type { DriveBackup } from '../../services/googleDriveService';
import type { GlobalAppData } from '../../types';
import { Button } from '../ui';
import { useToast } from '../Toast';
import { CardSubheading, Hint, Notice, useCardSummary } from './SettingsCard';
import { MonthlyCopies } from '../sync/MonthlyCopies';
import { useLoaded } from '../../hooks/useLoaded';
import { restoreFailureMessage } from '../../lib/restoreMessages';
import {
  attemptMonthlyBackup,
  monthlyBackupMessage,
  monthlyBackupProblem,
  subscribeMonthlyBackup,
} from '../../hooks/portfolio/monthlyBackup';
import { driveSummary } from './driveBackupsText';

/**
 * Copies mensuelles du fichier sur Drive, restaurables en un clic (après confirmation). Les
 * données actuelles sont d'abord mises de côté : « Annuler » dans le message qui suit, ou
 * « Versions mises de côté » pendant 30 jours.
 */
export const DriveBackupsPanel: React.FC<{
  list: () => Promise<DriveBackup[]>;
  /** Restaure ; renvoie de quoi annuler (identifiant de la version mise de côté). */
  restore: (id: string, label: string) => Promise<string | void>;
  /** Annule une restauration (remet la version mise de côté). */
  undo?: (undoId: string) => Promise<boolean>;
  confirm: (title: string, message: string, onOk: () => void | Promise<void>, confirmLabel?: string) => void;
  /** Données à copier pour « Réessayer maintenant » (sans elles, le bouton n'est pas proposé). */
  getData?: () => GlobalAppData;
}> = ({ list, restore, undo, confirm, getData }) => {
  const toast = useToast();
  const { result: copies, reload, retry } = useLoaded(list);
  const [busy, setBusy] = useState(false);
  const [retrying, setRetrying] = useState(false);
  // Copie mensuelle en échec depuis plus de 45 jours : dite clairement, avec un nouvel essai à la demande.
  const [problem, setProblem] = useState(() => monthlyBackupProblem());
  useEffect(() => subscribeMonthlyBackup(() => setProblem(monthlyBackupProblem())), []);
  const retryNow = async () => {
    if (!getData) return;
    setRetrying(true);
    try {
      const ok = await attemptMonthlyBackup(getData(), { force: true });
      toast?.(
        ok
          ? { message: 'Copie mensuelle créée sur Drive', kind: 'success' }
          : { message: "La copie n'a pas pu être faite. Pécule réessaiera demain.", kind: 'error' },
      );
      if (ok) await reload();
    } finally {
      setRetrying(false);
    }
  };
  useCardSummary('drive', driveSummary(copies));
  const goBack = async (id: string, of: string) => {
    setBusy(true);
    try {
      const undoId = await restore(id, of);
      toast?.({
        message: `Copie ${of} restaurée`,
        kind: 'success',
        action:
          undoId && undo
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
    } catch (e) {
      toast?.({
        message: restoreFailureMessage(e, {
          invalid: "Copie illisible : rien n'a été remplacé.",
          unreachable:
            "La copie n'a pas pu être lue sur Drive pour l'instant : rien n'a été remplacé. Réessayez dans un moment.",
        }),
        kind: 'error',
      });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="pt-5 mt-5 border-t border-outline-variant">
      <CardSubheading icon={ArchiveRestore}>Copies mensuelles sur Drive</CardSubheading>
      <Hint className="mt-1">
        Une copie complète est créée au premier enregistrement de chaque mois ; les 12 dernières sont gardées.
        Choisissez un mois pour y revenir.
      </Hint>
      {problem && (
        <Notice tone="warning" icon={AlertTriangle} className="mt-3">
          <p role="status">{monthlyBackupMessage(problem)}</p>
          {getData && (
            <Button
              variant="tonal"
              className="mt-2"
              onClick={() => {
                void retryNow();
              }}
              disabled={retrying}
            >
              {retrying && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />} Réessayer maintenant
            </Button>
          )}
        </Notice>
      )}
      <MonthlyCopies
        copies={copies}
        onRetry={retry}
        busy={busy}
        confirm={confirm}
        onChoose={goBack}
        empty="Pas encore de copie : la première sera créée au prochain enregistrement."
        consequence="Toutes vos données actuelles seront remplacées par cette copie, puis enregistrées sur Drive. Elles sont d'abord mises de côté sur cet appareil : vous pourrez annuler juste après, ou les récupérer pendant 30 jours (« Versions mises de côté »)."
      />
    </div>
  );
};
