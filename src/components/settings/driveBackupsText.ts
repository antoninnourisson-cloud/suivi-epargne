// Résumé des copies mensuelles Drive, pour la carte repliée des Paramètres.
import type { DriveBackup } from '../../services/googleDriveService';
import type { Loaded } from '../../hooks/useLoaded';
import { shortDay } from '../../lib/format';

// Liste illisible : pas de résumé, plutôt qu'un « pas encore de copie » peut-être faux.
export const driveSummary = (copies: Loaded<DriveBackup[]>): string | null => {
  if (copies.state !== 'ready') return null;
  const latest = copies.value.reduce<string | null>(
    (last, b) => (last && last > b.createdTime ? last : b.createdTime),
    null,
  );
  return latest ? `Dernière copie Drive : ${shortDay(latest)}` : 'Pas encore de copie Drive';
};
