// @vitest-environment node
// Clic sur une notification (public/push-sw.js) : une fenêtre de l'app déjà ouverte reçoit
// l'écran ET l'action demandés (notification de paie : `?view=pilot&action=pay` ouvre le
// rituel « J'ai reçu ma paie », voir useDeepLinks) ; sinon une fenêtre s'ouvre sur le lien.
import { afterEach, describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const SCOPE = 'https://app.test/';

const loadSw = (windows: { url: string; postMessage: (m: unknown) => void; focus: () => Promise<unknown> }[]) => {
  const listeners: Record<string, (e: unknown) => void> = {};
  const openWindow = vi.fn(async () => undefined);
  const self = {
    addEventListener: (type: string, fn: (e: unknown) => void) => {
      listeners[type] = fn;
    },
    registration: { scope: SCOPE, showNotification: vi.fn() },
    clients: { matchAll: async () => windows, openWindow },
  };
  new Function('self', readFileSync(resolve(__dirname, '../../public/push-sw.js'), 'utf8'))(self);
  const push = async (payload: unknown) => {
    let done: Promise<unknown> = Promise.resolve();
    listeners.push({
      data: { json: () => payload },
      waitUntil: (p: Promise<unknown>) => {
        done = p;
      },
    });
    await done;
    return self.registration.showNotification.mock.lastCall as unknown as [
      string,
      { body: string; actions: { action: string; title: string }[]; data: unknown },
    ];
  };
  const press = async (action: string, data: unknown) => {
    let done: Promise<unknown> = Promise.resolve();
    listeners.notificationclick({
      action,
      notification: { close: () => {}, data },
      waitUntil: (p: Promise<unknown>) => {
        done = p;
      },
    });
    await done;
  };
  const click = async (url: string) => {
    let done: Promise<unknown> = Promise.resolve();
    listeners.notificationclick({
      notification: { close: () => {}, data: { url } },
      waitUntil: (p: Promise<unknown>) => {
        done = p;
      },
    });
    await done;
  };
  return { click, push, press, openWindow, showNotification: self.registration.showNotification };
};

describe('push-sw : « Me le rappeler demain »', () => {
  afterEach(() => vi.unstubAllGlobals());
  const data = {
    url: `${SCOPE}?view=pilot&action=pay`,
    snooze: 'jeton',
    snoozeUrl: 'https://api.example.test/push/snooze',
  };
  const answers = (status: number, body: unknown) =>
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })),
    );

  it('deux boutons sur le rappel de paie, aucun sur les autres', async () => {
    const { push } = loadSw([]);
    const [, pay] = await push({ title: 'Paie reçue ?', url: data.url, snooze: 'jeton', snoozeUrl: data.snoozeUrl });
    expect(pay.actions.map(a => a.title)).toEqual(['Ouvrir', 'Me le rappeler demain']);
    expect(pay.data).toEqual(data);
    const [, other] = await push({ title: 'Abonnement' });
    expect(other.actions).toEqual([]);
    // Sans adresse où répondre, un bouton ne mènerait nulle part.
    const [, lost] = await push({ title: 'Paie reçue ?', snooze: 'jeton' });
    expect(lost.actions).toEqual([]);
  });

  it('report : le jeton part au serveur, l’app ne s’ouvre pas', async () => {
    const send = vi.fn(async () => new Response('{"ok":true,"snoozed":true}', { status: 200 }));
    vi.stubGlobal('fetch', send);
    const { press, openWindow, showNotification } = loadSw([]);
    await press('later', data);
    expect(send).toHaveBeenCalledWith(
      data.snoozeUrl,
      expect.objectContaining({ method: 'POST', body: '{"token":"jeton"}', signal: expect.any(AbortSignal) }),
    );
    expect(openWindow).not.toHaveBeenCalled();
    expect(showNotification).not.toHaveBeenCalled();
  });

  // Chaque échec est dit, avec sa vraie raison ; le bouton revient quand réessayer peut marcher.
  it.each([
    [
      'pas de réseau',
      () =>
        vi.stubGlobal(
          'fetch',
          vi.fn(async () => {
            throw new TypeError('hors ligne');
          }),
        ),
      'Report non enregistré',
      /vérifiez le réseau/,
      true,
    ],
    [
      'trop de demandes (429)',
      () => answers(429, { error: 'RATE_LIMITED' }),
      'Report non enregistré',
      /a refusé le report/,
      true,
    ],
    ['serveur en panne (500)', () => answers(500, 'erreur'), 'Report non enregistré', /a refusé le report/, true],
    [
      "réponse illisible (page d'un portail Wi-Fi)",
      () => answers(200, '<html>'),
      'Report non enregistré',
      /a refusé le report/,
      true,
    ],
    [
      'jeton périmé',
      () => answers(200, { ok: true, snoozed: false }),
      'Trop tard pour reporter ce rappel',
      /Ouvrez Pécule/,
      false,
    ],
  ])('%s : dit, au lieu de laisser croire à un rappel', async (_label, breakIt, title, body, again) => {
    breakIt();
    const { press, showNotification } = loadSw([]);
    await press('later', data);
    expect(showNotification).toHaveBeenCalledTimes(1);
    const [shown, options] = showNotification.mock.lastCall as unknown as [
      string,
      { body: string; tag: string; actions: { action: string }[]; data: unknown },
    ];
    expect(shown).toBe(title);
    expect(options.body).toMatch(body);
    expect(options.tag).toBe('payday');
    expect(options.actions.map(x => x.action)).toEqual(again ? ['open', 'later'] : []);
    expect(options.data).toEqual(again ? data : { url: data.url });
  });

  it('second essai réussi : plus rien à dire', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockRejectedValueOnce(new TypeError('hors ligne'))
        .mockResolvedValueOnce(new Response('{"ok":true,"snoozed":true}')),
    );
    const { press, showNotification } = loadSw([]);
    await press('later', data);
    await press('later', (showNotification.mock.lastCall as unknown as [string, { data: unknown }])[1].data);
    expect(showNotification).toHaveBeenCalledTimes(1);
  });

  it("notification reçue avant cette version, sans adresse : aucun envoi, et c'est dit", async () => {
    const send = vi.fn();
    vi.stubGlobal('fetch', send);
    const { press, showNotification } = loadSw([]);
    await press('later', { url: data.url, snooze: 'jeton' });
    expect(send).not.toHaveBeenCalled();
    expect(showNotification).toHaveBeenCalledWith(
      'Report impossible',
      expect.objectContaining({ data: { url: data.url } }),
    );
  });

  it("aucune adresse de serveur écrite en dur ; celle du Worker est celle de l'app", () => {
    const read = (path: string) => readFileSync(resolve(__dirname, '../..', path), 'utf8');
    expect(read('public/push-sw.js')).not.toMatch(/https?:\/\//);
    const api = /^API_URL = "(.+)"/m.exec(read('worker/wrangler.toml'))?.[1];
    expect(api).toBeTruthy();
    expect(api).toBe(/^VITE_BACKEND_URL=(.+?)\r?$/m.exec(read('.env.production'))?.[1]);
  });

  it('« Ouvrir », ou un appui sur la notification : l’app s’ouvre sur la paie', async () => {
    const { press, openWindow } = loadSw([]);
    await press('open', data);
    expect(openWindow).toHaveBeenCalledWith(data.url);
  });
});

describe('push-sw : clic sur une notification', () => {
  it('app déjà ouverte : la notification de paie transmet aussi action=pay (le rituel s’ouvre)', async () => {
    const postMessage = vi.fn();
    const { click, openWindow } = loadSw([
      { url: `${SCOPE}?view=dashboard`, postMessage, focus: async () => undefined },
    ]);
    await click(`${SCOPE}?view=pilot&action=pay`);
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'open-view', view: 'pilot', action: 'pay' }),
    );
    expect(openWindow).not.toHaveBeenCalled();
  });

  it('sans action : rien de plus que l’écran', async () => {
    const postMessage = vi.fn();
    const { click } = loadSw([{ url: SCOPE, postMessage, focus: async () => undefined }]);
    await click(`${SCOPE}?view=pilot`);
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ view: 'pilot', action: null }));
  });

  it('aucune fenêtre ouverte : l’app s’ouvre sur le lien complet', async () => {
    const { click, openWindow } = loadSw([]);
    await click(`${SCOPE}?view=pilot&action=pay`);
    expect(openWindow).toHaveBeenCalledWith(`${SCOPE}?view=pilot&action=pay`);
  });
});
