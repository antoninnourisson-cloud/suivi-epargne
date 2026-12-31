// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { b64urlDecode, b64urlEncode, fromBase64, toBase64 } from './base64';

describe('base64', () => {
  it('chaque longueur, chaque octet, et un fichier plus gros que la limite de String.fromCharCode', () => {
    for (const length of [0, 1, 2, 3, 256, 200_000]) {
      const bytes = Uint8Array.from({ length }, (_, i) => (i * 7) % 256);
      expect(toBase64(bytes)).toBe(Buffer.from(bytes).toString('base64'));
      expect(toBase64(bytes.buffer)).toBe(toBase64(bytes));
      expect(fromBase64(toBase64(bytes))).toEqual(bytes);
      expect(b64urlEncode(bytes)).toBe(Buffer.from(bytes).toString('base64url'));
      expect(b64urlDecode(b64urlEncode(bytes))).toEqual(bytes);
    }
  });
  it('la méthode du navigateur est prise quand elle existe', () => {
    const bytes = Object.assign(Uint8Array.from([1, 2, 3]), { toBase64: () => 'du navigateur' });
    expect(toBase64(bytes)).toBe('du navigateur');
  });
  it('texte étranger : une erreur, jamais des octets inventés', () => {
    expect(() => fromBase64('é!')).toThrow();
  });
});
