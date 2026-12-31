// Contrôle des deux certificats du site (scripts/check-origin-certificate.mjs), sans réseau.
import { EventEmitter } from 'node:events';
import net from 'node:net';
import type { ConnectionOptions, TLSSocket } from 'node:tls';
import { describe, expect, it, vi } from 'vitest';
import {
  GITHUB_PAGES_IPS,
  certificateVerdict,
  checkBoth,
  checkCertificate,
  readCertificate,
  type Reader,
} from './check-origin-certificate.mjs';

const NOW = new Date('2026-12-21T12:00:00Z');
const cert = (validTo: string | null, problem: string | null = null) => ({ validTo, problem });

describe('check-origin-certificate', () => {
  it('valide, 10 jours, expiré : les trois dates', () => {
    expect(certificateVerdict('GitHub', cert('Mar 25 08:00:00 2027 GMT'), { now: NOW })).toEqual({
      ok: true,
      message: "Certificat GitHub : valable jusqu'au 25 mars 2027 (93 jours).",
    });
    const soon = certificateVerdict('GitHub', cert('Dec 31 13:49:00 2026 GMT'), { now: NOW });
    expect(soon.ok).toBe(false);
    expect(soon.message).toMatch(/expire dans 10 jours \(31 décembre 2026\)\. Marche à suivre : MAINTENANCE\.md § 8\./);
    expect(certificateVerdict('GitHub', cert('Dec 20 13:49:00 2026 GMT', 'CERT_HAS_EXPIRED'), { now: NOW })).toEqual({
      ok: false,
      message: 'Certificat GitHub : expiré depuis le 20 décembre 2026.',
    });
  });

  it('seuil de 14 jours : 14 passent, 13 non ; le dernier jour se compte aussi', () => {
    const inDays = (n: number, minutes = 1) =>
      cert(new Date(NOW.getTime() + n * 86400000 + minutes * 60000).toUTCString());
    expect(certificateVerdict('x', inDays(14), { now: NOW }).ok).toBe(true);
    expect(certificateVerdict('x', inDays(13), { now: NOW }).ok).toBe(false);
    expect(certificateVerdict('x', inDays(0), { now: NOW }).message).toMatch(/expire dans 0 jour /);
    expect(certificateVerdict('x', inDays(20), { now: NOW, minDays: 30 }).ok).toBe(false);
  });

  it("certificat au mauvais nom, ou date illisible : échec, même s'il est loin d'expirer", () => {
    expect(
      certificateVerdict('x', cert('Mar 25 08:00:00 2028 GMT', 'ERR_TLS_CERT_ALTNAME_INVALID'), { now: NOW }).message,
    ).toMatch(/refusé \(ERR_TLS_CERT_ALTNAME_INVALID\)/);
    expect(certificateVerdict('x', cert('jamais'), { now: NOW }).ok).toBe(false);
  });

  it('GitHub : une adresse muette passe à la suivante ; aucune ne répond : illisible, pas « vert »', async () => {
    const read = vi
      .fn<Reader>()
      .mockRejectedValueOnce(new Error('délai dépassé'))
      .mockResolvedValue(cert('Mar 25 08:00:00 2027 GMT'));
    expect((await checkCertificate('GitHub', 'exemple.test', GITHUB_PAGES_IPS, { read, now: NOW })).ok).toBe(true);
    expect(read.mock.calls.map(c => c[0].address)).toEqual(GITHUB_PAGES_IPS.slice(0, 2));
    const down = vi.fn<Reader>().mockRejectedValue(Object.assign(new Error('refus'), { code: 'ECONNREFUSED' }));
    expect(await checkCertificate('GitHub', 'exemple.test', GITHUB_PAGES_IPS, { read: down, now: NOW })).toEqual({
      ok: false,
      message: 'Certificat GitHub : illisible, connexion impossible (ECONNREFUSED).',
    });
    expect(down).toHaveBeenCalledTimes(4);
  });

  it("les deux certificats sont lus à part : celui de GitHub expire, celui de Cloudflare n'y change rien", async () => {
    const read: Reader = async ({ host, address }) =>
      cert(address === host ? 'Mar 01 08:00:00 2027 GMT' : 'Dec 31 13:49:00 2026 GMT');
    const [edge, origin] = await checkBoth('exemple.test', { read, now: NOW });
    expect(edge).toMatchObject({ ok: true, message: expect.stringContaining('de Cloudflare') });
    expect(origin).toMatchObject({ ok: false, message: expect.stringContaining('de GitHub Pages') });
  });

  it('à 18 jours, celui de GitHub (renouvelé à la main) échoue déjà ; celui de Cloudflare, pas encore', async () => {
    const read: Reader = async () => cert(new Date(NOW.getTime() + 18 * 86400000 + 60000).toUTCString());
    expect((await checkBoth('exemple.test', { read, now: NOW })).map(v => v.ok)).toEqual([true, false]);
  });

  it("le contrôle du certificat reste actif ; un refus est une réponse, une panne n'en est pas une", async () => {
    const seen: ConnectionOptions[] = [];
    const failing = (authorizationError: string | null, code: string) => (options: ConnectionOptions) => {
      seen.push(options);
      const socket = Object.assign(new EventEmitter(), { authorizationError });
      queueMicrotask(() => socket.emit('error', Object.assign(new Error(code), { code })));
      return socket as unknown as TLSSocket;
    };
    const refused = await readCertificate({
      host: 'exemple.test',
      connect: failing('CERT_HAS_EXPIRED', 'CERT_HAS_EXPIRED'),
    });
    expect(refused).toEqual({ validTo: null, problem: 'CERT_HAS_EXPIRED' });
    expect(certificateVerdict('GitHub', refused, { now: NOW })).toEqual({
      ok: false,
      message: 'Certificat GitHub : expiré. Marche à suivre : MAINTENANCE.md § 8.',
    });
    expect(certificateVerdict('GitHub', cert(null, 'ERR_TLS_CERT_ALTNAME_INVALID'), { now: NOW }).message).toMatch(
      /refusé \(ERR_TLS_CERT_ALTNAME_INVALID\)/,
    );
    await expect(readCertificate({ host: 'exemple.test', connect: failing(null, 'ECONNRESET') })).rejects.toThrow(
      'ECONNRESET',
    );
    expect(seen.every(o => o.servername === 'exemple.test' && !('rejectUnauthorized' in o))).toBe(true);
  });

  it("connexion réelle impossible (port fermé, serveur qui coupe) : la lecture échoue, elle n'attend pas sans fin", async () => {
    const server = net.createServer(s => s.destroy());
    await new Promise<void>(r => {
      server.listen(0, '127.0.0.1', r);
    });
    const { port } = server.address() as net.AddressInfo;
    await expect(
      readCertificate({ host: 'exemple.test', address: '127.0.0.1', port, timeoutMs: 5000 }),
    ).rejects.toThrow();
    await new Promise(r => {
      server.close(r);
    });
    await expect(
      readCertificate({ host: 'exemple.test', address: '127.0.0.1', port, timeoutMs: 5000 }),
    ).rejects.toThrow();
  });
});
