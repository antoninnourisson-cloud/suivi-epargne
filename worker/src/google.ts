// ================================================
// FILE: worker/src/google.ts
// Échanges avec Google : flux OAuth « Authorization Code » (le seul qui délivre un
// refresh token longue durée, d'où ce serveur) et lecture du fichier de données Drive
// pour la tâche quotidienne des notifications.
// ================================================

// Mêmes droits que l'app + identité (openid/email) pour savoir QUI se connecte.
// drive.file reste limité aux fichiers créés par l'app : le serveur ne voit rien d'autre
// sur le Drive. Le client OAuth doit être LE MÊME que celui de l'app, sinon drive.file ne
// donnerait pas accès au fichier existant.
import { clockMs } from '../../src/lib/clock';
import type { GlobalAppData } from '../../src/types';
import { migrate } from '../../src/lib/schema';
import { ignore } from '../../src/lib/ignore';

export const OAUTH_SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/drive.file'].join(' ');

export interface TokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  id_token?: string;
  scope?: string;
}

export class GoogleAuthError extends Error {
  // `invalid_grant` = refresh token révoqué ou expiré : il faut se reconnecter.
  // `status` : statut HTTP de la réponse, absent si Google n'a pas répondu.
  constructor(
    public code: string,
    message: string,
    public status?: number,
  ) {
    super(message);
    this.name = 'GoogleAuthError';
  }
}

/** Délais maximaux (ms) des appels sortants : sans eux, un service qui ne répond pas bloque la tournée. */
export const TOKEN_TIMEOUT_MS = 10_000;
const DRIVE_TIMEOUT_MS = 15_000;

const isTimeout = (e: unknown): boolean => e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');

const postToken = async (params: Record<string, string>): Promise<TokenResponse> => {
  let res: Response;
  try {
    res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params),
      signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
    });
  } catch (e) {
    // Classé « jeton » (CronErrors), et distinct d'invalid_grant : une lenteur ne purge rien.
    if (isTimeout(e)) throw new GoogleAuthError('TIMEOUT', 'Google token endpoint timeout');
    throw new GoogleAuthError('NETWORK', 'Google token endpoint unreachable');
  }
  const json = await res
    .json<Partial<TokenResponse> & { error?: string; error_description?: string }>()
    .catch(ignore('corps illisible : le code HTTP suffit', null));
  if (!res.ok)
    throw new GoogleAuthError(
      json?.error || `HTTP_${res.status}`,
      json?.error_description || 'Google token endpoint error',
      res.status,
    );
  // Réponse coupée ou vide : sans jeton, la suite échouerait chez Drive sous un autre nom.
  if (!json || typeof json.access_token !== 'string' || !json.access_token)
    throw new GoogleAuthError('BAD_RESPONSE', 'Google token endpoint: no access token', res.status);
  return { ...json, access_token: json.access_token, expires_in: json.expires_in ?? 0 };
};

export const exchangeCode = (code: string, clientId: string, clientSecret: string, redirectUri: string) =>
  postToken({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
  });

export const refreshAccessToken = (refreshToken: string, clientId: string, clientSecret: string) =>
  postToken({
    refresh_token: refreshToken,
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: 'refresh_token',
  });

/**
 * Identité portée par l'id_token. Pas de vérification de signature : le jeton vient
 * DIRECTEMENT de l'endpoint de Google, en back-channel TLS authentifié par le secret
 * client — cas explicitement prévu par OpenID Connect Core §3.1.3.7.
 */
interface IdTokenClaims {
  sub: string;
  email?: string;
  email_verified?: boolean;
  aud?: string | string[];
  iss?: string;
  exp?: number;
  azp?: string;
}

export const decodeIdToken = (idToken: string): IdTokenClaims => {
  const payload = idToken.split('.')[1];
  if (payload === undefined) throw new Error('id_token sans contenu');
  const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (payload.length % 4)) % 4));
  return JSON.parse(decodeURIComponent(escape(json)));
};

const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

/**
 * Même reçu en back-channel, on vérifie que le jeton est bien émis par Google POUR ce
 * client (OIDC Core §3.1.3.7, points 2-3) et qu'il n'est pas expiré.
 */
export const verifyIdTokenClaims = (
  claims: IdTokenClaims,
  clientId: string,
  nowSeconds = Math.floor(clockMs() / 1000),
): boolean => {
  if (!claims || typeof claims.sub !== 'string' || !claims.sub) return false;
  if (!claims.iss || !GOOGLE_ISSUERS.includes(claims.iss)) return false;
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes(clientId)) return false;
  if (Array.isArray(claims.aud) && claims.aud.length > 1 && claims.azp !== clientId) return false;
  if (typeof claims.exp === 'number' && claims.exp + 300 < nowSeconds) return false;
  return true;
};

export const revokeToken = (token: string) =>
  fetch('https://oauth2.googleapis.com/revoke', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token }),
    signal: AbortSignal.timeout(DRIVE_TIMEOUT_MS),
  }).catch(ignore('révocation au mieux : le compte est effacé ici de toute façon'));

/** Délai dépassé ou réseau coupé pendant un appel Drive : classé « drive » (categorizeCronError). */
const driveFailure = (e: unknown): never => {
  throw new Error(isTimeout(e) ? 'DRIVE_TIMEOUT' : `DRIVE_NETWORK_${e instanceof Error ? e.name : 'ERROR'}`);
};

const DATA_FILE_NAME = 'suivi_epargne.json';

/** Fichier de données de l'utilisateur, passé par `migrate()` comme dans l'app : un ancien
 *  format ou un fichier abîmé ne fausse pas les rappels. `null` s'il n'existe pas.
 *  Même recherche que l'app (findConfigFiles) : avec des fichiers en double, c'est le plus
 *  récemment modifié qui compte (le plus ancien, par date de création, donnerait des rappels
 *  sur des données périmées). */
export const readDataFile = async (accessToken: string): Promise<GlobalAppData | null> => {
  const q = encodeURIComponent(`name = '${DATA_FILE_NAME}' and trashed = false`);
  const order = encodeURIComponent('modifiedTime desc');
  const list = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,modifiedTime)&orderBy=${order}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(DRIVE_TIMEOUT_MS),
    },
  ).catch(driveFailure);
  if (!list.ok) throw new Error(`DRIVE_LIST_${list.status}`);
  const [latest] = (((await list.json()) as { files?: { id: string; modifiedTime?: string }[] }).files || [])
    // Tri refait ici, comme dans l'app : l'ordre de l'API n'est pas une garantie.
    .sort((a, b) => (b.modifiedTime || '').localeCompare(a.modifiedTime || ''));
  if (!latest) return null;
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${latest.id}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(DRIVE_TIMEOUT_MS),
  }).catch(driveFailure);
  if (!res.ok) throw new Error(`DRIVE_READ_${res.status}`);
  // Le délai court aussi pendant la lecture du corps.
  return migrate(await res.json().catch(driveFailure));
};
