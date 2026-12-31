// À quel compte Google appartient la session ? Une empreinte, notée à côté des copies gardées sur l'appareil :
// la copie d'un compte n'est jamais proposée à un autre (AUDIT-DATA-21).
//
// Drive donne un identifiant technique (`permissionId`), sans autre droit que celui de Pécule sur ses propres
// fichiers (developers.google.com/workspace/drive/api/reference/rest/v3/about/get, vérifié le 31 décembre 2026).
// Ni l'adresse, ni le nom ne sont demandés, et l'identifiant lui-même n'est pas gardé : seulement son empreinte.
import { authedFetch } from './session';

/** Attente maximale : sans réponse, le compte reste inconnu et l'ouverture continue. */
const SILENCE_MS = 5_000;

const fingerprint = async (id: string): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`pecule:${id}`));
  return [...new Uint8Array(digest).slice(0, 12)].map(b => b.toString(16).padStart(2, '0')).join('');
};

/** Empreinte du compte connecté, ou null si Drive ne l'a pas dite. Ne lève jamais : les copies sont alors reconnues à leur seul fichier. */
export const connectedAccount = async (): Promise<string | null> => {
  try {
    const res = await authedFetch(
      'https://www.googleapis.com/drive/v3/about?fields=user(permissionId)',
      {},
      SILENCE_MS,
    );
    const body: unknown = await res.json();
    const user = body && typeof body === 'object' && 'user' in body ? body.user : null;
    const id = user && typeof user === 'object' && 'permissionId' in user ? user.permissionId : null;
    return typeof id === 'string' && id ? await fingerprint(id) : null;
  } catch (err) {
    console.warn("Compte Google non identifié : les copies de l'appareil sont reconnues à leur fichier", err);
    return null;
  }
};
