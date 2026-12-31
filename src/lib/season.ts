// Touche de saison : un flocon en décembre, une fleur au printemps, près du logo et sur les écrans
// vides. Se coupe dans Paramètres › Affichage ; réglage de cet appareil.

import { lsDel, lsGet, lsSet } from './storage';
import { storageKey } from './storageKeys';

export type Season = 'snow' | 'flower';

const KEY = storageKey('seasonTouch');
const listeners = new Set<() => void>();

/** Décembre entier ; printemps du 20 mars au 20 juin. Rien le reste de l'année. */
export const seasonOf = (now: Date): Season | null => {
  const day = (now.getMonth() + 1) * 100 + now.getDate();
  if (day >= 1201) return 'snow';
  return day >= 320 && day <= 620 ? 'flower' : null;
};

export const seasonTouchOn = (): boolean => lsGet(KEY) !== 'off';

export const setSeasonTouch = (on: boolean) => {
  if (on) lsDel(KEY);
  else lsSet(KEY, 'off');
  listeners.forEach(l => l());
};

export const onSeasonTouchChange = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
