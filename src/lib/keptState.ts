// Un état gardé en mémoire de l'onglet, hors des écrans : changer d'écran puis revenir ne perd pas une
// lecture déjà payée en quota. Jamais écrit sur l'appareil ; oublié à la déconnexion (forgetKeptStates).
import { useSyncExternalStore } from 'react';

export interface KeptState<T> {
  get: () => T;
  set: (next: T | ((prev: T) => T)) => void;
  subscribe: (listener: () => void) => () => void;
}

const kept = new Set<() => void>();

/** État d'un seul affichage (une feuille) : il disparaît avec elle. */
export const createState = <T extends object | null>(initial: T): KeptState<T> => {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: next => {
      value = typeof next === 'function' ? next(value) : next;
      listeners.forEach(l => l());
    },
    subscribe: listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};

/** État d'un écran, gardé quand on le quitte. À créer une seule fois, au chargement du module. */
export const createKeptState = <T extends object | null>(initial: T): KeptState<T> => {
  const state = createState(initial);
  kept.add(() => state.set(() => initial));
  return state;
};

export const useKeptState = <T>(state: KeptState<T>): T => useSyncExternalStore(state.subscribe, state.get, state.get);

/** Déconnexion : rien ne passe au compte suivant. */
export const forgetKeptStates = (): void => kept.forEach(reset => reset());
