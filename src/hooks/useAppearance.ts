// Couleur, contraste et animations de l'app (lib/appearance) : un seul état pour la page,
// enregistré sur cet appareil. Appliqué sur <html> : un lien vers le fichier de couleurs
// (#theme-couleurs), `data-couleur` (graphiques) et `data-calme` (index.css, reducedMotion).
import { useSyncExternalStore } from 'react';
import { readAppearance, themeHref, type Appearance } from '../lib/appearance';
import { lsDel, lsGet, lsSet } from '../lib/storage';
import { storageKey } from '../lib/storageKeys';
import { refreshThemeColor } from './useTheme';

const KEYS = { color: storageKey('appColor'), contrast: storageKey('appContrast'), motion: storageKey('appMotion') };
const LINK_ID = 'theme-couleurs';
/** Tous les fichiers de couleurs posés, sauf celui à garder. */
const dropOthers = (keep: Element | null) =>
  document.querySelectorAll('link[href^="/themes/"]').forEach(l => {
    if (l !== keep) l.remove();
  });
let state: Appearance | null = null;
const listeners = new Set<() => void>();

const apply = (a: Appearance) => {
  const root = document.documentElement;
  root.dataset.couleur = a.color;
  if (a.calm) root.dataset.calme = '';
  else delete root.dataset.calme;
  const href = themeHref(a);
  const old = document.getElementById(LINK_ID) as HTMLLinkElement | null;
  if (old?.getAttribute('href') === href || (!old && !href)) return;
  if (!href) {
    dropOthers(null);
    refreshThemeColor();
    return;
  }
  // L'ancien lien ne part qu'une fois le nouveau chargé : pas d'éclair vert entre deux couleurs.
  // Plusieurs choix d'affilée : seul le dernier fait le ménage, quel que soit l'ordre d'arrivée.
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  link.id = LINK_ID;
  const done = () => {
    if (link.id === LINK_ID && link.isConnected) {
      dropOthers(link);
      refreshThemeColor();
    }
  };
  link.onload = done;
  link.onerror = done;
  old?.removeAttribute('id');
  document.head.appendChild(link);
};

const init = (): Appearance => (state ??= readAppearance(lsGet(KEYS.color), lsGet(KEYS.contrast), lsGet(KEYS.motion)));
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const update = (change: Partial<Appearance>) => {
  const next = { ...init(), ...change };
  state = next;
  // Réglage de départ : rien d'enregistré.
  const save = (key: string, value: string, start: string) => (value === start ? lsDel(key) : lsSet(key, value));
  save(KEYS.color, next.color, 'sapin');
  save(KEYS.contrast, next.contrast, 'normal');
  save(KEYS.motion, next.calm ? 'calm' : 'normal', 'normal');
  apply(next);
  listeners.forEach(l => l());
};

/** Au démarrage de l'app : reprend la main sur public/theme-boot.js. */
export const startAppearance = () => apply(init());
/** Pour les tests : oublie l'état. */
export const resetAppearanceForTests = () => {
  state = null;
  listeners.clear();
};
export const useAppearance = () => ({ ...useSyncExternalStore(subscribe, init, init), update });
