// Retour de Google : chaque refus s'arrête avant d'ouvrir une session, et le dit sur une page.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import worker, { type Env } from '../src/index';
import { b64urlEncode } from '../../src/lib/base64';
import { utf8 } from '../src/crypto';
import { userKey } from '../src/userRecords';
import { must } from '../../src/lib/must';
import { MemoryKV } from './kvFake';

const APP = 'https://owner.github.io/suivi-epargne/';
const W = 'https://api.example.workers.dev';
const CLIENT = 'client-123.apps.googleusercontent.com';
const DRIVE_SCOPE = 'openid email https://www.googleapis.com/auth/drive.file';

const claims = {
  sub: 'g-42',
  email: 'moi@example.com',
  email_verified: true,
  aud: CLIENT,
  iss: 'https://accounts.google.com',
  exp: 4_000_000_000,
};
const jwt = (payload: object) =>
  `${b64urlEncode(utf8('{"alg":"RS256"}'))}.${b64urlEncode(utf8(JSON.stringify(payload)))}.sig`;
const goodTokens = {
  access_token: 'jeton-acces',
  expires_in: 3599,
  refresh_token: 'jeton-durable',
  scope: DRIVE_SCOPE,
  id_token: jwt(claims),
};

let kv: MemoryKV;
let env: Env;
/** Jetons dont la révocation a été demandée à Google. */
let revoked: string[];
let exchanges: number;

/** Faux Google : `tokens` répond à l'échange du code, avec `status`. */
const google = (tokens: object, status = 200) => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === 'https://oauth2.googleapis.com/token') {
        exchanges++;
        return new Response(JSON.stringify(tokens), { status });
      }
      if (url === 'https://oauth2.googleapis.com/revoke') {
        revoked.push(new URLSearchParams(String(init?.body)).get('token') ?? '');
        return new Response('', { status: 200 });
      }
      throw new Error(`appel inattendu : ${url}`);
    }),
  );
};

/** Démarre une connexion, puis revient de Google avec `query` et le cookie du même navigateur. */
const callback = async (query = 'code=abc') => {
  const start = await worker.fetch(new Request(`${W}/auth/start?return=${encodeURIComponent(APP)}`), env);
  const state = must(new URL(must(start.headers.get('Location'), 'Location')).searchParams.get('state'), 'state');
  const cookie = must(must(start.headers.get('Set-Cookie'), 'cookie').split(';')[0], 'valeur du cookie');
  return worker.fetch(new Request(`${W}/auth/callback?state=${state}&${query}`, { headers: { Cookie: cookie } }), env);
};

/** Une page d'explication, sans redirection vers l'app, et rien d'écrit : ni session, ni compte, ni code. */
const expectRefused = async (res: Response, status: number, title: string) => {
  expect(res.status).toBe(status);
  expect(res.headers.get('Location')).toBeNull();
  expect(await res.text()).toContain(title);
  expect(kv.writes).toBe(0);
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-14T10:00:00Z'));
  kv = new MemoryKV();
  env = {
    STORE: kv.asKV(),
    GOOGLE_CLIENT_ID: CLIENT,
    GOOGLE_CLIENT_SECRET: 'secret-de-test',
    ENCRYPTION_KEY: b64urlEncode(crypto.getRandomValues(new Uint8Array(32))),
    VAPID_PUBLIC_KEY: '',
    VAPID_PRIVATE_KEY: '',
    VAPID_SUBJECT: APP,
    APP_URL: APP,
    ALLOWED_EMAILS: 'moi@example.com',
  };
  revoked = [];
  exchanges = 0;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('retour de Google : refus', () => {
  it("consentement refusé : connexion annulée, le code n'est jamais échangé", async () => {
    google(goodTokens);
    await expectRefused(await callback('error=access_denied&code=abc'), 400, 'Connexion annulée');
    expect(exchanges).toBe(0);
  });

  it('code absent : réponse incomplète, sans appel à Google', async () => {
    google(goodTokens);
    await expectRefused(await callback('scope=openid'), 400, 'Réponse de Google incomplète');
    expect(exchanges).toBe(0);
  });

  it('échange refusé par Google : 502', async () => {
    google({ error: 'invalid_client' }, 401);
    await expectRefused(await callback(), 502, 'Google a refusé l’échange du code');
  });

  it('identité absente : 502', async () => {
    google({ ...goodTokens, id_token: undefined });
    await expectRefused(await callback(), 502, 'Identité Google manquante');
  });

  it('identité illisible : 502, et le jeton durable reçu est révoqué', async () => {
    google({ ...goodTokens, id_token: 'pas-un-jeton' });
    await expectRefused(await callback(), 502, 'Identité Google invalide');
    expect(revoked).toEqual(['jeton-durable']);
  });

  it.each([
    ['adresse non autorisée', { email: 'autre@example.com' }],
    ['adresse non vérifiée', { email_verified: false }],
  ])('compte refusé (%s) : 403, et son jeton durable est révoqué', async (_cas, over) => {
    google({ ...goodTokens, id_token: jwt({ ...claims, ...over }) });
    await expectRefused(await callback(), 403, 'Compte non autorisé');
    expect(revoked).toEqual(['jeton-durable']);
  });

  it.each([
    ['Drive décoché', 'openid email'],
    ['aucun droit annoncé', undefined],
  ])("autorisation Drive manquante (%s) : page d'explication, aucune session créée", async (_cas, scope) => {
    google({ ...goodTokens, scope });
    await expectRefused(await callback(), 400, 'Autorisation Drive manquante');
  });

  it('pas de jeton durable pour un compte inconnu : 502, aucune session', async () => {
    google({ ...goodTokens, refresh_token: undefined });
    await expectRefused(await callback(), 502, 'jeton de longue durée');
  });

  it('pas de jeton durable mais compte déjà connu : la connexion aboutit et garde son jeton', async () => {
    const known = JSON.stringify({ email: 'moi@example.com', refreshTokenEnc: 'chiffré', updatedAt: 1 });
    await kv.put(userKey('g-42'), known);
    google({ ...goodTokens, refresh_token: undefined });
    const res = await callback();
    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toContain(`${APP}#login_code=`);
    expect(await kv.json(userKey('g-42'))).toMatchObject({ refreshTokenEnc: 'chiffré' });
    expect(kv.keysWithPrefix('sessions:')).toEqual(['sessions:g-42']);
  });
});
