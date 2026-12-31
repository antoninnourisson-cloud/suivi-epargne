// Octets et texte base64. `base64url` : la variante sans « + », « / » ni « = », pour les adresses et les en-têtes.

/** Par morceaux : un gros PDF dépasse le nombre d'arguments permis à String.fromCharCode. */
const CHUNK = 0x8000;

/** Méthode du navigateur (Chrome 140, 2025), quasi instantanée, quand il l’a. */
const nativeText = (bytes: object): string | undefined =>
  'toBase64' in bytes && typeof bytes.toBase64 === 'function' ? String(bytes.toBase64()) : undefined;

export const toBase64 = (data: ArrayBuffer | Uint8Array): string => {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const known = nativeText(bytes);
  if (known !== undefined) return known;
  let binary = '';
  // Reflect.apply plutôt que « ... » : bien plus rapide, et une copie locale peut peser plusieurs Mo.
  for (let i = 0; i < bytes.length; i += CHUNK)
    binary += Reflect.apply(String.fromCharCode, null, bytes.subarray(i, i + CHUNK));
  return btoa(binary);
};

/** Lève une erreur si le texte n'est pas du base64. */
export const fromBase64 = (text: string): Uint8Array<ArrayBuffer> => {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
};

export const b64urlEncode = (data: ArrayBuffer | Uint8Array): string =>
  toBase64(data).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const b64urlDecode = (text: string): Uint8Array<ArrayBuffer> =>
  fromBase64(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4));
