// @vitest-environment jsdom
// Capture des soldes et facture : fichier refusé avant tout envoi, réponse filtrée, messages en clair.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CaptureError, describeCaptureError, readBalances, readBill } from './captureReader';
import { GeminiError } from './geminiService';

vi.mock('../lib/readFile', () => ({ fileToBase64: async () => 'AAAA' }));
vi.mock('./geminiService', async importOriginal => ({
  ...(await importOriginal<typeof import('./geminiService')>()),
  readDocument: (...args: unknown[]) => readDocument(...args),
}));
const readDocument = vi.fn<(...args: unknown[]) => Promise<Record<string, unknown>>>();
afterEach(() => {
  readDocument.mockReset();
});
const image = new File(['x'], 'c.png', { type: 'image/png' });

describe('captureReader', () => {
  it('soldes : la réponse est filtrée, la consigne interdit l IBAN', async () => {
    readDocument.mockResolvedValue({ bank: 'B', accounts: [{ name: 'Livret A', balance: 12.345 }] });
    expect((await readBalances(image, 'k')).accounts).toMatchObject([{ name: 'Livret A', closingBalance: 12.35 }]);
    expect(readDocument.mock.calls[0][1]).toMatch(/Ne recopie jamais un IBAN/);
    expect(readDocument.mock.calls[0].slice(2, 4)).toEqual(['AAAA', 'image/png']);
  });
  it('facture : champs lisibles', async () => {
    readDocument.mockResolvedValue({ name: 'Internet', amount: 30, frequency: 'MONTHLY' });
    expect(await readBill(image, 'k')).toEqual({ name: 'Internet', amount: 30, frequency: 'monthly' });
  });
  it('mauvais type, fichier vide ou sans clé : rien n est envoyé', async () => {
    await expect(readBill(new File(['x'], 'a.txt', { type: 'text/plain' }), 'k')).rejects.toThrow(/image ou un PDF/);
    await expect(readBill(new File([], 'a.png', { type: 'image/png' }), 'k')).rejects.toThrow(/vide/);
    await expect(readBill(image, '')).rejects.toMatchObject({ key: true });
    expect(readDocument).not.toHaveBeenCalled();
  });
  it('erreurs dites en clair', async () => {
    readDocument.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(readBill(image, 'k')).rejects.toThrow(/connexion à Internet/);
    expect(describeCaptureError(new GeminiError('x', 'OVERLOADED')).message).toMatch(/très sollicité/);
    expect(describeCaptureError(new GeminiError('x', 'AUTH')).key).toBe(true);
    const e = new CaptureError('déjà en clair');
    expect(describeCaptureError(e)).toBe(e);
  });
});
