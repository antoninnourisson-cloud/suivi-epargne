// GET /fiscal-sources : pages officielles relayées à l'app, gardées trois jours si assez d'entre elles répondent.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { Env } from '../src/index';
import { FISCAL_SOURCE_URLS, type FiscalSource } from '../src/fiscalSources';
import { createSession } from '../src/sessions';
import { MemoryKV } from './kvFake';

const APP = 'https://pecule-app.com/';
let kv: MemoryKV;
let env: Env;
let token: string;

const sources = async (bearer?: string) => {
  const headers = new Headers({ Origin: 'https://pecule-app.com' });
  if (bearer) headers.set('Authorization', `Bearer ${bearer}`);
  return worker.fetch(new Request('https://api.example.workers.dev/fiscal-sources', { headers }), env);
};
const answered = async (res: Response) => ((await res.json()) as { sources: FiscalSource[] }).sources.map(s => s.ok);

/** Les `working` premières pages répondent, les autres sont en panne. */
const pages = (working: number) => {
  const mock = vi.fn(async (url: string | URL | Request) =>
    FISCAL_SOURCE_URLS.findIndex(s => s.url === String(url)) < working
      ? new Response(`<main><p>${'Le taux du livret est fixé par arrêté. '.repeat(20)}</p></main>`)
      : new Response('panne', { status: 503 }),
  );
  vi.stubGlobal('fetch', mock);
  return mock;
};

beforeEach(async () => {
  kv = new MemoryKV();
  env = {
    STORE: kv.asKV(),
    GOOGLE_CLIENT_ID: 'client',
    GOOGLE_CLIENT_SECRET: 'secret',
    ENCRYPTION_KEY: 'k',
    VAPID_PUBLIC_KEY: 'x',
    VAPID_PRIVATE_KEY: 'x',
    VAPID_SUBJECT: APP,
    APP_URL: APP,
    ALLOWED_EMAILS: 'me@example.com',
  };
  token = (await createSession(env.STORE, 'moi', 'me@example.com')).token;
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('GET /fiscal-sources', () => {
  it('sans session : refusé, aucune page demandée', async () => {
    const mock = pages(FISCAL_SOURCE_URLS.length);
    expect((await sources()).status).toBe(401);
    expect(mock).not.toHaveBeenCalled();
  });

  it('assez de pages lues : gardées, la seconde demande ne sollicite plus les sites officiels', async () => {
    const mock = pages(4);
    expect((await answered(await sources(token))).filter(Boolean)).toHaveLength(4);
    expect(mock).toHaveBeenCalledTimes(FISCAL_SOURCE_URLS.length);
    expect((await answered(await sources(token))).filter(Boolean)).toHaveLength(4);
    expect(mock).toHaveBeenCalledTimes(FISCAL_SOURCE_URLS.length);
  });

  it('trop de pages en panne : rien n’est gardé, la demande suivante essaie de nouveau', async () => {
    pages(3);
    expect((await answered(await sources(token))).filter(Boolean)).toHaveLength(3);
    const mock = pages(FISCAL_SOURCE_URLS.length);
    expect((await answered(await sources(token))).every(Boolean)).toBe(true);
    expect(mock).toHaveBeenCalled();
  });
});
