import { b64urlEncode } from '../../src/lib/base64';

// KV en mémoire pour les tests : get/put/delete/list, expiration selon Date.now() (donc
// pilotable par vi.setSystemTime), et compteur d'écritures pour surveiller le quota gratuit.
export class MemoryKV {
  data = new Map<string, { value: string; expiresAt?: number }>();
  writes = 0;

  private live(key: string) {
    const e = this.data.get(key);
    if (!e) return undefined;
    if (e.expiresAt !== undefined && Date.now() >= e.expiresAt) {
      this.data.delete(key);
      return undefined;
    }
    return e;
  }

  /** Comme KVNamespace : l'appelant dit la forme attendue. */
  async get<T = unknown>(key: string, type?: string | { type?: string }): Promise<T | null> {
    const e = this.live(key);
    if (!e) return null;
    const t = typeof type === 'string' ? type : type?.type;
    const value: T = t === 'json' ? JSON.parse(e.value) : e.value;
    return value;
  }

  /** Valeur JSON qui doit être là, dans la forme dite par le test. */
  async json<T>(key: string): Promise<T> {
    const value = await this.get<T>(key, 'json');
    if (value === null) throw new Error(`KV : « ${key} » absent`);
    return value;
  }

  async put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void> {
    if (opts?.expirationTtl !== undefined && opts.expirationTtl < 60)
      throw new Error(`KV: expirationTtl ${opts.expirationTtl} < 60`);
    this.writes++;
    this.data.set(key, { value, expiresAt: opts?.expirationTtl ? Date.now() + opts.expirationTtl * 1000 : undefined });
  }

  async delete(key: string): Promise<void> {
    this.writes++;
    this.data.delete(key);
  }

  async list(
    opts: { prefix?: string; cursor?: string } = {},
  ): Promise<{ keys: { name: string }[]; list_complete: true; cursor: string }> {
    const keys = [...this.data.keys()]
      .filter(k => this.live(k) && k.startsWith(opts.prefix || ''))
      .sort()
      .map(name => ({ name }));
    return { keys, list_complete: true, cursor: '' };
  }

  keysWithPrefix(prefix: string): string[] {
    return [...this.data.keys()].filter(k => this.live(k) && k.startsWith(prefix)).sort();
  }

  asKV(): KVNamespace {
    return this as unknown as KVNamespace;
  }
}

/** Exporte une clé Web Crypto au format JWK (sans conversion forcée : Workers typent un retour union). */
export const exportJwk = async (key: CryptoKey): Promise<JsonWebKey> => {
  const out = await crypto.subtle.exportKey('jwk', key);
  if (out instanceof ArrayBuffer) throw new Error('Clé JWK attendue');
  return out;
};

/** Clés d'abonnement push valides (point P-256 réel, secret de 16 octets). */
export const makeKeys = async () => {
  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  if (!('publicKey' in kp)) throw new Error('Paire ECDH attendue');
  const raw = await crypto.subtle.exportKey('raw', kp.publicKey);
  if (!(raw instanceof ArrayBuffer)) throw new Error('Clé brute attendue');
  return { p256dh: b64urlEncode(new Uint8Array(raw)), auth: b64urlEncode(crypto.getRandomValues(new Uint8Array(16))) };
};
