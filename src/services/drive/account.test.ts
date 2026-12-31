// Compte Google de la session : une empreinte, jamais l'identifiant ni l'adresse (AUDIT-DATA-21).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const drive = vi.hoisted(() => ({
  asked: [] as string[],
  answer: (async () => new Response('{}')) as () => Promise<Response>,
}));
vi.mock('./session', () => ({
  authedFetch: (url: string) => {
    drive.asked.push(url);
    return drive.answer();
  },
}));
import { connectedAccount } from './account';

const says = (body: unknown) => {
  drive.answer = async () => new Response(JSON.stringify(body));
};
beforeEach(() => {
  drive.asked = [];
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('compte connecté', () => {
  it("même compte, même empreinte ; autre compte, autre empreinte ; l'identifiant n'y figure pas", async () => {
    says({ user: { permissionId: '0123456789' } });
    const first = await connectedAccount();
    expect(first).toMatch(/^[0-9a-f]{24}$/);
    expect(first).not.toContain('0123456789');
    expect(await connectedAccount()).toBe(first);
    says({ user: { permissionId: '9876543210' } });
    expect(await connectedAccount()).not.toBe(first);
  });

  it("seul l'identifiant technique est demandé : ni nom, ni adresse", async () => {
    says({ user: { permissionId: '1' } });
    await connectedAccount();
    expect(drive.asked).toEqual(['https://www.googleapis.com/drive/v3/about?fields=user(permissionId)']);
  });

  it.each([{}, { user: null }, { user: {} }, { user: { permissionId: '' } }, { user: { permissionId: 12 } }, []])(
    'réponse inattendue : compte inconnu, sans erreur',
    async body => {
      says(body);
      expect(await connectedAccount()).toBeNull();
    },
  );

  it('panne ou réponse illisible : compte inconnu, le chargement continue', async () => {
    drive.answer = async () => {
      throw new Error('Google API 503');
    };
    expect(await connectedAccount()).toBeNull();
    drive.answer = async () => new Response('<html>');
    expect(await connectedAccount()).toBeNull();
  });
});
