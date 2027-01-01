import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  askPecule,
  buildAskSystemPrompt,
  cleanAnswer,
  describeAskError,
  askDateLabel,
  ASK_QUESTION_MAX,
} from './askPecule';
import { GeminiError } from './geminiService';

const reply = (text: string) =>
  new Response(
    JSON.stringify({ candidates: [{ content: { parts: [{ text: 'réflexion', thought: true }, { text }] } }] }),
    { status: 200 },
  );

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('askPecule', () => {
  it("envoie la consigne, le résumé et la conversation, sans outil, clé dans l'en-tête", async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => reply('Vous avez épargné **600 €**.'));
    vi.stubGlobal('fetch', fetchMock);
    const history = [
      { role: 'model' as const, text: 'orpheline' },
      { role: 'user' as const, text: 'Bonjour' },
      { role: 'model' as const, text: 'Bonjour !' },
    ];
    const answer = await askPecule(
      'cle',
      { json: '{"totaux":{"solde":1}}', asOf: '2026-10-28' },
      history,
      `  ${'x'.repeat(ASK_QUESTION_MAX + 50)}  `,
      { retryDelaysMs: [] },
    );
    expect(answer).toBe('Vous avez épargné 600 €.');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain(':generateContent');
    expect(url).not.toContain('cle');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('cle');
    const body = JSON.parse(String(init.body));
    expect(body.tools).toEqual([{ code_execution: {} }]);
    expect(body.system_instruction.parts[0].text).toContain('{"totaux":{"solde":1}}');
    expect(body.system_instruction.parts[0].text).toContain('28 octobre 2026');
    // La conversation commence par une question ; la dernière question est raccourcie.
    expect(body.contents.map((c: { role: string }) => c.role)).toEqual(['user', 'model', 'user']);
    expect(body.contents[2].parts[0].text).toHaveLength(ASK_QUESTION_MAX);
  });

  it('garde le texte de la réponse sans le code exécuté, et réinterroge sans outil si le modèle le refuse', async () => {
    const withCode = new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                { executableCode: { language: 'PYTHON', code: 'print(1+2)' } },
                { codeExecutionResult: { outcome: 'OUTCOME_OK', output: '3' } },
                { text: 'Total : 3 €.' },
              ],
            },
          },
        ],
      }),
      { status: 200 },
    );
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => withCode),
    );
    expect(await askPecule('cle', { json: '{}', asOf: '2026-10-28' }, [], 'Total ?', { retryDelaysMs: [] })).toBe(
      'Total : 3 €.',
    );

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('code execution is not supported', { status: 400 }))
      .mockResolvedValueOnce(reply('Sans outil.'));
    vi.stubGlobal('fetch', fetchMock);
    expect(await askPecule('cle', { json: '{}', asOf: '2026-10-28' }, [], 'Total ?', { retryDelaysMs: [] })).toBe(
      'Sans outil.',
    );
    expect(JSON.parse(String(fetchMock.mock.calls[1][1].body)).tools).toBeUndefined();
  });

  it('lève une GeminiError AUTH quand la clé est refusée', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('denied', { status: 403 })),
    );
    const err = await askPecule('cle', { json: '{}', asOf: '2026-10-28' }, [], 'Question', { retryDelaysMs: [] }).catch(
      e => e,
    );
    expect(err).toBeInstanceOf(GeminiError);
    expect(describeAskError(err)).toMatch(/refuse la clé/);
  });
});

describe('aides de « Demander à Pécule »', () => {
  it('traduit les erreurs en français', () => {
    expect(describeAskError(new GeminiError('x', 'OVERLOADED'))).toMatch(/très sollicité/);
    expect(describeAskError(new GeminiError('RÉPONSE_GEMINI_VIDE'))).toMatch(/n'a pas pu répondre/);
    expect(describeAskError(new TypeError('Failed to fetch'))).toMatch(/connexion/);
  });

  it('nettoie la mise en forme et raccourcit une réponse trop longue', () => {
    expect(cleanAnswer('## Titre\n* un\n• deux\n**gras**')).toBe('Titre\n- un\n- deux\ngras');
    expect(cleanAnswer('a'.repeat(7000))).toHaveLength(6001);
  });

  it('donne la consigne en français, avec la date du résumé', () => {
    expect(askDateLabel('2026-01-05')).toBe('5 janvier 2026');
    const prompt = buildAskSystemPrompt('{}', '2026-01-05');
    expect(prompt).toMatch(/N'invente jamais de chiffre/);
    expect(prompt).toMatch(/ne permettent pas de répondre/);
    expect(prompt).toMatch(/Tu ne peux rien modifier/);
  });
});

describe('askPecule : attente bornée (AUDIT-UX-29)', () => {
  const snapshot = { json: '{}', asOf: '2026-10-28' };
  /** Google ne répond jamais : seul l'abandon de la requête termine l'appel. */
  const silent = (_url: string, init: RequestInit) =>
    new Promise<Response>((_, reject) => {
      init.signal?.addEventListener('abort', () => reject(new DOMException('abandon', 'AbortError')));
    });
  const settle = (p: Promise<string>) => {
    const seen: { code?: string; at?: number } = {};
    const start = Date.now();
    void p.catch((e: unknown) => {
      seen.code = e instanceof GeminiError ? e.code : 'autre';
      seen.at = Date.now() - start;
    });
    return seen;
  };

  it('service muet : un message en 90 secondes au plus', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn(silent));
    const seen = settle(askPecule('cle', snapshot, [], 'Combien ?'));
    await vi.advanceTimersByTimeAsync(90_000);
    expect(seen.code).toBe('OVERLOADED');
    expect(seen.at).toBeLessThanOrEqual(90_000);
  });

  it('service lent et saturé à chaque essai : la même limite', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        await new Promise(r => setTimeout(r, 40_000));
        return new Response('', { status: 503 });
      }),
    );
    const seen = settle(askPecule('cle', snapshot, [], 'Combien ?'));
    await vi.advanceTimersByTimeAsync(130_000);
    expect(seen.code).toBe('OVERLOADED');
    expect(seen.at).toBeLessThanOrEqual(90_000);
  });

  it('outil refusé, puis silence : une seule limite pour les deux essais', async () => {
    vi.useFakeTimers();
    let calls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        if (calls++ > 0) return silent(url, init);
        await new Promise(r => setTimeout(r, 30_000));
        return new Response('outil inconnu', { status: 400 });
      }),
    );
    const seen = settle(askPecule('cle', snapshot, [], 'Combien ?'));
    await vi.advanceTimersByTimeAsync(90_000);
    expect(calls).toBeGreaterThan(1);
    expect(seen.code).toBe('OVERLOADED');
    expect(seen.at).toBeLessThanOrEqual(90_000);
  });

  it('arrêt pendant la requête, puis pendant l’attente entre deux essais : tout de suite, sans nouvel appel', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(silent);
    vi.stubGlobal('fetch', fetchMock);
    const first = new AbortController();
    const during = settle(askPecule('cle', snapshot, [], 'Combien ?', { signal: first.signal }));
    await vi.advanceTimersByTimeAsync(1_000);
    first.abort();
    await vi.advanceTimersByTimeAsync(0);
    expect(during).toEqual({ code: 'STOPPED', at: 1_000 });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const busy = vi.fn(async () => new Response('', { status: 503 }));
    vi.stubGlobal('fetch', busy);
    const second = new AbortController();
    const between = settle(askPecule('cle', snapshot, [], 'Combien ?', { signal: second.signal }));
    await vi.advanceTimersByTimeAsync(1_000);
    second.abort();
    await vi.advanceTimersByTimeAsync(0);
    expect(between).toEqual({ code: 'STOPPED', at: 1_000 });
    expect(busy).toHaveBeenCalledTimes(1);
  });
});
