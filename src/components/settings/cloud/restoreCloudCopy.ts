// Restauration d'une copie de secours : déchiffrer, contrôler, confirmer, remplacer (annulable).
import { decryptServerBackup } from '../../../services/cloudBackup';
import { validateImport } from '../../../lib/schema';
import { restoreFailureMessage } from '../../../lib/restoreMessages';
import { ignore } from '../../../lib/ignore';
import { longDay } from '../../../lib/format';
import type { useToast } from '../../Toast';
import type { CloudBackupPanelProps } from './useCloudBackupPanel';

export const restoreCloudCopy = async ({
  restoreDate,
  codeInput,
  onImport,
  undo,
  confirm,
  toast,
  setError,
  reset,
}: Pick<CloudBackupPanelProps, 'onImport' | 'undo' | 'confirm'> & {
  restoreDate: string;
  codeInput: string;
  toast: ReturnType<typeof useToast>;
  setError: (message: string) => void;
  reset: () => void;
}) => {
  const json = await decryptServerBackup(restoreDate, codeInput);
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (e) {
    parsed = ignore('JSON illisible : dit juste après', null)(e);
  }
  if (validateImport(parsed).length > 0) {
    setError("Copie déchiffrée mais illisible par cette version de Pécule : rien n'a été remplacé.");
    return;
  }
  const label = longDay(restoreDate);
  confirm(
    `Remplacer vos données par la copie du ${label} ?`,
    "Toutes vos données actuelles (comptes, mouvements, fiches de paie, réglages) seront remplacées par cette copie, puis enregistrées sur Drive. Elles sont d'abord mises de côté sur cet appareil : vous pourrez annuler juste après, ou les récupérer pendant 30 jours (« Versions mises de côté »).",
    async () => {
      let outcome: { ok: boolean; undoId?: string; error?: string };
      try {
        outcome = await onImport(new File([json], `pecule-secours-${restoreDate}.json`, { type: 'application/json' }), {
          requireSetAside: true,
        });
      } catch (e) {
        // La promesse « mises de côté d'abord » ne peut pas être tenue : rien n'est remplacé.
        toast?.({
          message: restoreFailureMessage(e, {
            invalid: "Copie refusée : rien n'a été remplacé.",
            unreachable: "Copie refusée : rien n'a été remplacé.",
          }),
          kind: 'error',
        });
        return;
      }
      const { undoId } = outcome;
      if (outcome.ok) {
        reset();
        toast?.({
          message: `Copie de secours du ${label} restaurée`,
          kind: 'success',
          action:
            undoId && undo
              ? {
                  label: 'Annuler',
                  onClick: () => {
                    void undo(undoId).then(done =>
                      toast?.(
                        done
                          ? { message: 'Restauration annulée', kind: 'success' }
                          : { message: 'Annulation impossible : voyez « Versions mises de côté ».', kind: 'error' },
                      ),
                    );
                  },
                }
              : undefined,
        });
      } else toast?.({ message: outcome.error ?? "Copie refusée : rien n'a été remplacé.", kind: 'error' });
    },
    true,
    `Remplacer par la copie du ${label}`,
  );
};
