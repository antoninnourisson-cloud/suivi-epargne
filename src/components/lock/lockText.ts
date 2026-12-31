// Longueurs de code et phrases de l'écran de verrouillage.
import { dayAndTime } from '../../lib/format';

// « mardi 20 octobre à 14:05 »
export const formatWhen = (d: Date) => dayAndTime(d, true);

// Les anciens codes à 4 ou 5 chiffres restent acceptés (voir appLockService).
export const PIN_MIN_LENGTH = 4;
export const PIN_MAX_LENGTH = 8;

export const digitsStatus = (n: number) =>
  n === 0 ? 'Aucun chiffre saisi.' : `${n} chiffre${n > 1 ? 's' : ''} saisi${n > 1 ? 's' : ''}.`;

const seconds = (n: number) => `${n} seconde${n > 1 ? 's' : ''}`;

export const waitMessage = (wait: number) => `Patientez encore ${seconds(wait)} avant de réessayer.`;

export const wrongPinMessage = (next: number) =>
  next > 0 ? `Code incorrect. Réessayez dans ${seconds(next)}.` : 'Code incorrect. Réessayez.';

/** Pourquoi le retrait du verrou a échoué : le verrou reste en place dans tous les cas. */
export const forgetFailureMessage = (e: unknown) => {
  const reason = e instanceof Error ? e.message : '';
  return reason === 'NOT_READY'
    ? "Le retrait du verrou n'est pas encore possible : le verrou reste en place."
    : // Les autres appareils doivent être prévenus avant tout retrait (useAppLock).
      reason === 'ALERT_NOT_SENT'
      ? "Vos autres appareils n'ont pas pu être prévenus : connectez cet appareil à Internet, puis réessayez. Le verrou reste en place."
      : "La session de cet appareil n'a pas pu être fermée : le verrou reste en place. Réessayez, ou rechargez Pécule.";
};
