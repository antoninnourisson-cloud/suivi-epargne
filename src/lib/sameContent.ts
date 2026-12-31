// Comparaison par contenu. Un document relu depuis Drive, un autre onglet ou une copie locale
// a de nouveaux objets pour les mêmes valeurs : comparer les références ferait croire à une
// modification (annulation refusée, ou faite à moitié). L'ordre des clés ne compte pas, et un
// champ `undefined` vaut un champ absent, comme dans le fichier.

/** Écriture JSON aux clés triées : deux objets de même contenu donnent le même texte. */
export const stableStringify = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .sort()
      .filter(k => o[k] !== undefined)
      .map(k => `${JSON.stringify(k)}:${stableStringify(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v ?? null);
};

/** Même contenu ? `undefined` n'est égal qu'à `undefined` (ni à `null`, ni à une liste vide). */
export const sameContent = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  return stableStringify(a) === stableStringify(b);
};

/**
 * Annule une modification champ par champ : un champ que la modification a changé (`before` →
 * `after`) et que personne n'a retouché depuis revient à sa valeur d'avant ; les autres restent.
 */
export const revertFields = <T extends object>(current: T, before: T, after: T, keys: readonly (keyof T)[]): T => {
  const out: Partial<T> = { ...current };
  for (const k of keys) {
    if (sameContent(before[k], after[k]) || !sameContent(current[k], after[k])) continue;
    if (before[k] === undefined) delete out[k];
    else out[k] = before[k];
  }
  return out as T;
};
