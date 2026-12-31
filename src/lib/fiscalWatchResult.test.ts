import { describe, expect, it } from 'vitest';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { AccountType, type SavingsAccount } from '../types';
import { diffFiscalWatch, parseFiscalWatch, readTaxBrackets } from './fiscalWatch';
import { readServerWatch, readStoredWatch, readWatchResult } from './fiscalWatchResult';
import { localTodayISO } from './dates';

const livret: SavingsAccount = {
  id: 'la',
  name: 'Livret A',
  type: AccountType.LIVRET_A,
  institution: '',
  totalAmount: 100,
  ownedAmount: 100,
  parentalCapital: 0,
  interestRate: 1.7,
  movements: [],
};
const brackets = [
  { limit: 11_600, rate: 0 },
  { limit: 29_579, rate: 0.11 },
  { limit: 84_577, rate: 0.3 },
  { limit: 181_917, rate: 0.41 },
  { limit: null, rate: 0.45 },
];

describe('relevé de la veille, contrôlé champ par champ (AUDIT-DATA-19)', () => {
  it('une tranche vide ou illisible : barème refusé avec sa raison, aucune exception', () => {
    for (const bad of [null, 'x', { limit: 'abc', rate: 0.1 }, { limit: 5, rate: '0,1' }, { limit: null, rate: 0.1 }]) {
      const r = parseFiscalWatch(
        JSON.stringify({
          taxBrackets: {
            value: [bad, ...brackets.slice(1)],
            year: 2027,
            source: 'https://www.service-public.gouv.fr/x',
          },
          lepRate: { value: 2.5 },
        }),
      );
      expect(r?.taxBrackets).toEqual({ value: [], year: 2027, source: 'https://www.service-public.gouv.fr/x' });
      expect(r?.lepRate).toEqual({ value: 2.5 });
      if (!r) return expect.fail('relevé lisible');
      expect(() => diffFiscalWatch(r, DEFAULT_FISCAL_CONFIG, [livret])).not.toThrow();
      expect(readTaxBrackets(r.taxBrackets, DEFAULT_FISCAL_CONFIG)).toEqual({
        refused: 'barème incomplet ou illisible',
      });
    }
  });
  it('barème lisible : dernière tranche sans limite, gardé après un passage dans le stockage', () => {
    const r = readWatchResult({ taxBrackets: { value: brackets, year: 2027 } });
    expect(r?.taxBrackets?.value.at(-1)).toEqual({ limit: Infinity, rate: 0.45 });
    expect(readStoredWatch(JSON.parse(JSON.stringify({ result: r }))).result).toEqual(r);
  });
  it('texte à la place d’un nombre, champ inconnu, valeur absente : écartés, le reste sert', () => {
    expect(
      readWatchResult({
        livretARate: { value: '1,7' },
        lepRate: null,
        lddsCeiling: { value: 12_000, source: 4, quote: 'x', year: 2.5 },
        inconnu: { value: 1 },
        allowanceCap: 3,
      }),
    ).toEqual({ lddsCeiling: { value: 12_000, quote: 'x' } });
    for (const empty of [null, 'x', [], {}, { livretARate: { value: 'x' } }, { inconnu: { value: 1 } }])
      expect(readWatchResult(empty)).toBeNull();
    expect(parseFiscalWatch('{"livretARate":{"value":null}}')).toBeNull();
  });
  it('date d’effet impossible : écartée, le taux n’est jamais noté à un jour qui n’existe pas', () => {
    const r = parseFiscalWatch(
      '{"livretARate":{"value":1.25,"effectiveDate":"2027-13-45","source":"https://www.service-public.gouv.fr/x"}}',
    );
    expect(r?.livretARate?.effectiveDate).toBeUndefined();
    if (!r) return expect.fail('relevé lisible');
    const [p] = diffFiscalWatch({ livretARate: { value: 1.25, effectiveDate: '2027-13-45' } }, DEFAULT_FISCAL_CONFIG, [
      livret,
    ]);
    expect(p.rate?.effectiveDate).toBe(localTodayISO());
  });
  it('contenu abîmé du stockage : relu sans ce qui est illisible', () => {
    for (const v of [null, 'x', 3, []]) expect(readStoredWatch(v)).toEqual({});
    expect(
      readStoredWatch({
        checkedAt: 4,
        lastSuccessAt: '2026-12-01',
        result: { taxBrackets: { value: [null] } },
        server: 'x',
        dismissed: ['a', 3, null],
      }),
    ).toEqual({ lastSuccessAt: '2026-12-01', result: { taxBrackets: { value: [] } }, dismissed: ['a'] });
  });
  it('relevé du serveur : daté et lisible, ou rien', () => {
    expect(readServerWatch({ values: {} })).toBeNull();
    expect(readServerWatch(undefined)).toBeNull();
    expect(
      readServerWatch({
        checkedAt: '2026-12-28T05:00:00Z',
        ok: true,
        model: 7,
        values: { lepRate: { value: 2.5, quoteFound: true } },
        sources: [
          null,
          { url: 'https://a', status: 'ok', fields: ['lepRate', 2], rejected: [{ field: 'x' }, 1], error: 3 },
        ],
        neuronsEstimate: 'x',
        neuronsUsed: 12,
      }),
    ).toEqual({
      checkedAt: '2026-12-28T05:00:00Z',
      ok: true,
      model: '',
      values: { lepRate: { value: 2.5, quoteFound: true } },
      sources: [
        { url: 'https://a', topic: '', status: 'ok', fields: ['lepRate'], rejected: [{ field: 'x', reason: '' }] },
      ],
      neuronsEstimate: 0,
      neuronsUsed: 12,
    });
  });
});
