// Accès au stockage local de l'appareil (localStorage) qui ne lève jamais d'erreur : en
// navigation privée, stockage bloqué ou quota plein, la lecture rend la valeur par défaut
// et l'écriture est simplement perdue (préférences, rien d'indispensable).

import { ignore } from './ignore';

export const lsGet = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch (e) {
    return ignore('stockage bloqué', null)(e);
  }
};

export const lsSet = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch (e) {
    ignore('quota ou stockage bloqué')(e);
  }
};

export const lsDel = (key: string): void => {
  try {
    localStorage.removeItem(key);
  } catch (e) {
    ignore('stockage bloqué')(e);
  }
};

/**
 * Valeur JSON enregistrée, ou `fallback` si absente, illisible, refusée par `isValid` (valeur
 * abîmée ou d'un ancien format) ou stockage bloqué.
 */
export const lsGetJSON = <T>(key: string, fallback: T, isValid?: (v: unknown) => v is T): T => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const value: unknown = JSON.parse(raw);
    return !isValid || isValid(value) ? (value as T) : fallback;
  } catch (e) {
    return ignore("illisible ou bloqué : valeur par défaut de l'appelant", fallback)(e);
  }
};

export const lsSetJSON = (key: string, value: unknown): void => lsSet(key, JSON.stringify(value));
