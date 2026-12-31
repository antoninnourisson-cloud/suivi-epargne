import type { PayslipRecord } from '../types';

/**
 * Fiches après l'enregistrement de `record` : « Remplacer » retire les fiches du même mois,
 * « Ajouter » marque la nouvelle comme s'ajoutant au mois (deuxième employeur, rappel). La
 * plus récente en tête, comme l'écran Fiches de paie l'a toujours fait ; une fiche corrigée
 * garde sa place.
 */
export const withSavedPayslip = (
  prev: PayslipRecord[],
  record: PayslipRecord,
  replaced: ReadonlySet<string>,
): PayslipRecord[] => {
  const kept = prev.filter(p => !replaced.has(p.id));
  return kept.some(p => p.id === record.id) ? kept.map(p => (p.id === record.id ? record : p)) : [record, ...kept];
};
