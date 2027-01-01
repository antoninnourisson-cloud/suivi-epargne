// @vitest-environment node
// Le journal à gros volume : 25 000 mouvements, chaque filtre et la recherche ensemble (AUDIT-UX-10).
import { describe, expect, it } from 'vitest';
import { generateChaos } from '../../test/chaos/generate';
import { normalizeSearch } from '../../lib/movementSearch';
import { must } from '../../lib/must';
import { filterEntries, journalEntries, NO_FILTER, yearsOf } from './journalEntries';

describe('journal de 25 000 mouvements', () => {
  const doc = generateChaos({ seed: 1, movements: 25_000 });
  const entries = journalEntries(doc.accounts, doc.parentalRestitution);

  it('chaque mouvement y est une fois, du plus récent au plus ancien', () => {
    const moves = entries.filter(e => e.movement);
    expect(moves).toHaveLength(doc.accounts.reduce((n, a) => n + a.movements.length, 0));
    expect(new Set(entries.map(e => e.key)).size).toBe(entries.length);
    expect(entries.every((e, i) => i === 0 || e.date <= must(entries[i - 1], 'ligne d’avant').date)).toBe(true);
  });

  it('recherche, compte, sens et année : exactement les mouvements qu’un tri à la main garderait', () => {
    const account = must(
      doc.accounts.reduce((a, b) => (b.movements.length > a.movements.length ? b : a)),
      'un compte',
    );
    const year = must(yearsOf(entries)[1], 'une année');
    const word = normalizeSearch(
      must(
        account.movements.find(m => m.type === 'IN' && m.date.startsWith(year) && /^[a-zé]{4,}/i.test(m.label)),
        'un mouvement',
      ).label,
    ).slice(0, 4);
    const kept = filterEntries(entries, { query: word, type: 'in', accountId: account.id, period: year });
    const byHand = account.movements.filter(
      m => m.type === 'IN' && m.date.startsWith(year) && normalizeSearch(`${m.label} ${account.name}`).includes(word),
    );
    expect(byHand.length).toBeGreaterThan(0);
    expect(kept.map(e => e.movement?.id).sort()).toEqual(byHand.map(m => m.id).sort());
    expect(filterEntries(entries, NO_FILTER)).toBe(entries);
  });
});
