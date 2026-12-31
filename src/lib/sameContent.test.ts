import { describe, expect, it } from 'vitest';
import { revertFields, sameContent, stableStringify, writeOnce } from './sameContent';

describe('comparaison par contenu', () => {
  it('stableStringify : clés triées, `undefined` omis', () => {
    expect(stableStringify({ b: 1, a: undefined })).toBe('{"b":1}');
    expect(stableStringify({ b: [2, { d: 1, c: null }], a: 'x' })).toBe('{"a":"x","b":[2,{"c":null,"d":1}]}');
  });

  it('mêmes valeurs dans de nouveaux objets : même contenu ; `undefined`, `null` et vide restent différents', () => {
    const history = [{ date: '2026-08-01', rate: 2.4 }];
    expect(sameContent(history, JSON.parse(JSON.stringify(history)))).toBe(true);
    expect(sameContent({ a: 1, b: undefined }, { a: 1 })).toBe(true);
    expect(sameContent([], undefined)).toBe(false);
    expect(sameContent(null, undefined)).toBe(false);
    expect(sameContent([1, 2], [2, 1])).toBe(false);
    expect(sameContent(Number.NaN, Number.NaN)).toBe(true);
  });

  it('revertFields : ne rend que ce que la modification a changé et que personne n’a retouché', () => {
    interface Item {
      name: string;
      amount: number;
      note?: string;
      tags?: string[];
    }
    const before: Item = { name: 'A', amount: 30 };
    const after: Item = { name: 'A', amount: 50, note: 'corrigé', tags: ['x'] };
    const keys = ['name', 'amount', 'note', 'tags'] as const;
    // Relu depuis le fichier : nouveaux objets, mêmes valeurs.
    expect(revertFields(JSON.parse(JSON.stringify(after)) as Item, before, after, keys)).toEqual(before);
    expect('note' in revertFields(after, before, after, keys)).toBe(false);
    // Le montant a été recorrigé depuis : il reste ; la note, elle, revient.
    expect(revertFields({ ...after, amount: 60 }, before, after, keys)).toEqual({ name: 'A', amount: 60 });
  });
});

describe('writeOnce : chaque élément écrit une seule fois', () => {
  const plain = (list: object[]) => stableStringify({ list });
  it('même texte que sans mémoire, au premier passage comme aux suivants', () => {
    const list = [{ b: 1, a: { d: undefined, c: [1, 'é'] } }, { z: null }];
    expect(stableStringify({ list: writeOnce(list) })).toBe(plain(list));
    expect(stableStringify({ list: writeOnce(list) })).toBe(plain(list));
    expect(stableStringify({ list: writeOnce([]) })).toBe(plain([]));
  });
  it('un élément remplacé est réécrit ; les autres ne sont pas relus', () => {
    const reads = { n: 0 };
    const kept = {
      get amount() {
        reads.n += 1;
        return 5;
      },
    };
    writeOnce([kept, { amount: 1 }]);
    const after = reads.n;
    expect(stableStringify({ list: writeOnce([kept, { amount: 2 }]) })).toBe('{"list":[{"amount":5},{"amount":2}]}');
    expect(reads.n).toBe(after);
  });
});
