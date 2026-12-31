// Copies mensuelles gardées sur Drive : une pastille par mois, avec son attente et son échec. Sert aux
// Paramètres (revenir à un mois) et à la fenêtre « fichier introuvable, illisible ou vide ».
import React from 'react';
import { Loader2 } from 'lucide-react';
import type { DriveBackup } from '../../services/googleDriveService';
import type { Loaded } from '../../hooks/useLoaded';
import { elideDe, monthYear } from '../../lib/format';
import { Chip, LoadFailure } from '../ui';

export const MonthlyCopies: React.FC<{
  copies: Loaded<DriveBackup[]>;
  onRetry: () => unknown;
  busy: boolean;
  confirm: (title: string, message: string, onOk: () => void | Promise<void>, confirmLabel?: string) => void;
  /** Ce que la confirmation annonce. */
  consequence: string;
  empty: string;
  /** Après confirmation. `of` : « de septembre 2026 », mais « d'août 2026 ». */
  onChoose: (id: string, of: string) => void | Promise<void>;
}> = ({ copies, onRetry, busy, confirm, consequence, empty, onChoose }) => {
  if (copies.state === 'loading')
    return <Loader2 className="w-4 h-4 animate-spin mt-3 text-on-surface-variant" aria-label="Chargement" />;
  if (copies.state === 'failed') {
    return (
      <LoadFailure onRetry={onRetry}>
        La liste des copies n'a pas pu être lue sur Drive. Il en existe peut-être : réessayez quand vous aurez du
        réseau.
      </LoadFailure>
    );
  }
  if (copies.value.length === 0) return <p className="text-sm text-on-surface-variant mt-3">{empty}</p>;
  return (
    <ul className="mt-3 flex flex-wrap gap-2">
      {copies.value.map(b => {
        const of = elideDe(monthYear(b.month));
        return (
          <li key={b.id}>
            <Chip
              kind="suggestion"
              disabled={busy}
              className="disabled:opacity-40 capitalize"
              onClick={() =>
                confirm(
                  `Revenir à la copie ${of} ?`,
                  consequence,
                  () => onChoose(b.id, of),
                  `Remplacer par la copie ${of}`,
                )
              }
            >
              {monthYear(b.month)}
            </Chip>
          </li>
        );
      })}
    </ul>
  );
};
