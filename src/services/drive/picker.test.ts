// @vitest-environment jsdom
// Sélecteur de fichiers Google (dons, fiches de paie) avec un faux SDK : ce qui est demandé à Google, et
// chaque issue (fichier choisi, annulation, panne) qui rend la main à l'écran.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PickerCallbackData } from './session';

vi.mock('../backendService', () => ({
  isBackendEnabled: () => true,
  hasBackendSession: () => true,
  fetchAccessToken: async () => ({ access_token: 'jeton', expires_in: 3600 }),
  consumeLoginCode: async () => null,
  saveBackendSession: () => {},
  startBackendLogin: () => {},
  backendLogout: async () => {},
}));

const asked: Record<string, unknown> = {};
let answer: (data: PickerCallbackData) => void = () => {};
let show = () => {};

/** Constructeur en chaîne du SDK : chaque réglage est noté sous son nom. */
const chain = (names: string[], extra: Record<string, unknown> = {}) =>
  function (this: Record<string, unknown>, first?: unknown) {
    if (first !== undefined) asked.view = first;
    for (const name of names) {
      this[name] = (value: unknown) => {
        asked[name] = value;
        return this;
      };
    }
    Object.assign(this, extra);
  };

const installSdk = () => {
  Object.assign(window, {
    gapi: { load: (_: string, on: { callback: () => void }) => on.callback() },
    google: {
      picker: {
        ViewId: { DOCS: 'docs' },
        Action: { PICKED: 'picked', CANCEL: 'cancel' },
        DocsView: chain(['setMimeTypes', 'setIncludeFolders', 'setSelectFolderEnabled']),
        PickerBuilder: chain(['addView', 'setOAuthToken', 'setAppId', 'setDeveloperKey'], {
          setCallback(this: unknown, cb: typeof answer) {
            answer = cb;
            return this;
          },
          build: () => ({ setVisible: () => show() }),
        }),
      },
    },
  });
};

/** Ouvre le sélecteur sur un module neuf (script jamais chargé) et attend qu'il soit à l'écran. */
const open = async () => {
  vi.resetModules();
  const { openDrivePicker } = await import('./picker');
  const shown = vi.fn();
  const before = show;
  show = () => {
    shown();
    before();
  };
  const result = openDrivePicker('cle-du-selecteur');
  result.catch(() => {}); // lu plus bas par chaque test
  await vi.waitFor(() => expect(document.querySelector('script')).not.toBeNull());
  installSdk();
  document.querySelector('script')?.dispatchEvent(new Event('load'));
  await vi.waitFor(() => expect(shown).toHaveBeenCalled());
  return { result };
};

beforeEach(() => {
  for (const key of Object.keys(asked)) delete asked[key];
  show = () => {};
  localStorage.clear();
  document.head.innerHTML = '';
});
afterEach(() => {
  delete (window as unknown as Record<string, unknown>).google;
  delete (window as unknown as Record<string, unknown>).gapi;
  vi.unstubAllGlobals();
});

describe('openDrivePicker', () => {
  it('demande des PDF et des images, avec le projet Google : sans lui, le fichier choisi reste interdit', async () => {
    const { result } = await open();
    expect(asked).toMatchObject({
      view: 'docs',
      setMimeTypes: 'application/pdf,image/png,image/jpeg,image/webp',
      setSelectFolderEnabled: false,
      setOAuthToken: 'jeton',
      setDeveloperKey: 'cle-du-selecteur',
    });
    expect(asked.setAppId).toMatch(/^\d+$/);
    answer({ action: 'loaded' }); // ouverture : rien n'est encore choisi
    answer({ action: 'picked', docs: [{ id: 'f1', name: 'recu.pdf', mimeType: 'application/pdf' }] });
    expect(await result).toEqual({ id: 'f1', name: 'recu.pdf', mimeType: 'application/pdf' });
  });

  it('annulation, ou choix sans fichier : aucun fichier, et l’écran reprend la main', async () => {
    const cancelled = await open();
    answer({ action: 'cancel' });
    expect(await cancelled.result).toBeNull();
    document.head.innerHTML = '';
    const empty = await open();
    answer({ action: 'picked', docs: [] });
    expect(await empty.result).toBeNull();
  });

  it('panne chez Google, à l’affichage ou ensuite : une erreur, jamais une attente sans fin', async () => {
    const broken = await open();
    answer({ action: 'error' });
    await expect(broken.result).rejects.toThrow('PICKER_ERROR');
    document.head.innerHTML = '';
    show = () => {
      throw new Error('affichage impossible');
    };
    const hidden = await open();
    await expect(hidden.result).rejects.toThrow('affichage impossible');
  });

  it('sans clé, rien n’est chargé', async () => {
    const { openDrivePicker } = await import('./picker');
    await expect(openDrivePicker('')).rejects.toThrow('PICKER_API_KEY_MISSING');
    expect(document.querySelector('script')).toBeNull();
  });
});

describe('downloadFileAsBase64', () => {
  it('rend un gros fichier octet pour octet', async () => {
    const bytes = Uint8Array.from({ length: 70_000 }, (_, i) => i % 251);
    const fetchMock = vi.fn(async (url: string) =>
      url.includes('alt=media') ? new Response(bytes) : new Response(JSON.stringify({ size: '70000' })),
    );
    vi.stubGlobal('fetch', fetchMock);
    const { downloadFileAsBase64 } = await import('./picker');
    const decoded = Uint8Array.from(atob(await downloadFileAsBase64('f1')), c => c.charCodeAt(0));
    expect(decoded).toEqual(bytes);
    expect(String(fetchMock.mock.calls.at(-1)?.[0])).toContain('/files/f1?alt=media');
  });

  it('fichier de plus de 15 Mo : refusé sur sa taille, sans télécharger son contenu', async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response(JSON.stringify({ size: String(16 * 1024 * 1024) })));
    vi.stubGlobal('fetch', fetchMock);
    const { downloadFileAsBase64 } = await import('./picker');
    await expect(downloadFileAsBase64('f1')).rejects.toThrow('FILE_TOO_LARGE');
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'https://www.googleapis.com/drive/v3/files/f1?fields=size',
    ]);
  });
});
