// Vibration discrète (téléphone) : un petit retour à l'enregistrement, un peu plus marqué pour un
// jalon. Désactivée au départ (Paramètres › Affichage), réglage de cet appareil.
import { lsGet, lsSet } from './storage';
import { storageKey } from './storageKeys';
import { ignore } from './ignore';

const KEY = storageKey('haptics');
const PATTERNS = { saved: 15, milestone: [20, 60, 40] } as const;

export const hapticsOn = (): boolean => lsGet(KEY) === '1';
export const setHaptics = (on: boolean): void => lsSet(KEY, on ? '1' : '0');

export const haptic = (kind: keyof typeof PATTERNS): void => {
  if (!hapticsOn()) return;
  const pattern = PATTERNS[kind];
  try {
    navigator.vibrate?.(typeof pattern === 'number' ? pattern : [...pattern]);
  } catch (e) {
    ignore('appareil sans vibreur')(e);
  }
};
