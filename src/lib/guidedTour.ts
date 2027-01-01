// Parcours guidé (AUDIT-PROD-07) : cinq étapes, posées sur les vrais écrans. L'étape en cours est gardée avec
// vos réglages : proposé une seule fois, même sur un second appareil, et repris là où l'on s'était arrêté.
import type { View } from '../navigation';

export interface GuidedTourState {
  /** Étape en cours, à partir de 0. */
  step: number;
  /** Terminé ou passé : il ne s'affiche plus de lui-même. */
  done?: true;
}

export interface TourStep {
  view: View;
  title: string;
  text: string;
}

export const TOUR_STEPS: readonly TourStep[] = [
  {
    view: 'accounts',
    title: 'Vos comptes',
    text: 'Chaque livret et chaque placement a sa ligne : ajoutez les autres, puis touchez-en un pour voir ses mouvements.',
  },
  {
    view: 'update',
    title: 'Actualiser vos soldes',
    text: 'Une fois par mois, recopiez ici les soldes affichés par votre banque : Pécule note ce qui a changé.',
  },
  {
    view: 'pilot',
    title: 'Le jour de la paie',
    text: 'Touchez « J’ai reçu ma paie » : Pécule propose combien placer, et sur quels comptes.',
  },
  {
    view: 'wishes',
    title: 'Vos projets',
    text: 'Notez une envie et son prix : Pécule vous dit quand vous pourrez vous l’offrir.',
  },
  {
    view: 'settings',
    title: 'Votre sauvegarde',
    text: 'Vos données sont dans votre Google Drive, avec une copie chaque mois : la carte « Sauvegardes et données » permet de revenir en arrière.',
  },
];

/** Réglage relu du fichier ; `undefined` : absent ou illisible, le parcours ne s'ouvre pas de lui-même. */
export const readGuidedTour = (raw: unknown): GuidedTourState | undefined => {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const { step, done } = raw as Record<string, unknown>;
  if (typeof step !== 'number' || !Number.isInteger(step) || step < 0 || step >= TOUR_STEPS.length) return undefined;
  return done === true ? { step, done } : { step };
};

/** Le premier compte vient d'être créé : proposé, sauf s'il l'a déjà été (compte supprimé puis recréé). */
export const tourAfterFirstAccount = (
  state: GuidedTourState | undefined,
  accountsBefore: number,
): GuidedTourState | undefined => (accountsBefore === 0 && !state ? { step: 0 } : undefined);

export const nextTourState = ({ step }: GuidedTourState): GuidedTourState =>
  step + 1 < TOUR_STEPS.length ? { step: step + 1 } : { step, done: true };
