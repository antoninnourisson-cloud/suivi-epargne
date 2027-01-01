// Dernier essai de la veille fiscale en échec : une phrase claire à partir du code technique. Les codes du
// serveur Pécule (`BACKEND_…`) passent d'abord : lus après, un refus du serveur serait pris pour une clé Gemini refusée.

const SERVER: [RegExp, string][] = [
  [/SESSION_EXPIRED|BACKEND_401/, 'la session du serveur a expiré : reconnectez-vous.'],
  [/BACKEND_403/, 'le serveur a refusé la demande : reconnectez-vous.'],
  [/BACKEND_429/, "trop de vérifications aujourd'hui : réessayez demain."],
  [/BACKEND_502/, "le serveur n'a relevé aucune valeur cette fois (pages officielles ou IA indisponibles)."],
  [/BACKEND_503/, "l'IA du serveur est indisponible pour le moment."],
  [/BACKEND_UNREADABLE/, 'le serveur a répondu, mais pas dans le format attendu. Réessayez.'],
  [/BACKEND_TIMEOUT/, 'connexion impossible (réseau ou bloqueur).'],
  [/BACKEND_/, 'le serveur a rencontré un problème. Réessayez plus tard.'],
];
const GEMINI: [RegExp, string][] = [
  [/API_KEY_INVALID|API key not valid|\b40[13]\b/i, 'clé Gemini refusée : vérifiez-la dans Paramètres.'],
  [/\b429\b|quota|RESOURCE_EXHAUSTED/i, 'quota Gemini dépassé, réessayez plus tard.'],
  [
    /\b400\b.*(google_search|tool|grounding|search)|(google_search|tool|grounding|search).*\b400\b/i,
    "la recherche Google n'est pas disponible avec votre clé Gemini.",
  ],
  [/illisible/i, 'Gemini a répondu, mais pas dans le format attendu. Réessayez.'],
  [/Failed to fetch|NetworkError|TypeError/i, 'connexion impossible (réseau ou bloqueur).'],
];

/** La phrase, ou `undefined` quand l'erreur n'est pas connue (à noter dans le journal de l'appareil). */
export const knownWatchError = (error: string): string | undefined =>
  [...SERVER, ...GEMINI].find(([pattern]) => pattern.test(error))?.[1];

export const watchErrorText = (error: string): string =>
  knownWatchError(error) ?? "la vérification n'a pas abouti. Réessayez ; le détail est dans Paramètres, « Appareil ».";
