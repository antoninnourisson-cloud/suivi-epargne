// Corps d'une requête lu avec une limite : commun au serveur (worker/) et aux en-têtes du site (edge/).
import { ignore } from './ignore';

export class BodyTooLargeError extends Error {
  constructor() {
    super('BODY_TOO_LARGE');
  }
}

/**
 * Corps lu en flux, octet par octet compté : abandonné dès que `max` est dépassé, sans
 * jamais charger en mémoire un corps énorme (envoi « chunked », sans Content-Length).
 */
export const readBodyText = async (req: Pick<Request, 'headers' | 'body'>, max: number): Promise<string> => {
  const declared = Number(req.headers.get('Content-Length') || '0');
  if (declared > max) throw new BodyTooLargeError();
  if (!req.body) return '';
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(ignore('flux déjà coupé'));
      throw new BodyTooLargeError();
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    bytes.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder().decode(bytes);
};
