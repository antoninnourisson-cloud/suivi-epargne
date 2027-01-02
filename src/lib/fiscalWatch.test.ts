import { describe, it, expect } from 'vitest';
import { diffFiscalWatch, parseFiscalWatch, isWatchDue, readTaxBrackets } from './fiscalWatch';
import { setDiscreetAmounts } from './format';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { AccountType } from '../types';
import { makeAccount } from '../test/factories';

const la = makeAccount({ id: 'la', type: AccountType.LIVRET_A, ownedAmount: 1000, interestRate: 1.7 });

const plain = (s: string) => s.replace(/[\u202f\u00a0]/g, ' ');

describe('veille fiscale', () => {
  it('lit le JSON même entouré de texte', () => {
    expect(parseFiscalWatch('Voici :\n```json\n{"lepRate":{"value":2.5}}\n```')?.lepRate?.value).toBe(2.5);
    expect(parseFiscalWatch('pas de json')).toBeNull();
  });
  it('ne propose rien quand tout est à jour', () => {
    const r = { livretARate: { value: 1.7 }, socialChargesGeneral: { value: 0.186 }, decoteSingle: { value: 915 } };
    expect(diffFiscalWatch(r, DEFAULT_FISCAL_CONFIG, [la])).toEqual([]);
  });
  it("propose un nouveau taux et l'applique à la date d'effet", () => {
    const r = { livretARate: { value: 1.5, effectiveDate: '2027-02-01', source: 'https://www.service-public.fr/x' } };
    const [p] = diffFiscalWatch(r, DEFAULT_FISCAL_CONFIG, [la]);
    expect(p.key).toBe('rate.livretA');
    expect(p.source).toContain('service-public');
    // Données du rituel « Les taux ont changé » (lib/rateChanges).
    expect(p.rate).toEqual({
      group: 'livretA',
      groupLabel: 'Livret A et LDDS',
      from: 'Livret A 1,7\u00A0%',
      value: 1.5,
      effectiveDate: '2027-02-01',
      source: 'https://www.service-public.fr/x',
    });
    const next = p.apply({ fiscal: DEFAULT_FISCAL_CONFIG, accounts: [la] });
    expect(next.accounts[0].interestRate).toBe(1.5);
    expect(next.accounts[0].rateHistory?.[0]).toEqual({ date: '2027-02-01', rate: 1.7 });
  });
  it('taux du jour relevé alors que le suivant est déjà noté : rien à proposer (AUDIT-TIME-03)', () => {
    const soon = { ...la, interestRate: 1.5, rateHistory: [{ date: '2199-02-01', rate: 1.7 }] };
    const r = (value: number) =>
      diffFiscalWatch({ livretARate: { value, effectiveDate: '2026-08-01' } }, DEFAULT_FISCAL_CONFIG, [soon]);
    expect(r(1.7)).toEqual([]);
    // Un vrai changement garde l'annonce.
    expect(r(1.9)[0].apply({ fiscal: DEFAULT_FISCAL_CONFIG, accounts: [soon] }).accounts[0]).toMatchObject({
      interestRate: 1.5,
      rateHistory: [
        { date: '2026-08-01', rate: 1.7 },
        { date: '2199-02-01', rate: 1.9 },
      ],
    });
  });
  it('un seul livret du groupe en retard : la proposition le nomme, avec son taux', () => {
    const ldds = { ...la, id: 'ldds', name: 'LDDS', type: AccountType.LDDS };
    const r = { livretARate: { value: 1.5, effectiveDate: '2026-08-01' } };
    const from = (accounts: (typeof la)[]) =>
      diffFiscalWatch(r, DEFAULT_FISCAL_CONFIG, accounts).map(p => plain(p.current));
    expect(from([{ ...la, interestRate: 1.5 }, ldds])).toEqual(['LDDS 1,7 %']);
    expect(from([la, ldds])).toEqual(['Livret A et LDDS 1,7 %']);
    expect(from([la, { ...ldds, interestRate: 2 }])).toEqual(['Livret A 1,7 % et LDDS 2 %']);
    expect(
      from([
        { ...la, interestRate: 1.5 },
        { ...ldds, interestRate: 1.5 },
      ]),
    ).toEqual([]);
  });
  it('écarte les valeurs aberrantes et les sources non https', () => {
    const r = {
      socialChargesGeneral: { value: 18.6 },
      lepCeiling: { value: 10, source: 'javascript:alert(1)' },
      allowanceCap: { value: 15000, source: 'http://x' },
    };
    const ps = diffFiscalWatch(r, DEFAULT_FISCAL_CONFIG, [la]);
    expect(ps.map(p => p.key)).toEqual(['standardAllowanceCap']);
    expect(ps[0].source).toBeUndefined();
  });
  it('vérifie un barème cohérent avant de le proposer', () => {
    const good = {
      taxBrackets: {
        year: 2027,
        source: 'https://www.service-public.gouv.fr/x',
        value: [
          { limit: 11700, rate: 0 },
          { limit: 29800, rate: 11 },
          { limit: 85000, rate: 30 },
          { limit: 183000, rate: 41 },
          { limit: null, rate: 45 },
        ],
      },
    };
    const [p] = diffFiscalWatch(good, DEFAULT_FISCAL_CONFIG, [la]);
    const next = p.apply({ fiscal: DEFAULT_FISCAL_CONFIG, accounts: [] });
    expect(next.fiscal.taxBrackets[1]).toEqual({ limit: 29800, rate: 0.11 });
    expect(next.fiscal.taxScaleYear).toBe(2027);
  });
  describe('barème de l’impôt', () => {
    const CUR = DEFAULT_FISCAL_CONFIG;
    const year = CUR.taxScaleYear ?? 0;
    const propose = (value: { limit: number | null; rate: number }[], over: Record<string, unknown> = {}) =>
      diffFiscalWatch({ taxBrackets: { year, source: 'https://www.impots.gouv.fr/x', value, ...over } }, CUR, []);
    const with31 = CUR.taxBrackets.map((b, i) => (i === 2 ? { ...b, rate: 0.31 } : b));
    it('un taux seul modifié se voit : seule la tranche changée est écrite, avec son taux', () => {
      const [p] = propose(with31);
      expect(plain(p.current)).toBe("jusqu'à 86 438 € : 30 %");
      expect(plain(p.proposed)).toBe("jusqu'à 86 438 € : 31 %");
    });
    it('la dernière tranche se lit « au-delà »', () => {
      const [p] = propose(CUR.taxBrackets.map((b, i) => (i === 4 ? { ...b, rate: 0.46 } : b)));
      expect([plain(p.current), plain(p.proposed)]).toEqual(['au-delà : 45 %', 'au-delà : 46 %']);
    });
    it('année antérieure ou absente, dernière tranche limitée, première imposée, taux désordonnés, source non officielle : rien n’est proposé', () => {
      expect(propose(with31, { year: year - 1 })).toEqual([]);
      expect(propose(with31, { year: undefined })).toEqual([]);
      expect(propose(with31.slice(0, 4))).toEqual([]);
      expect(propose(with31.map((b, i) => (i === 0 ? { ...b, rate: 0.05 } : b)))).toEqual([]);
      expect(propose(with31.map((b, i) => (i === 3 ? { ...b, rate: 0.2 } : b)))).toEqual([]);
      expect(
        propose([
          { limit: 30000, rate: 0 },
          { limit: 10000, rate: 0.3 },
          { limit: 50000, rate: 0.41 },
          { limit: null, rate: 0.45 },
        ]),
      ).toEqual([]);
      expect(propose(with31, { source: 'https://exemple.com/bareme' })).toEqual([]);
      expect(propose(with31, { source: undefined })).toEqual([]);
      expect(propose(with31.map((b, i) => (i === 1 ? (null as never) : b)))).toEqual([]);
    });
    it('barème identique : rien à proposer ni à écarter, même sans année ni source', () => {
      const same = {
        value: CUR.taxBrackets.map(b => ({ limit: b.limit === Infinity ? null : b.limit, rate: b.rate * 100 })),
      };
      expect(readTaxBrackets(same as never, CUR)).toBeNull();
      expect(propose(CUR.taxBrackets, { year: undefined, source: undefined })).toEqual([]);
    });
    it('la raison du refus est dite', () => {
      const read = (over: Record<string, unknown>) =>
        readTaxBrackets({ year, source: 'https://www.impots.gouv.fr/x', value: with31, ...over } as never, CUR);
      expect(read({ source: 'https://exemple.com' })).toEqual({ refused: 'source non officielle' });
      expect(read({ year: undefined })).toEqual({ refused: 'année absente' });
      expect(read({ year: year - 1 })).toEqual({ refused: `barème de ${year - 1}, plus ancien que celui de ${year}` });
      expect(read({ year: 2190 })).toEqual({ refused: 'année 2190 impossible' });
      expect(read({ value: with31.slice(0, 3) })).toEqual({ refused: 'barème incomplet ou illisible' });
      expect(read({ value: 'texte' })).toEqual({ refused: 'barème incomplet ou illisible' });
    });
    it('barème personnel sans année : un barème plus ancien que le dernier connu reste refusé', () => {
      const mine = {
        ...CUR,
        taxScaleYear: undefined,
        taxBrackets: CUR.taxBrackets.map((b, i) => (i === 0 ? { ...b, limit: 11111 } : b)),
      };
      const read = (y: number) =>
        readTaxBrackets({ year: y, source: 'https://www.impots.gouv.fr/x', value: with31 } as never, mine);
      expect(read(year - 1)).toEqual({ refused: `barème de ${year - 1}, plus ancien que celui de ${year}` });
      expect(read(year)).toMatchObject({ year });
    });
    it('dernière tranche écrite 999 999 999 : lue comme sans limite', () => {
      const [p] = propose(with31.map((b, i) => (i === 4 ? { ...b, limit: 999_999_999 } : b)));
      expect(p.apply({ fiscal: CUR, accounts: [] }).fiscal.taxBrackets[4].limit).toBe(Infinity);
    });
    it('mode discret : les limites publiques restent lisibles', () => {
      setDiscreetAmounts(true);
      try {
        expect(plain(propose(with31)[0].proposed)).toBe("jusqu'à 86 438 € : 31 %");
      } finally {
        setDiscreetAmounts(false);
      }
    });
  });
  it('relance une vérification après 7 jours', () => {
    const now = new Date('2026-10-10T12:00:00');
    expect(isWatchDue(undefined, now)).toBe(true);
    expect(isWatchDue('2026-10-05T12:00:00', now)).toBe(false);
    expect(isWatchDue('2026-10-03T11:00:00', now)).toBe(true);
  });
});

describe('lecture robuste de la réponse', () => {
  it('accepte un bloc ```json, des citations [1] et une virgule finale', () => {
    const txt =
      'Voici les valeurs :\n```json\n{"lepRate": {"value": 2.5, "source": "https://x.gouv.fr"} [1], "livretARate": {"value": 1.7},}\n```\nSources : {voir ci-dessus}';
    const r = parseFiscalWatch(txt);
    expect(r?.lepRate?.value).toBe(2.5);
    expect(r?.livretARate?.value).toBe(1.7);
  });
  it('prend le premier objet équilibré même avec du texte après', () => {
    expect(parseFiscalWatch('{"lepRate":{"value":2.5,"source":"https://a.fr/{x}"}} puis {autre}')?.lepRate?.value).toBe(
      2.5,
    );
  });
});
