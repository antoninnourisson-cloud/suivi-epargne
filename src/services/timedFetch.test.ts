// Délai et coupures d'une requête, lecture de la réponse comprise (AUDIT-BUG-03).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NetworkError } from '../lib/networkError';
import { timedFetch } from './timedFetch';

const bytes = (text: string) => new TextEncoder().encode(text);
/** Réponse dont le corps est piloté par le test : morceaux, silence, coupure. */
const streamed = () => {
  let push: ReadableStreamDefaultController<Uint8Array> | null = null;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      push = c;
    },
  });
  if (!push) throw new Error('flux non démarré');
  const stream: ReadableStreamDefaultController<Uint8Array> = push;
  return { stream, response: new Response(body, { status: 200, headers: { 'X-Test': 'oui' } }) };
};
const outcome = (p: Promise<unknown>) =>
  p.then(
    value => ({ value }),
    (error: unknown) => ({ error }),
  );
const settled = async (p: Promise<unknown>) =>
  Promise.race([
    p.then(
      () => true,
      () => true,
    ),
    new Promise(r => {
      setImmediate(() => r(false));
    }),
  ]);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('timedFetch', () => {
  it('en-têtes puis silence : panne de réseau au bout du délai, jamais une attente sans fin', async () => {
    const { stream, response } = streamed();
    stream.enqueue(bytes('{"accounts":'));
    vi.stubGlobal('fetch', async () => response);
    const done = outcome(timedFetch('https://drive.test/f'));
    await vi.advanceTimersByTimeAsync(29_000);
    expect(await settled(done)).toBe(false);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await done).toMatchObject({ error: { name: 'NetworkError', message: 'NETWORK_TIMEOUT' } });
  });

  it('rien du tout, pas même les en-têtes : même réponse', async () => {
    vi.stubGlobal(
      'fetch',
      (_url: string, init: RequestInit) =>
        new Promise((_, reject) => {
          init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        }),
    );
    const done = outcome(timedFetch('https://drive.test/f', {}, 20_000, 'BACKEND_TIMEOUT'));
    await vi.advanceTimersByTimeAsync(20_100);
    expect(await done).toMatchObject({ error: { name: 'NetworkError', message: 'BACKEND_TIMEOUT' } });
  });

  it('connexion coupée au milieu du corps : panne de réseau, pas une « erreur inattendue »', async () => {
    const { stream, response } = streamed();
    stream.enqueue(bytes('{"accounts":'));
    vi.stubGlobal('fetch', async () => response);
    const done = outcome(timedFetch('https://drive.test/f'));
    stream.error(new TypeError('terminated'));
    const { error } = (await done) as { error: unknown };
    expect(error).toBeInstanceOf(NetworkError);
  });

  it('gros fichier sur un réseau lent : tant que des morceaux arrivent, on attend', async () => {
    const { stream, response } = streamed();
    vi.stubGlobal('fetch', async () => response);
    const done = timedFetch('https://drive.test/f');
    for (const part of ['{"a"', ':1,', '"b":', '2}']) {
      await vi.advanceTimersByTimeAsync(25_000); // 100 secondes au total, jamais 30 de silence
      stream.enqueue(bytes(part));
    }
    stream.close();
    const res = await done;
    expect([res.status, res.headers.get('X-Test'), await res.json()]).toEqual([200, 'oui', { a: 1, b: 2 }]);
  });

  it('réponse au compte-gouttes : abandonnée au bout de cinq minutes', async () => {
    const { stream, response } = streamed();
    vi.stubGlobal('fetch', async () => response);
    const done = outcome(timedFetch('https://drive.test/f'));
    for (let i = 0; i < 15; i++) {
      stream.enqueue(bytes(' '));
      await vi.advanceTimersByTimeAsync(20_000);
    }
    expect(await done).toMatchObject({ error: { message: 'NETWORK_TIMEOUT' } });
  });

  it('gros envoi : le délai tient compte de la taille à envoyer', async () => {
    vi.stubGlobal(
      'fetch',
      (_url: string, init: RequestInit) =>
        new Promise((resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
          setTimeout(() => resolve(new Response('{}')), 60_000);
        }),
    );
    const big = outcome(timedFetch('https://drive.test/f', { method: 'PATCH', body: 'x'.repeat(1_000_000) }));
    const small = outcome(timedFetch('https://drive.test/f', { method: 'PATCH', body: '{}' }));
    await vi.advanceTimersByTimeAsync(61_000);
    expect(await small).toMatchObject({ error: { message: 'NETWORK_TIMEOUT' } });
    expect(await big).toMatchObject({ value: { status: 200 } });
  });

  it("contenu bien reçu mais abîmé : ce n'est pas une panne de réseau", async () => {
    vi.stubGlobal('fetch', async () => new Response('{"accounts":', { status: 200 }));
    await expect((await timedFetch('https://drive.test/f')).json()).rejects.toBeInstanceOf(SyntaxError);
  });

  it('refus du serveur et réponse sans corps : statut conservé', async () => {
    vi.stubGlobal('fetch', async () => new Response('plein', { status: 403, statusText: 'Forbidden' }));
    const refused = await timedFetch('https://drive.test/f');
    expect([refused.ok, refused.status, refused.statusText, await refused.text()]).toEqual([
      false,
      403,
      'Forbidden',
      'plein',
    ]);
    vi.stubGlobal('fetch', async () => new Response(null, { status: 204 }));
    expect((await timedFetch('https://drive.test/f')).status).toBe(204);
  });
});
