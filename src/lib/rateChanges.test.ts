import { describe, it, expect } from 'vitest';
import { groupRatesText, isRateProposal, lateRates, otherRateAccounts, splitFiscalProposals } from './rateChanges';
import { AccountType, type SavingsAccount } from '../types';

const TODAY = new Date(2027, 0, 20);

describe('taux déjà noté pour plus tard (AUDIT-TIME-03)', () => {
  const booklet = {
    type: AccountType.LIVRET_A,
    name: 'Livret A',
    interestRate: 1.5,
    rateHistory: [{ date: '2027-02-01', rate: 1.7 }],
  };
  const plain = (s: string | null) => (s ?? '').replace(/\s/g, ' ');
  it('avant sa date : le taux du jour, puis le suivant ; à sa date : le nouveau seul', () => {
    expect(plain(groupRatesText([booklet], TODAY))).toBe('1,7 %, puis 1,5 % le 1er février · Livret A');
    expect(plain(groupRatesText([booklet], new Date(2027, 0, 31)))).toBe('1,7 %, puis 1,5 % le 1er février · Livret A');
    expect(plain(groupRatesText([booklet], new Date(2027, 1, 1)))).toBe('1,5 % · Livret A');
    // Vu depuis l'année d'avant, l'année est écrite.
    expect(plain(groupRatesText([booklet], new Date(2026, 11, 31)))).toBe(
      '1,7 %, puis 1,5 % le 1er février 2027 · Livret A',
    );
  });
  it('proposition de la veille : rien à refaire si le taux est déjà noté, sinon le taux du jour est cité', () => {
    expect(lateRates([booklet], 1.5, TODAY, '2027-02-01')).toBeNull();
    expect(lateRates([booklet], 1.5, TODAY, '2027-01-20')).toBeNull();
    expect(plain(lateRates([booklet], 1.4, TODAY, '2027-02-01'))).toBe('Livret A 1,7 %');
    // Le taux encore en vigueur, relevé avec son ancienne date d'effet : rien à changer non plus.
    expect(lateRates([booklet], 1.7, TODAY, '2026-08-01')).toBeNull();
    expect(
      lateRates(
        [
          {
            ...booklet,
            rateHistory: [
              { date: '2026-08-10', rate: 2.4 },
              { date: '2027-02-01', rate: 1.7 },
            ],
          },
        ],
        1.7,
        TODAY,
        '2026-08-01',
      ),
    ).toBeNull();
    // Annoncé pour après le changement : 1,7 % n'est plus son taux ce jour-là.
    expect(plain(lateRates([booklet], 1.7, TODAY, '2027-03-01'))).toBe('Livret A 1,7 %');
  });
});

describe('livret sans taux noté', () => {
  it('la proposition le dit, au lieu d’afficher 0 %', () => {
    expect(
      lateRates(
        [
          { type: AccountType.LIVRET_A, interestRate: undefined },
          { type: AccountType.LDDS, interestRate: 1.7 },
        ],
        1.5,
        TODAY,
        '2027-01-20',
      )?.replace(/\s/g, ' '),
    ).toBe('Livret A (taux non noté) et LDDS 1,7 %');
  });
});

describe('rituel « Les taux ont changé »', () => {
  it('sépare les taux des livrets (le rituel) des autres propositions (la carte de la veille)', () => {
    const ps = [
      { key: 'rate.livretA' },
      { key: 'ceiling.livretA' },
      { key: 'rate.lep' },
      { key: 'inflation' },
      { key: 'taxBrackets' },
    ];
    const { rates, others } = splitFiscalProposals(ps);
    expect(rates.map(p => p.key)).toEqual(['rate.livretA', 'rate.lep']);
    expect(others.map(p => p.key)).toEqual(['ceiling.livretA', 'inflation', 'taxBrackets']);
    expect(isRateProposal({ key: 'socialChargesCapital' })).toBe(false);
  });

  it('taux actuels d’un groupe : une fois s’ils sont égaux, chacun le sien sinon', () => {
    const at = (name: string, interestRate?: number) => ({ name, interestRate });
    expect(groupRatesText([at('Livret A', 1.7), at('LDDS', 1.7)], TODAY)).toBe('1,7\u00A0% · Livret A, LDDS');
    expect(groupRatesText([at('Livret A', 1.5), at('LDDS', 1.7)], TODAY)).toBe('Livret A 1,5\u00A0%, LDDS 1,7\u00A0%');
    expect([groupRatesText([], TODAY), groupRatesText([at('LEP')], TODAY)]).toEqual(['—', '— · LEP']);
  });

  it('autres comptes : livrets bancaires et assurance vie seulement', () => {
    const acc = (id: string, type: AccountType) => ({ id, type }) as SavingsAccount;
    const list = [
      acc('la', AccountType.LIVRET_A),
      acc('lb', AccountType.LIVRET_BANCAIRE),
      acc('av', AccountType.ASSURANCE_VIE),
      acc('pel', AccountType.PEL),
    ];
    expect(otherRateAccounts(list).map(a => a.id)).toEqual(['lb', 'av']);
  });
});
