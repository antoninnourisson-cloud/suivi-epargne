// Octets et texte base64. `base64url` : la variante sans « + », « / » ni « = », pour les adresses et les en-têtes.

/** Par morceaux : un gros PDF dépasse le nombre d'arguments permis à String.fromCharCode. */
const CHUNK = 0x8000;

export const toBase64 = (data: ArrayBuffer | Uint8Array): string => {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(binary);
};

/** Lève une erreur si le texte n'est pas du base64. */
export const fromBase64 = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(text), char => char.charCodeAt(0));

export const b64urlEncode = (data: ArrayBuffer | Uint8Array): string =>
  toBase64(data).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const b64urlDecode = (text: string): Uint8Array<ArrayBuffer> =>
  fromBase64(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4));
