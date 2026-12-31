// Requête réseau dont le délai couvre TOUTE la réponse : l'attente des en-têtes et la lecture du corps.
// Un serveur (ou un réseau faible) peut envoyer les en-têtes, puis plus rien : sans délai sur la suite,
// la file des écritures vers Drive resterait prise, et les saisies suivantes ne partiraient plus.
//
// Le délai est un délai de SILENCE : il repart à chaque morceau reçu. Un gros fichier sur un réseau lent
// a donc le temps d'arriver, alors qu'un réseau muet est abandonné.
import { NetworkError, asNetworkError } from '../lib/networkError';
import { ignore } from '../lib/ignore';

/** Même un serveur qui répond au compte-gouttes finit par être abandonné. */
const MAX_TOTAL_MS = 5 * 60_000;
/** Envoi : temps laissé en plus selon la taille, à 25 Ko par seconde (réseau très lent). */
const SEND_BYTES_PER_MS = 25;

const sizeOf = (body: RequestInit['body']): number => {
  if (typeof body === 'string') return body.length;
  if (body instanceof Blob) return body.size;
  if (body instanceof FormData)
    return [...body.values()].reduce<number>((n, v) => n + (typeof v === 'string' ? v.length : v.size), 0);
  return 0;
};

/** Lit tout le corps et rend une réponse équivalente, déjà en mémoire. */
const readWhole = async (res: Response, signal: AbortSignal, onChunk: () => void): Promise<Response> => {
  if (!res.body) return res;
  const reader = res.body.getReader();
  const aborted = new Promise<never>((_, reject) =>
    signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
  );
  aborted.catch(ignore("la réponse est peut-être déjà lue : plus personne n'attend"));
  const chunks: BlobPart[] = [];
  try {
    for (;;) {
      const { done, value } = await Promise.race([reader.read(), aborted]);
      if (done) break;
      chunks.push(value);
      onChunk();
    }
  } catch (err) {
    void reader.cancel().catch(ignore('connexion déjà coupée'));
    throw err;
  }
  return new Response(await new Blob(chunks).arrayBuffer(), {
    status: res.status,
    statusText: res.statusText,
    headers: res.headers,
  });
};

/**
 * `fetch` avec délai. Tout échec du réseau (coupé avant ou PENDANT la réponse, muet trop longtemps) devient
 * une NetworkError, seule erreur classée « hors ligne ». Un contenu bien reçu mais illisible n'en est pas
 * une : c'est l'appelant qui le découvre en le lisant.
 */
export const timedFetch = async (
  url: string,
  init: RequestInit = {},
  silenceMs = 30_000,
  timeoutMessage = 'NETWORK_TIMEOUT',
): Promise<Response> => {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const sending = Math.ceil(sizeOf(init.body) / SEND_BYTES_PER_MS);
  let silence = setTimeout(abort, silenceMs + sending);
  const total = setTimeout(abort, MAX_TOTAL_MS + sending);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    return await readWhole(res, controller.signal, () => {
      clearTimeout(silence);
      silence = setTimeout(abort, silenceMs);
    });
  } catch (err) {
    if (controller.signal.aborted) throw new NetworkError(timeoutMessage, { cause: err });
    throw asNetworkError(err);
  } finally {
    clearTimeout(silence);
    clearTimeout(total);
  }
};
