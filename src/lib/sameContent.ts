// Comparaison par contenu. Un document relu depuis Drive, un autre onglet ou une copie locale
// a de nouveaux objets pour les mêmes valeurs : comparer les références ferait croire à une
// modification (annulation refusée, ou faite à moitié). L'ordre des clés ne compte pas, et un
// champ `undefined` vaut un champ absent, comme dans le fichier.

/** Écriture JSON aux clés triées : deux objets de même contenu donnent le même texte. */
export const stableStringify = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`;
  if (v instanceof Written) return v.text;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    let text = '';
    for (const k of Object.keys(o).sort()) {
      if (o[k] !== undefined) text += `${text && ','}${JSON.stringify(k)}:${stableStringify(o[k])}`;
    }
    return `{${text}}`;
  }
  return JSON.stringify(v ?? null);
};

/** Partie déjà écrite par `writeOnce` : `stableStringify` la reprend telle quelle. */
class Written {
  constructor(readonly text: string) {}
}
const written = new WeakMap<object, string>();
/**
 * Liste dont chaque élément n'est écrit qu'une fois, tant que c'est le même objet : après un ajout,
 * seul le nouveau est écrit. Réservé aux objets jamais modifiés en place (l'état de l'app).
 */
export const writeOnce = (list: readonly object[]): unknown => {
  const parts = list.map(x => {
    const known = written.get(x);
    if (known !== undefined) return known;
    const text = stableStringify(x);
    written.set(x, text);
    return text;
  });
  return new Written(`[${parts.join(',')}]`);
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
