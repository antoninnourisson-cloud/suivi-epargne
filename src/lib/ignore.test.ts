import { afterEach, describe, expect, it, vi } from 'vitest';
import { ignore, watchIgnored } from './ignore';

afterEach(() => watchIgnored(null));

describe('ignore', () => {
  it('rend le repli demandé, ou rien', async () => {
    const down = () => Promise.reject(new Error('réseau coupé'));
    expect(await down().catch(ignore('hors ligne', null))).toBeNull();
    expect(await down().catch(ignore('hors ligne'))).toBeUndefined();
    expect(await Promise.resolve(3).catch(ignore('hors ligne', 0))).toBe(3);
  });

  it('en développement, montre la raison et l\'erreur', () => {
    const seen = vi.fn();
    const error = new Error('quota');
    watchIgnored(seen);
    ignore('stockage plein')(error);
    expect(seen).toHaveBeenCalledExactlyOnceWith('stockage plein', error);
  });
});
