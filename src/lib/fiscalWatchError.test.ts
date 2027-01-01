// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { knownWatchError, watchErrorText } from './fiscalWatchError';

describe('veille fiscale en échec : la bonne cause, sans code affiché', () => {
  it.each([
    ['BACKEND_401', /session du serveur.*reconnectez-vous/],
    ['SESSION_EXPIRED', /session du serveur.*reconnectez-vous/],
    ['BACKEND_403', /serveur a refusé.*reconnectez-vous/],
    ['BACKEND_429', /trop de vérifications aujourd'hui/],
    ['BACKEND_500', /serveur a rencontré un problème/],
    ['BACKEND_502', /aucune valeur cette fois/],
    ['BACKEND_503', /IA du serveur est indisponible/],
    ['BACKEND_UNREADABLE', /pas dans le format attendu/],
    ['BACKEND_TIMEOUT', /connexion impossible/],
    ['[403] API key not valid', /clé Gemini refusée/],
    ['{"error":{"code":401}}', /clé Gemini refusée/],
    ['429 RESOURCE_EXHAUSTED', /quota Gemini dépassé/],
    ['400 google_search is not supported', /recherche Google n'est pas disponible/],
    ['tool not supported (400)', /recherche Google n'est pas disponible/],
    ['Réponse de Gemini illisible', /Gemini a répondu/],
    ['TypeError: Failed to fetch', /connexion impossible/],
  ])('%s', (code, text) => {
    expect(watchErrorText(code)).toMatch(text);
    expect(watchErrorText(code)).not.toMatch(/BACKEND|\d{3}|_/);
  });

  it('un code du serveur ne parle jamais de la clé Gemini', () => {
    for (const code of [400, 401, 403, 404, 429, 500, 502, 503])
      expect(watchErrorText(`BACKEND_${code}`)).not.toMatch(/Gemini/);
  });

  it('erreur inconnue : elle le dit, sans montrer le texte brut', () => {
    expect(knownWatchError('boum 0x12')).toBeUndefined();
    expect(watchErrorText('boum 0x12')).toBe(
      "la vérification n'a pas abouti. Réessayez ; le détail est dans Paramètres, « Appareil ».",
    );
  });
});
