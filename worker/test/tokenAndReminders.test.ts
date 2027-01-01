// Chemins nominaux du serveur : jeton d'accès renvoyé
// par /token (l'appel que l'app fait toutes les heures), rotation du refresh token par Google,
// et tournée quotidienne des rappels réussie (mode discret, dédoublonnage, appareil injoignable).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { PushMessage } from '../src/webpush';

// Les notifications envoyées sont capturées en clair (le vrai chiffrement est testé dans
// webpush.test.ts) ; le code HTTP du service push est piloté par le test.
const push = vi.hoisted(() => ({
  sent: [] as { endpoint: string; message: PushMessage; usefulDays: number }[],
  status: 201,
}));
vi.mock('../src/webpush', async importOriginal => ({
  ...(await importOriginal<typeof import('../src/webpush')>()),
  sendPush: async (sub: { endpoint: string }, message: PushMessage, _vapid: unknown, usefulDays: number) => {
    push.sent.push({ endpoint: sub.endpoint, message, usefulDays });
    return push.status;
  },
}));

import worker, { Env } from '../src/index';
import { createSession, loadSession } from '../src/sessions';
import { b64urlEncode } from '../../src/lib/base64';
import { decryptString, encryptString } from '../src/crypto';
import { MemoryKV, exportJwk, makeKeys } from './kvFake';
import type { UserRecord } from '../src/userRecords';
import { SECOND_ROUND_CRON } from '../src/handlers/cron';
import { AccountType } from '../../src/types';

const APP = 'https://owner.github.io/suivi-epargne/';
const ORIGIN = 'https://owner.github.io';
const W = 'https://api.example.workers.dev';
const API = 'https://api.example.test';
const DAY = 86_400_000;

let kv: MemoryKV;
let env: Env;

const post = (path: string, token: string) =>
  worker.fetch(
    new Request(`${W}${path}`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Authorization: `Bearer ${token}` },
    }),
    env,
  );

const seedUser = async (refreshToken: string) =>
  kv.put(
    'user:u1',
    JSON.stringify({
      email: 'me@example.com',
      refreshTokenEnc: await encryptString(refreshToken, env.ENCRYPTION_KEY),
      updatedAt: 0,
      touchedAt: 0,
    }),
  );
const storedRefreshToken = async () =>
  decryptString((await kv.json<UserRecord>('user:u1')).refreshTokenEnc, env.ENCRYPTION_KEY);

// Google : jeton (avec rotation éventuelle du refresh token) et un fichier de données sur Drive.
interface GoogleFake {
  refreshSeen: string[];
  rotateTo: string | null;
  tokenStatus: number;
  tokenError: string;
  files: { id: string; modifiedTime: string; content: unknown }[];
  listQueries: string[];
}
let google: GoogleFake;
const fakeGoogle = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (url.startsWith('https://oauth2.googleapis.com/token')) {
    google.refreshSeen.push(new URLSearchParams(String(init?.body)).get('refresh_token') ?? '');
    if (google.tokenStatus !== 200)
      return new Response(JSON.stringify({ error: google.tokenError }), { status: google.tokenStatus });
    return new Response(
      JSON.stringify({
        access_token: 'ya29.fresh',
        expires_in: 3599,
        ...(google.rotateTo ? { refresh_token: google.rotateTo } : {}),
      }),
      { status: 200 },
    );
  }
  if (url.startsWith('https://www.googleapis.com/drive/v3/files?')) {
    google.listQueries.push(decodeURIComponent(url));
    // Comme Drive : l'ordre demandé est respecté.
    const byModified = url.includes(encodeURIComponent('modifiedTime desc')) || url.includes('modifiedTime%20desc');
    const files = byModified
      ? [...google.files].sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime))
      : google.files;
    return new Response(JSON.stringify({ files: files.map(f => ({ id: f.id, modifiedTime: f.modifiedTime })) }), {
      status: 200,
    });
  }
  const m = url.match(/^https:\/\/www\.googleapis\.com\/drive\/v3\/files\/([^?]+)\?alt=media$/);
  if (m) {
    const f = google.files.find(x => x.id === m[1]);
    return f ? new Response(JSON.stringify(f.content), { status: 200 }) : new Response('', { status: 404 });
  }
  throw new Error(`requête inattendue ${url}`);
});

beforeEach(async () => {
  kv = new MemoryKV();
  const vapid = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
  ])) as CryptoKeyPair;
  env = {
    STORE: kv.asKV(),
    GOOGLE_CLIENT_ID: 'client-123.apps.googleusercontent.com',
    GOOGLE_CLIENT_SECRET: 'secret',
    ENCRYPTION_KEY: b64urlEncode(crypto.getRandomValues(new Uint8Array(32))),
    VAPID_PUBLIC_KEY: b64urlEncode(
      new Uint8Array((await crypto.subtle.exportKey('raw', vapid.publicKey)) as ArrayBuffer),
    ),
    VAPID_PRIVATE_KEY: (await exportJwk(vapid.privateKey)).d ?? '',
    VAPID_SUBJECT: APP,
    APP_URL: APP,
    API_URL: API,
    ALLOWED_EMAILS: 'me@example.com',
  };
  google = {
    refreshSeen: [],
    rotateTo: null,
    tokenStatus: 200,
    tokenError: 'internal_failure',
    files: [],
    listQueries: [],
  };
  push.sent = [];
  push.status = 201;
  vi.stubGlobal('fetch', fakeGoogle);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  fakeGoogle.mockClear();
});

describe('POST /token', () => {
  it('renvoie un jeton d’accès frais et prolonge la session (au plus une écriture par jour)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-01T08:00:00Z'));
    const { token, hash } = await createSession(kv.asKV(), 'u1', 'me@example.com');
    await seedUser('1//rt-initial');
    const before = (await loadSession(kv.asKV(), hash))!.refreshedAt;

    vi.setSystemTime(new Date('2026-10-03T08:00:00Z'));
    const res = await post('/token', token);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ access_token: 'ya29.fresh', expires_in: 3599 });
    expect(google.refreshSeen).toEqual(['1//rt-initial']);
    const after = (await loadSession(kv.asKV(), hash))!.refreshedAt;
    expect(after).toBeGreaterThan(before);
    expect(after).toBe(Date.parse('2026-10-03T08:00:00Z'));
    // Le refresh token n'a pas tourné : il reste le même.
    expect(await storedRefreshToken()).toBe('1//rt-initial');

    // Un second appel le même jour n'écrit plus rien en KV.
    const writes = kv.writes;
    expect((await post('/token', token)).status).toBe(200);
    expect(kv.writes).toBe(writes);
  });

  it('rotation du refresh token par Google : le nouveau est gardé (chiffré) et sert ensuite', async () => {
    const { token } = await createSession(kv.asKV(), 'u1', 'me@example.com');
    await seedUser('1//rt-old');
    google.rotateTo = '1//rt-new';
    expect((await post('/token', token)).status).toBe(200);
    expect(await storedRefreshToken()).toBe('1//rt-new');
    expect(JSON.stringify(await kv.get('user:u1', 'json'))).not.toContain('rt-new');

    google.rotateTo = null;
    expect((await post('/token', token)).status).toBe(200);
    expect(google.refreshSeen).toEqual(['1//rt-old', '1//rt-new']);
  });

  it('Google en panne : 502 UPSTREAM_ERROR, rien n’est effacé', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { token } = await createSession(kv.asKV(), 'u1', 'me@example.com');
    await seedUser('1//rt');
    google.tokenStatus = 500;
    const res = await post('/token', token);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'UPSTREAM_ERROR' });
    expect(kv.keysWithPrefix('user:')).toEqual(['user:u1']);
    expect(kv.keysWithPrefix('session:')).toHaveLength(1);
  });
});

describe('tournée quotidienne des rappels', () => {
  const livret = {
    id: 'la',
    name: 'Livret A',
    type: AccountType.LIVRET_A,
    institution: 'B',
    totalAmount: 1000,
    ownedAmount: 1000,
    parentalCapital: 0,
    interestRate: 3,
    movements: [{ id: 'm', date: '2026-09-20', amount: 10, label: 'x', type: 'IN' as const }],
    balanceCheckedAt: '2026-09-20',
  };
  const dataFile = (config: Record<string, unknown> = {}) => ({
    accounts: [livret],
    expenses: [],
    history: [],
    recurringMovements: [
      { id: 'r1', accountId: 'la', amount: 200, type: 'IN', label: 'Épargne auto', dayOfMonth: 5, active: true },
    ],
    config: {
      grossAnnual: 0,
      leisureBudget: 0,
      projectSavings: 0,
      taxRateManual: 0,
      extraMonthlyIncome: 0,
      rfrByYear: { '2025': 10000 },
      ...config,
    },
  });
  const runCron = async (cron = '0 7 * * *') => {
    let p: Promise<unknown> = Promise.resolve();
    await worker.scheduled({ cron } as ScheduledEvent, env, {
      waitUntil: (x: Promise<unknown>) => {
        p = x;
      },
    } as ExecutionContext);
    await p;
  };
  const subscribeDevice = async () => {
    const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/device-1', keys: await makeKeys() };
    await kv.put('push:u1', JSON.stringify([sub]));
    return sub;
  };

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-28T07:00:00Z'));
    await seedUser('1//rt');
  });

  it('note la dernière tournée réussie, et combien de jours une panne a fait manquer', async () => {
    await subscribeDevice();
    google.files = [{ id: 'f1', modifiedTime: '2026-09-27T10:00:00Z', content: dataFile() }];
    await kv.put(
      'health:cron',
      JSON.stringify({
        lastRunAt: '2026-09-27T07:00:20Z',
        ok: false,
        lastOkAt: '2026-09-23T07:00:10Z',
        usersProcessed: 1,
      }),
    );
    await runCron();
    expect(await kv.get('health:cron', 'json')).toMatchObject({
      ok: true,
      caughtUpDays: 4,
      lastOkAt: '2026-09-28T07:00:00.000Z',
    });
    await runCron(); // même jour : plus rien à rattraper
    expect(await kv.get('health:cron', 'json')).not.toHaveProperty('caughtUpDays');
  });

  it('envoie le rappel dû avec son montant, une seule fois par jour', async () => {
    await subscribeDevice();
    google.files = [{ id: 'f1', modifiedTime: '2026-09-27T10:00:00Z', content: dataFile() }];
    await runCron();
    expect(push.sent).toHaveLength(1);
    expect(push.sent[0].message.body).toMatch(/200/);
    expect(push.sent[0].message.body).toContain('Livret A');
    expect(kv.keysWithPrefix('sent:u1:')).toEqual(['sent:u1:recurring:r1:2026-09']);
    expect(await kv.get('health:cron', 'json')).toMatchObject({ ok: true, usersProcessed: 1 });

    await runCron(); // même jour : déjà envoyé
    expect(push.sent).toHaveLength(1);
  });

  describe('second passage du matin', () => {
    const logged = async () => ((await kv.get('health:cron-log', 'json')) as unknown[] | null)?.length ?? 0;
    beforeEach(async () => {
      await subscribeDevice();
      google.files = [{ id: 'f1', modifiedTime: '2026-09-27T10:00:00Z', content: dataFile() }];
    });

    it('ne fait rien quand le premier a réussi', async () => {
      await runCron();
      const health = await kv.get('health:cron');
      vi.setSystemTime(new Date('2026-09-28T08:00:00Z'));
      await runCron(SECOND_ROUND_CRON);
      expect(await kv.get('health:cron')).toBe(health);
      expect(await logged()).toBe(1);
      expect(push.sent).toHaveLength(1);
    });

    it("refait les rappels le jour même quand le premier a été arrêté avant d'avoir rien noté", async () => {
      await kv.put(
        'health:cron',
        JSON.stringify({ lastRunAt: '2026-09-27T07:00:05Z', ok: true, lastOkAt: '2026-09-27T07:00:05Z' }),
      );
      vi.setSystemTime(new Date('2026-09-28T08:00:00Z'));
      await runCron(SECOND_ROUND_CRON);
      expect(push.sent).toHaveLength(1);
      expect(await kv.get('health:cron', 'json')).toMatchObject({ ok: true, lastRunAt: '2026-09-28T08:00:00.000Z' });
    });

    it('rattrape un premier passage en échec, sans renvoyer ce qui est déjà parti', async () => {
      await runCron();
      await kv.put('health:cron', JSON.stringify({ lastRunAt: '2026-09-28T07:00:00Z', ok: false }));
      vi.setSystemTime(new Date('2026-09-28T08:00:00Z'));
      await runCron(SECOND_ROUND_CRON);
      expect(await kv.get('health:cron', 'json')).toMatchObject({ ok: true });
      expect(push.sent).toHaveLength(1);
    });
  });

  it('mode discret : aucun montant ni nom de compte sur l’écran verrouillé', async () => {
    await subscribeDevice();
    google.files = [
      { id: 'f1', modifiedTime: '2026-09-27T10:00:00Z', content: dataFile({ discreetNotifications: true }) },
    ];
    await runCron();
    expect(push.sent).toHaveLength(1);
    const { title, body } = push.sent[0].message;
    expect(`${title} ${body}`).not.toMatch(/\d+\s?€|200|Livret A/);
    expect(kv.keysWithPrefix('sent:u1:')).toEqual(['sent:u1:recurring:r1:2026-09']);
  });

  it('rappel désactivé dans les préférences : rien n’est envoyé', async () => {
    await subscribeDevice();
    google.files = [
      {
        id: 'f1',
        modifiedTime: '2026-09-27T10:00:00Z',
        content: dataFile({ notificationPrefs: { recurring: false } }),
      },
    ];
    await runCron();
    expect(push.sent).toHaveLength(0);
    expect(kv.keysWithPrefix('sent:')).toEqual([]);
  });

  // Google en échec au moment du jeton : la tournée n'a rien pu lire. Elle le dit, et le rattrapage suivra.
  describe('jeton Google refusé ou muet', () => {
    const health = () => kv.get('health:cron', 'json');
    const titles = () => push.sent.map(x => x.message.tag);
    const silent = () =>
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => {
          throw new DOMException('trop long', 'TimeoutError');
        }),
      );
    beforeEach(async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await kv.put(
        'health:cron',
        JSON.stringify({
          lastRunAt: '2026-09-27T07:00:00.000Z',
          ok: true,
          lastOkAt: '2026-09-27T07:00:00.000Z',
          usersProcessed: 1,
        }),
      );
      google.files = [{ id: 'f1', modifiedTime: '2026-09-27T10:00:00Z', content: dataFile() }];
    });
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it.each([
      ['délai dépassé', silent],
      [
        'réseau coupé',
        () =>
          vi.stubGlobal(
            'fetch',
            vi.fn(async () => {
              throw new TypeError('fetch failed');
            }),
          ),
      ],
      [
        '503 avec un texte JSON',
        () => {
          google.tokenStatus = 503;
        },
      ],
      [
        '500 « internal_failure »',
        () => {
          google.tokenStatus = 500;
        },
      ],
      [
        '429, trop de demandes',
        () => {
          google.tokenStatus = 429;
          google.tokenError = 'rate_limit_exceeded';
        },
      ],
      [
        'réponse 200 sans jeton',
        () =>
          vi.stubGlobal(
            'fetch',
            vi.fn(async () => new Response('{}', { status: 200 })),
          ),
      ],
    ])('%s : tournée en échec, et jamais « Reconnectez-vous »', async (_label, breakGoogle) => {
      await subscribeDevice();
      breakGoogle();
      await runCron();
      expect(await health()).toMatchObject({ ok: false, usersProcessed: 1, lastOkAt: '2026-09-27T07:00:00.000Z' });
      expect((await kv.json<unknown[]>('health:cron-log'))[0]).toMatchObject({
        cron: 'daily',
        ok: false,
        errors: ['token'],
      });
      expect(push.sent).toEqual([]);
      expect(kv.keysWithPrefix('user:')).toEqual(['user:u1']);
      expect(kv.keysWithPrefix('push:')).toEqual(['push:u1']);
    });

    it('compte sans notification : son jeton non vérifié compte aussi comme un échec', async () => {
      const { token } = await createSession(kv.asKV(), 'u1', 'me@example.com');
      expect(token).toBeTruthy();
      google.tokenStatus = 503;
      await runCron();
      expect(await health()).toMatchObject({ ok: false, usersProcessed: 0 });
      expect(kv.keysWithPrefix('user:')).toEqual(['user:u1']);
    });

    it("le serveur refusé par Google (invalid_client) : dit que ce n'est pas à l'utilisateur d'agir", async () => {
      await subscribeDevice();
      google.tokenStatus = 401;
      google.tokenError = 'invalid_client';
      await runCron();
      expect(await health()).toMatchObject({ ok: false });
      expect(titles()).toEqual(['server-config']);
      expect(push.sent[0].message.body).toContain("vous reconnecter n'y changerait rien");
    });

    it('un refus qui vise le compte : « Reconnectez-vous », une fois tous les 3 jours', async () => {
      await subscribeDevice();
      google.tokenStatus = 400;
      google.tokenError = 'invalid_scope';
      await runCron();
      await runCron();
      expect(titles()).toEqual(['reconnect']);
      expect(push.sent[0].usefulDays).toBe(3);
      expect(await health()).toMatchObject({ ok: false });
    });

    it("trois jours de panne puis reprise : la relance de paie, qui n'avait que trois jours pour partir, part quand même", async () => {
      await subscribeDevice();
      const monthly = { ...dataFile(), recurringMovements: [] };
      google.files = [
        {
          id: 'f1',
          modifiedTime: '2026-09-27T10:00:00Z',
          content: {
            ...monthly,
            config: { ...monthly.config, paydayDay: 27, paydayAmount: 300 },
            payslips: [
              {
                id: 'ref',
                fileId: 'f',
                fileName: 'fiche.pdf',
                addedAt: '2026-01-01',
                reviewed: true,
                extracted: { netPaid: 300 },
              },
            ],
            activePayslipId: 'ref',
          },
        },
      ];
      google.tokenStatus = 503;
      // La relance de paie du 25 septembre (le 27 est un dimanche) part du 28 au 30 ; le serveur est en panne jusqu'au 1er octobre.
      for (const day of ['2026-09-28', '2026-09-29', '2026-09-30', '2026-10-01']) {
        vi.setSystemTime(new Date(`${day}T07:00:00Z`));
        await kv.put('health:monitor', JSON.stringify({ seenAt: `${day}T06:17:00.000Z` })); // la surveillance, elle, passe bien
        await runCron();
      }
      expect(push.sent).toEqual([]);
      google.tokenStatus = 200;
      vi.setSystemTime(new Date('2026-10-02T07:00:00Z'));
      await runCron();
      expect(await health()).toMatchObject({ ok: true, caughtUpDays: 4 });
      expect(titles()).toContain('payday-followup');
    });
  });

  describe('surveillance GitHub muette', () => {
    const seen = (at: string) => kv.put('health:monitor', JSON.stringify({ seenAt: at }));
    const alerts = () => push.sent.filter(x => x.message.tag === 'monitor-silent');
    beforeEach(async () => {
      await subscribeDevice();
      google.files = [
        { id: 'f1', modifiedTime: '2026-09-27T10:00:00Z', content: { ...dataFile(), recurringMovements: [] } },
      ];
    });

    it.each([
      [20, 0],
      [36, 0],
      [50, 1],
    ])('dernier passage il y a %i heures : %i alerte', async (hours, count) => {
      await seen(new Date(Date.parse('2026-09-28T07:00:00Z') - hours * 3_600_000).toISOString());
      await runCron();
      expect(alerts()).toHaveLength(count);
      expect(await kv.get('health:cron', 'json')).toMatchObject({ ok: true });
    });

    it('dit depuis quand et quoi faire, une fois par semaine au plus, même si Google est en panne', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      google.tokenStatus = 503;
      await seen('2026-09-26T06:20:00.000Z');
      await runCron();
      vi.setSystemTime(new Date('2026-09-29T07:00:00Z'));
      await runCron();
      expect(alerts()).toHaveLength(1);
      expect(alerts()[0].message.body).toMatch(
        /^Dernier contrôle automatique : le 26 septembre\..*« Enable workflow »/,
      );
      vi.restoreAllMocks();
    });

    it("jamais vue : le compte part d'aujourd'hui, et l'alerte vient si elle ne passe toujours pas", async () => {
      await runCron();
      expect(alerts()).toEqual([]);
      expect(await kv.get('health:monitor', 'json')).toEqual({ seenAt: '2026-09-28T07:00:00.000Z' });
      vi.setSystemTime(new Date('2026-09-30T07:00:00Z'));
      await runCron();
      expect(alerts()).toHaveLength(1);
    });
  });

  it('aucun appareil n’a reçu la notification : pas marquée envoyée, nouvel essai le lendemain', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await subscribeDevice();
    google.files = [{ id: 'f1', modifiedTime: '2026-09-27T10:00:00Z', content: dataFile() }];
    push.status = 500;
    await runCron();
    expect(push.sent).toHaveLength(1);
    expect(kv.keysWithPrefix('sent:')).toEqual([]);
    push.status = 201;
    vi.setSystemTime(new Date(Date.parse('2026-09-28T07:00:00Z') + DAY));
    await runCron();
    expect(push.sent).toHaveLength(2);
    expect(kv.keysWithPrefix('sent:u1:')).toEqual(['sent:u1:recurring:r1:2026-09']);
  });

  it('appareil désabonné (410) : retiré de la liste', async () => {
    await subscribeDevice();
    google.files = [{ id: 'f1', modifiedTime: '2026-09-27T10:00:00Z', content: dataFile() }];
    push.status = 410;
    await runCron();
    expect(kv.keysWithPrefix('push:')).toEqual([]);
    expect(kv.keysWithPrefix('sent:')).toEqual([]);
  });

  it('fichiers en double sur Drive : les rappels viennent du plus récemment modifié, comme dans l’app', async () => {
    await subscribeDevice();
    google.files = [
      { id: 'ancien', modifiedTime: '2026-08-01T10:00:00Z', content: { ...dataFile(), recurringMovements: [] } },
      { id: 'recent', modifiedTime: '2026-09-27T10:00:00Z', content: dataFile() },
    ];
    await runCron();
    expect(google.listQueries[0]).toContain('orderBy=modifiedTime desc');
    expect(push.sent).toHaveLength(1);
    expect(kv.keysWithPrefix('sent:u1:')).toEqual(['sent:u1:recurring:r1:2026-09']);
  });

  describe('rappels de paie au mois d’épargne (mise en service)', () => {
    const payTitles = () => push.sent.map(x => x.message.title).filter(t => t.startsWith('Paie reçue'));
    // Paie habituelle de 300 € (fiche de référence) : de quoi placer les 300 € fixés.
    const withPayday = () => ({
      ...dataFile({ paydayDay: 27, paydayAmount: 300 }),
      recurringMovements: [],
      payslips: [
        {
          id: 'ref',
          fileId: 'f',
          fileName: 'fiche.pdf',
          addedAt: '2026-01-01',
          reviewed: true,
          extracted: { netPaid: 300 },
        },
      ],
      activePayslipId: 'ref',
    });

    it('rappel déjà parti sous l’ancienne clé (mois de versement) : pas de doublon le lendemain', async () => {
      await subscribeDevice();
      google.files = [{ id: 'f1', modifiedTime: '2026-10-27T10:00:00Z', content: withPayday() }];
      vi.setSystemTime(new Date('2026-10-28T07:00:00Z'));
      // La veille, l'ancienne version a envoyé la paie du 27 octobre sous « payday:2026-10 ».
      await kv.put('sent:u1:payday:2026-10', '1', { expirationTtl: 3600 });
      await runCron();
      expect(payTitles()).toEqual([]);
      expect(kv.keysWithPrefix('sent:u1:payday:')).toEqual(['sent:u1:payday:2026-10']);
    });

    it('sans ancienne clé : envoyé une fois sous la clé du mois d’épargne', async () => {
      await subscribeDevice();
      google.files = [{ id: 'f1', modifiedTime: '2026-10-27T10:00:00Z', content: withPayday() }];
      vi.setSystemTime(new Date('2026-10-28T07:00:00Z'));
      await runCron();
      expect(payTitles()).toHaveLength(1);
      expect(push.sent.find(x => x.message.title.startsWith('Paie reçue'))?.message.url).toBe(
        `${APP}?view=pilot&action=pay`,
      );
      expect(await kv.get('sent:u1:payday:2026-11')).toBe('2');
      vi.setSystemTime(new Date('2026-10-29T07:00:00Z'));
      await runCron();
      expect(payTitles()).toHaveLength(1);
    });

    it('« Me le rappeler demain » : renvoyé le lendemain une seule fois, et rien si la paie est déclarée', async () => {
      const snooze = (token: unknown, origin = ORIGIN) =>
        worker.fetch(
          new Request(`${W}/push/snooze`, {
            method: 'POST',
            headers: { Origin: origin, 'Content-Type': 'application/json' },
            body: JSON.stringify({ token }),
          }),
          env,
        );
      await subscribeDevice();
      google.files = [{ id: 'f1', modifiedTime: '2026-10-27T10:00:00Z', content: withPayday() }];
      vi.setSystemTime(new Date('2026-10-27T07:00:00Z'));
      await runCron();
      const first = push.sent.find(x => x.message.title.startsWith('Paie reçue'))!.message;
      expect(first.snooze).toBeTruthy();
      expect(first.snoozeUrl).toBe(`${API}/push/snooze`);
      // Le jeton est chiffré : ni lui, ni ses octets décodés ne disent à qui ni pour quoi il est (des
      // mots assez longs pour ne pas sortir d'un tirage au hasard) ; le serveur, lui, sait le relire.
      const snoozeBytes = Buffer.from(first.snooze!, 'base64url').toString('latin1');
      for (const text of [first.snooze!, snoozeBytes]) expect(text).not.toMatch(/sent:u1|payday/);
      expect(await decryptString(first.snooze!, env.ENCRYPTION_KEY)).toContain('payday');
      expect(kv.keysWithPrefix('snooze')).toEqual([]);
      // Les autres notifications n'ont pas de bouton.
      expect(push.sent.filter(x => x.message.snooze)).toHaveLength(1);

      // Jeton inventé, mal formé ou autre site : rien ne bouge, et la réponse n'apprend rien.
      expect(await (await snooze('A'.repeat(22))).json()).toEqual({ ok: true, snoozed: false });
      expect(await (await snooze('sent:u1:payday:2026-11')).json()).toEqual({ ok: true, snoozed: false });
      // Un autre texte chiffré par le serveur n'ouvre rien non plus.
      for (const other of ['sent:u1:recurring:r1', JSON.stringify({ snooze: 'user:u1', until: Date.now() + DAY })])
        await snooze(await encryptString(other, env.ENCRYPTION_KEY));
      expect(await kv.get('user:u1')).toBeTruthy();
      expect((await snooze(first.snooze, 'https://ailleurs.example')).status).toBe(403);
      expect(await kv.get('sent:u1:payday:2026-11')).toBe('2');

      expect(await (await snooze(first.snooze)).json()).toEqual({ ok: true, snoozed: true });
      expect(await kv.get('sent:u1:payday:2026-11')).toBeNull();
      vi.setSystemTime(new Date('2026-10-28T07:00:00Z'));
      await runCron();
      expect(payTitles()).toHaveLength(2);
      // Deux jours après, l'ancien bouton n'a plus d'effet.
      vi.setSystemTime(new Date('2026-10-29T07:00:01Z'));
      expect(await (await snooze(first.snooze)).json()).toEqual({ ok: true, snoozed: false });
      expect(await kv.get('sent:u1:payday:2026-11')).toBe('2');

      const second = push.sent.filter(x => x.message.title.startsWith('Paie reçue'))[1].message;
      vi.setSystemTime(new Date('2026-10-28T18:00:00Z'));
      expect(await (await snooze(second.snooze)).json()).toEqual({ ok: true, snoozed: true });
      const paid = {
        ...withPayday(),
        pays: [{ id: 'p1', receivedOn: '2026-10-28', savingsMonth: '2026-11', amount: 300, lines: [], done: {} }],
      };
      google.files = [{ id: 'f1', modifiedTime: '2026-10-28T10:00:00Z', content: paid }];
      vi.setSystemTime(new Date('2026-10-29T07:00:00Z'));
      await runCron();
      expect(payTitles()).toHaveLength(2);
    });

    it("le bouton n'existe que si la tournée de demain renverrait le rappel", async () => {
      await subscribeDevice();
      google.files = [{ id: 'f1', modifiedTime: '2026-10-27T10:00:00Z', content: withPayday() }];
      vi.setSystemTime(new Date('2026-10-29T07:00:00Z')); // dernier jour de la fenêtre
      await runCron();
      expect(payTitles()).toHaveLength(1);
      expect(push.sent[0].usefulDays).toBe(1);
      expect(push.sent[0].message).not.toHaveProperty('snooze');
    });

    it('sans adresse publique du serveur, pas de bouton qui ne mènerait nulle part', async () => {
      delete env.API_URL;
      await subscribeDevice();
      google.files = [{ id: 'f1', modifiedTime: '2026-10-27T10:00:00Z', content: withPayday() }];
      vi.setSystemTime(new Date('2026-10-27T07:00:00Z'));
      await runCron();
      expect(push.sent[0].usefulDays).toBe(3);
      expect(push.sent[0].message).not.toHaveProperty('snooze');
    });

    it('clé de chiffrement changée pendant que la notification attendait : le report marche encore', async () => {
      await subscribeDevice();
      google.files = [{ id: 'f1', modifiedTime: '2026-10-27T10:00:00Z', content: withPayday() }];
      vi.setSystemTime(new Date('2026-10-27T07:00:00Z'));
      await runCron();
      env.ENCRYPTION_KEY_PREVIOUS = env.ENCRYPTION_KEY;
      env.ENCRYPTION_KEY = b64urlEncode(crypto.getRandomValues(new Uint8Array(32)));
      const res = await worker.fetch(
        new Request(`${W}/push/snooze`, {
          method: 'POST',
          headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: push.sent[0].message.snooze }),
        }),
        env,
      );
      expect(await res.json()).toEqual({ ok: true, snoozed: true });
      expect(kv.keysWithPrefix('sent:u1:payday')).toEqual([]);
    });

    it('la clé de la paie d’octobre (nouvelle forme) ne bloque pas la paie de novembre', async () => {
      await subscribeDevice();
      google.files = [{ id: 'f1', modifiedTime: '2026-11-27T10:00:00Z', content: withPayday() }];
      // « payday:2026-11 » écrit par la nouvelle version = paie du 27 octobre (épargne de novembre),
      // pas l'ancienne clé de la paie du 27 novembre.
      vi.setSystemTime(new Date('2026-11-27T07:00:00Z'));
      await kv.put('sent:u1:payday:2026-11', '2', { expirationTtl: 3600 });
      await runCron();
      expect(payTitles()).toHaveLength(1);
      expect(await kv.get('sent:u1:payday:2026-12')).toBe('2');
    });
  });

  it('aucun fichier de données : rien n’est envoyé, la tournée reste saine', async () => {
    await subscribeDevice();
    await runCron();
    expect(push.sent).toHaveLength(0);
    expect(await kv.get('health:cron', 'json')).toMatchObject({ ok: true });
  });
  describe('connexion qui se termine', () => {
    const subscribeSession = async (hash: string, endpoint = 'https://fcm.googleapis.com/fcm/send/device-1') => {
      await kv.put('push:u1', JSON.stringify([{ endpoint, keys: await makeKeys(), sessionHash: hash }]));
    };
    const withFile = () => {
      google.files = [{ id: 'f1', modifiedTime: '2026-09-27T10:00:00Z', content: dataFile() }];
    };
    const expiryNotices = () => push.sent.filter(x => x.message.tag === 'session-expiry');

    it('session qui expire dans 7 jours ou moins : prévenu une seule fois, avec la date et le geste à faire', async () => {
      const now = Date.parse('2026-09-28T07:00:00Z');
      const { hash } = await createSession(kv.asKV(), 'u1', 'me@example.com', now - 55 * DAY);
      await subscribeSession(hash);
      withFile();
      await runCron();
      const notices = expiryNotices();
      expect(notices).toHaveLength(1);
      expect(notices[0].message.body).toBe(
        "Votre connexion à Pécule se termine le 3 octobre. Avant cette date, déconnectez-vous puis reconnectez-vous avec Google dans l'app, sinon vos rappels s'arrêteront.",
      );
      expect(kv.keysWithPrefix('sent:u1:session-expiry:')).toHaveLength(1);
      await runCron();
      vi.setSystemTime(new Date(now + DAY));
      await runCron();
      expect(expiryNotices()).toHaveLength(1);
    });

    it('session encore loin de son terme : aucun avertissement', async () => {
      const now = Date.parse('2026-09-28T07:00:00Z');
      const { hash } = await createSession(kv.asKV(), 'u1', 'me@example.com', now - 40 * DAY);
      await subscribeSession(hash);
      withFile();
      await runCron();
      expect(expiryNotices()).toHaveLength(0);
    });

    it('aucun appareil n’a reçu l’avertissement : nouvel essai le lendemain', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const now = Date.parse('2026-09-28T07:00:00Z');
      const { hash } = await createSession(kv.asKV(), 'u1', 'me@example.com', now - 55 * DAY);
      await subscribeSession(hash);
      push.status = 500;
      await runCron();
      expect(kv.keysWithPrefix('sent:u1:session-expiry:')).toEqual([]);
      push.status = 201;
      vi.setSystemTime(new Date(now + DAY));
      await runCron();
      expect(expiryNotices()).toHaveLength(2); // tentative ratée, puis réussie
      expect(kv.keysWithPrefix('sent:u1:session-expiry:')).toHaveLength(1);
    });
  });

  describe('délais maximaux des appels sortants', () => {
    it('chaque appel Google porte un délai maximal', async () => {
      await subscribeDevice();
      google.files = [{ id: 'f1', modifiedTime: '2026-09-27T10:00:00Z', content: dataFile() }];
      await runCron();
      const calls = fakeGoogle.mock.calls;
      expect(calls.length).toBeGreaterThanOrEqual(3);
      for (const [, init] of calls) expect(init?.signal).toBeInstanceOf(AbortSignal);
    });

    it('lecture Drive hors délai : classée « drive », la tournée continue avec les autres comptes et les étapes suivantes', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await kv.put('user:u2', (await kv.get('user:u1')) as string);
      await kv.put(
        'push:u1',
        JSON.stringify([{ endpoint: 'https://fcm.googleapis.com/fcm/send/device-1', keys: await makeKeys() }]),
      );
      await kv.put(
        'push:u2',
        JSON.stringify([{ endpoint: 'https://fcm.googleapis.com/fcm/send/device-2', keys: await makeKeys() }]),
      );
      google.files = [{ id: 'f1', modifiedTime: '2026-09-27T10:00:00Z', content: dataFile() }];
      let first = true;
      fakeGoogle.mockImplementationOnce(
        async () => new Response(JSON.stringify({ access_token: 'ya29.fresh', expires_in: 3599 }), { status: 200 }),
      );
      fakeGoogle.mockImplementationOnce(async () => {
        if (first) {
          first = false;
          throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
        }
        throw new Error('inattendu');
      });
      await runCron();
      expect(await kv.get('health:cron', 'json')).toMatchObject({ ok: false, usersProcessed: 2 });
      const log = await kv.json<unknown[]>('health:cron-log');
      expect(log[0]).toMatchObject({ cron: 'daily', ok: false, errors: ['drive'] });
      expect(push.sent.map(x => x.endpoint)).toContain('https://fcm.googleapis.com/fcm/send/device-2');
    });

    it('/token hors délai : erreur « jeton », pas un invalid_grant (rien n’est purgé)', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await subscribeDevice();
      fakeGoogle.mockImplementationOnce(async () => {
        throw new DOMException('timeout', 'TimeoutError');
      });
      await runCron();
      expect(await kv.get('user:u1')).not.toBeNull();
      // Incident passager : pas de « Reconnectez-vous », la tournée de demain réessaiera.
      expect(push.sent.some(x => x.message.tag === 'reconnect')).toBe(false);
    });

    it('/token en panne chez Google (erreur 503) : passager, pas de « Reconnectez-vous »', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await subscribeDevice();
      fakeGoogle.mockImplementationOnce(async () => new Response('{}', { status: 503 }));
      await runCron();
      expect(await kv.get('user:u1')).not.toBeNull();
      expect(push.sent.some(x => x.message.tag === 'reconnect')).toBe(false);
    });

    it('/token refusé autrement (erreur 400 de Google) : « Reconnectez-vous »', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await subscribeDevice();
      fakeGoogle.mockImplementationOnce(
        async () => new Response(JSON.stringify({ error: 'invalid_scope' }), { status: 400 }),
      );
      await runCron();
      expect(await kv.get('user:u1')).not.toBeNull();
      expect(push.sent[0].message.tag).toBe('reconnect');
    });
  });
});
