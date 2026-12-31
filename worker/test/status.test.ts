// GET /status : sonde publique de la surveillance quotidienne (.github/workflows/monitor.yml).
import { afterEach, describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import worker, { Env } from '../src/index';
import { MemoryKV } from './kvFake';

const makeEnv = (kv: MemoryKV) =>
  ({
    STORE: kv.asKV(),
    GOOGLE_CLIENT_ID: 'client',
    GOOGLE_CLIENT_SECRET: 's',
    ENCRYPTION_KEY: 'k',
    VAPID_PUBLIC_KEY: 'p',
    VAPID_PRIVATE_KEY: 'q',
    VAPID_SUBJECT: 'https://pecule-app.com/',
    APP_URL: 'https://pecule-app.com/',
  }) as Env;

const status = (env: Env) => worker.fetch(new Request('https://api.example.workers.dev/status'), env);
// Contrôle du site déjà fait il y a moins de 15 min : /status le reprend sans requête réseau.
const SITE = { checkedAt: new Date().toISOString(), ok: true, failing: [] };
const withSite = async (kv: MemoryKV) => {
  await kv.put('health:site', JSON.stringify(SITE));
  return kv;
};

describe('GET /status', () => {
  it('répond sans session, même avant la première tâche quotidienne', async () => {
    const res = await status(makeEnv(await withSite(new MemoryKV())));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      cron: { lastRunAt: null, ok: null },
      site: SITE,
      notifications: null,
      fiscalWatch: { lastSuccessAt: null, lastFailureAt: null, ok: null },
      history: [],
      monitor: { lastSeenAt: null },
    });
  });

  it("ne rend que l'heure et le résultat de la tâche, sans détail", async () => {
    const kv = await withSite(new MemoryKV());
    await kv.put(
      'health:cron',
      JSON.stringify({ lastRunAt: '2026-10-07T07:00:00.000Z', ok: false, error: 'détail interne', usersProcessed: 3 }),
    );
    const body = await (await status(makeEnv(kv))).json();
    expect(body).toEqual({
      ok: true,
      cron: { lastRunAt: '2026-10-07T07:00:00.000Z', ok: false },
      site: SITE,
      notifications: null,
      fiscalWatch: { lastSuccessAt: null, lastFailureAt: null, ok: null },
      history: [],
      monitor: { lastSeenAt: null },
    });
  });

  it('rend la veille fiscale du lundi et les derniers passages des crons, sans détail', async () => {
    const kv = await withSite(new MemoryKV());
    await kv.put(
      'health:fiscal-watch',
      JSON.stringify({
        lastSuccessAt: '2026-10-19T05:00:00.000Z',
        lastFailureAt: '2026-10-26T05:00:00.000Z',
        ok: false,
      }),
    );
    const history = [
      { at: '2026-10-28T07:00:00.000Z', cron: 'daily', ok: false, errors: ['drive', 'token'] },
      { at: '2026-10-26T05:00:00.000Z', cron: 'fiscal-watch', ok: false, errors: ['watch'] },
    ];
    await kv.put('health:cron-log', JSON.stringify(history));
    const body = await (await status(makeEnv(kv))).json();
    expect(body).toMatchObject({
      fiscalWatch: { lastSuccessAt: '2026-10-19T05:00:00.000Z', lastFailureAt: '2026-10-26T05:00:00.000Z', ok: false },
      history,
    });
  });
});

describe('/status : la surveillance laisse une trace', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  const from = (env: Env, query: string) =>
    worker.fetch(new Request(`https://api.example.workers.dev/status${query}`), env);
  const seen = async (kv: MemoryKV) => (await kv.get<{ seenAt: number }>('health:monitor', 'json'))?.seenAt ?? null;

  it("seule la surveillance compte, et la date ne change qu'une fois par heure", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-31T06:17:00Z'));
    const kv = await withSite(new MemoryKV());
    const env = makeEnv(kv);
    await from(env, '');
    expect(await seen(kv)).toBeNull();
    expect(await (await from(env, '?from=monitor')).json()).toMatchObject({
      monitor: { lastSeenAt: '2026-12-31T06:17:00.000Z' },
    });
    vi.setSystemTime(new Date('2026-12-31T06:50:00Z'));
    await from(env, '?from=monitor');
    expect(await seen(kv)).toBe('2026-12-31T06:17:00.000Z');
    vi.setSystemTime(new Date('2027-01-01T09:40:00Z'));
    await from(env, '?from=monitor');
    expect(await seen(kv)).toBe('2027-01-01T09:40:00.000Z');
  });

  it('une date illisible est remplacée ; une écriture impossible ne coupe pas la sonde', async () => {
    const kv = await withSite(new MemoryKV());
    await kv.put('health:monitor', JSON.stringify({ seenAt: 'hier' }));
    expect(await (await status(makeEnv(kv))).json()).toMatchObject({ monitor: { lastSeenAt: null } });
    await from(makeEnv(kv), '?from=monitor');
    expect(await seen(kv)).toMatch(/^\d{4}-/);

    vi.spyOn(console, 'error').mockImplementation(() => {});
    const full = await withSite(new MemoryKV());
    vi.spyOn(full, 'put').mockRejectedValue(new Error('KV quota'));
    const res = await from(makeEnv(full), '?from=monitor');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true });
  });

  it('site muet : la réponse part quand même, avec la tâche et les notifications', async () => {
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
      const c = new AbortController();
      setTimeout(() => c.abort(), 5);
      return c.signal;
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise((_, refuse) => {
            init?.signal?.addEventListener('abort', () => refuse(new DOMException('trop long', 'TimeoutError')));
          }),
      ),
    );
    const kv = new MemoryKV();
    await kv.put(
      'health:cron',
      JSON.stringify({
        lastRunAt: '2026-12-31T07:00:00.000Z',
        ok: true,
        usersProcessed: 1,
        notifications: { attempted: 1, delivered: 1, failed: 0 },
      }),
    );
    const body = await (await status(makeEnv(kv))).json();
    expect(body).toMatchObject({ ok: true, cron: { ok: true }, notifications: { delivered: 1 }, site: { ok: false } });
    vi.unstubAllGlobals();
  });

  it('monitor.yml passe bien par cette adresse', () => {
    expect(readFileSync(new URL('../../.github/workflows/monitor.yml', import.meta.url), 'utf8')).toContain(
      '"$api/status?from=monitor"',
    );
  });
});
