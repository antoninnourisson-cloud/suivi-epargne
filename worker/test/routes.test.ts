// Table des routes : toute route connectée qui écrit est plafonnée par compte, sans exception possible.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { type Env } from '../src/index';
import { ROUTES } from '../src/routes';
import { createSession } from '../src/sessions';
import { b64urlEncode } from '../../src/lib/base64';
import { MemoryKV } from './kvFake';

const W = 'https://api.example.workers.dev';
/** Sans session : le code de connexion (usage unique) et « Me le rappeler demain » (jeton signé). */
const OPEN_WRITES = ['POST /auth/exchange', 'POST /push/snooze'];
const names = Object.keys(ROUTES);
const writes = names.filter(name => !name.startsWith('GET ') && !OPEN_WRITES.includes(name));

let kv: MemoryKV;
let env: Env;
let limited: string[];
const outside = vi.fn(async () => new Response('{}', { status: 200 }));

/** Laisse passer l'adresse (premier limiteur), refuse le compte. */
const refuseAccount = {
  limit: async ({ key }: { key: string }) => {
    if (!key.endsWith(':u1')) return { success: true };
    limited.push(key);
    return { success: false };
  },
} as RateLimit;

const request = (name: string, token?: string) => {
  const [method = '', path = ''] = name.split(' ');
  return worker.fetch(
    new Request(`${W}${path}`, {
      method,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'CF-Connecting-IP': '203.0.113.7' },
      ...(method === 'GET' ? {} : { body: '{}' }),
    }),
    env,
  );
};

beforeEach(async () => {
  kv = new MemoryKV();
  limited = [];
  env = {
    STORE: kv.asKV(),
    GOOGLE_CLIENT_ID: 'client',
    GOOGLE_CLIENT_SECRET: 'secret',
    ENCRYPTION_KEY: b64urlEncode(crypto.getRandomValues(new Uint8Array(32))),
    VAPID_PUBLIC_KEY: 'publique',
    VAPID_PRIVATE_KEY: 'privée',
    VAPID_SUBJECT: 'https://pecule-app.com/',
    APP_URL: 'https://pecule-app.com/',
    ALLOWED_EMAILS: 'me@example.com',
    AUTH_LIMITER: refuseAccount,
    API_LIMITER: refuseAccount,
  };
  await kv.put('backup:u1:2026-10-01', '{}');
  outside.mockClear();
  vi.stubGlobal('fetch', outside);
});
afterEach(() => vi.unstubAllGlobals());

describe('plafond par compte', () => {
  it('la table contient bien les routes qui écrivent', () => {
    expect(writes).toEqual(expect.arrayContaining(['PUT /backup', 'DELETE /backup', 'POST /push/test', 'POST /token']));
    expect(names).toEqual(expect.arrayContaining(OPEN_WRITES));
  });

  it.each(writes)('%s : 429 au-delà du plafond, rien d’écrit ni d’envoyé', async name => {
    const { token } = await createSession(kv.asKV(), 'u1', 'me@example.com');
    const before = kv.writes;
    const res = await request(name, token);
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('60');
    expect(await res.json()).toEqual({ error: 'RATE_LIMITED' });
    expect(limited).toHaveLength(1);
    expect(kv.writes).toBe(before);
    expect(outside).not.toHaveBeenCalled();
  });

  it.each(writes)('%s : refusée sans session', async name => {
    const res = await request(name);
    // Déconnexion sans session connue : réponse « ok », il n'y a rien à fermer.
    expect(res.status).toBe(name === 'POST /auth/logout' ? 200 : 401);
    expect(limited).toEqual([]);
  });

  it('une lecture ne compte pas dans ce plafond', async () => {
    const { token } = await createSession(kv.asKV(), 'u1', 'me@example.com');
    expect((await request('GET /backup', token)).status).toBe(200);
    expect((await request('GET /auth/sessions', token)).status).toBe(200);
    expect(limited).toEqual([]);
  });
});

it('adresse inconnue : 404 ; une copie se lit à sa date ; autre méthode sur une copie : 405', async () => {
  delete env.API_LIMITER;
  const { token } = await createSession(kv.asKV(), 'u1', 'me@example.com');
  expect((await request('GET /absent', token)).status).toBe(404);
  expect((await request('GET /backup/2026-10-01', token)).status).toBe(200);
  expect((await request('GET /backup/2026-10-02', token)).status).toBe(404);
  expect((await request('POST /backup', token)).status).toBe(405);
  expect((await request('GET /backup/2026-10-01/x', token)).status).toBe(404);
});
