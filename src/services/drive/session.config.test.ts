// @vitest-environment node
// Client Google de l'app : réglable par l'environnement, sans toucher au code (AUDIT-DOC-01).
import { afterEach, describe, expect, it, vi } from 'vitest';

const clientId = async (value: string) => {
  vi.resetModules();
  vi.stubEnv('VITE_GOOGLE_CLIENT_ID', value);
  return (await import('./session')).CLIENT_ID;
};

afterEach(() => vi.unstubAllEnvs());

describe('client OAuth Google', () => {
  it('celui de .env.development.local quand il est noté', async () => {
    expect(await clientId('123-exemple.apps.googleusercontent.com')).toBe('123-exemple.apps.googleusercontent.com');
  });

  it('celui de Pécule sinon, ligne laissée vide comprise', async () => {
    expect(await clientId('')).toMatch(/^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/);
  });
});
