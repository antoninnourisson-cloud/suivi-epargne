// « Annuler » après une proposition de la veille fiscale : remet les seuls réglages que la
// proposition a changés, ou refuse en entier si l'un d'eux a été retouché depuis. Fonction pure.
import type { FiscalConfig } from '../types';
import { revertFields, sameContent } from './sameContent';

/** Réglages composés, comparés valeur par valeur : changer le plafond du LDDS n'empêche pas d'annuler celui du Livret A. */
const GROUPS = ['ceilings', 'decote', 'legalMaturity'] as const;

/** Champs de `before` ou `after` que la modification a changés. */
const changedKeys = <T extends object>(before: T, after: T): (keyof T)[] =>
  ([...new Set([...Object.keys(before), ...Object.keys(after)])] as (keyof T)[]).filter(
    k => !sameContent(before[k], after[k]),
  );

/** Tous les champs changés reviennent à leur valeur d'avant, ou aucun (`null`). */
const revertAll = <T extends object>(current: T, before: T, after: T, except: readonly (keyof T)[] = []): T | null => {
  const keys = changedKeys(before, after).filter(k => !except.includes(k));
  return keys.every(k => sameContent(current[k], after[k])) ? revertFields(current, before, after, keys) : null;
};

/** Réglages une fois la proposition annulée ; `null` : un réglage qu'elle a changé a bougé depuis. */
export const revertFiscal = (current: FiscalConfig, before: FiscalConfig, after: FiscalConfig): FiscalConfig | null => {
  const inside: Partial<FiscalConfig> = {};
  const revertGroup = <K extends (typeof GROUPS)[number]>(k: K): boolean => {
    const [now, was, set] = [current[k], before[k], after[k]];
    if (!now || !was || !set || sameContent(was, set)) return true;
    const back = revertAll<object>(now, was, set);
    if (back === null) return false;
    inside[k] = back as FiscalConfig[K];
    return true;
  };
  const whole = GROUPS.filter(k => before[k] && after[k] && current[k]);
  if (!whole.every(revertGroup)) return null;
  const rest = revertAll(current, before, after, whole);
  return rest && { ...rest, ...inside };
};
