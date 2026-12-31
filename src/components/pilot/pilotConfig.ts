// Réglages du Pilotage, partagés entre l'écran et ses cartes.
import type { AppDoc } from '../../types';

/**
 * Réglages du Pilotage, enregistrés dans le fichier de données (config). Un réglage de plus
 * = une clé ici : App passe la config et une seule fonction de mise à jour.
 */
export type PilotConfig = Pick<
  AppDoc['config'],
  | 'grossAnnual'
  | 'leisureBudget'
  | 'projectSavings'
  | 'taxRateManual'
  | 'extraMonthlyIncome'
  | 'paydayDay'
  | 'paydayAmount'
  | 'payAccountId'
  | 'savingsSplit'
  | 'savingsSplitFrom'
  | 'trackingStartDate'
>;

/** Modifie un ou plusieurs réglages (les autres restent tels quels). */
export type PatchPilotConfig = (patch: Partial<PilotConfig>) => void;
