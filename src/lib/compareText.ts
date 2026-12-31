/**
 * Ordre de deux textes sans accents : dates AAAA-MM-JJ, identifiants. Des dizaines de fois plus rapide que
 * `localeCompare`, qui reste la règle pour un nom affiché (« Épargne » se range avant « Livret »).
 */
export const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
