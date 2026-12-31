// Lecture des libellés de la banque et des vôtres.

/** Texte comparable : sans accents, minuscules, mots séparés par une espace. */
export const normalizeLabel = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * Libellé qui désigne des intérêts (« Intérêts », « INTERETS CREDITEURS 2026 », « intérêts2026 »). La même
 * réponse pour une ligne de relevé et pour un ajout rapide, que les accents soient composés ou non.
 */
export const isInterestLabel = (label: string | undefined): boolean =>
  /(^|[^a-z])interets?($|[^a-z])/.test(normalizeLabel(label ?? ''));
