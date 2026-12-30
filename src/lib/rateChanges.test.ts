import { describe, it, expect } from 'vitest';
import { groupRatesText, isRateProposal, lateRates, otherRateAccounts, splitFiscalProposals } from './rateChanges';
import { AccountType, type SavingsAccount } from '../types';

describe('livret sans taux noté', () => {
  it('la proposition le dit, au lieu d’afficher 0 %', () => {
    expect(lateRates([{ type: AccountType.LIVRET_A, interestRate: undefined }, { type: AccountType.LDDS, interestRate: 1.7 }], 1.5)?.replace(/\s/g, ' ')).toBe('Livret A (taux non noté) et LDDS 1,7 %');
  });
});

describe('rituel « Les taux ont changé »', () => {
  it('sépare les taux des livrets (le rituel) des autres propositions (la carte de la veille)', () => {
    const ps = [{ key: 'rate.livretA' }, { key: 'ceiling.livretA' }, { key: 'rate.lep' }, { key: 'inflation' }, { key: 'taxBrackets' }];
    const { rates, others } = splitFiscalProposals(ps);
    expect(rates.map(p => p.key)).toEqual(['rate.livretA', 'rate.lep']);
    expect(others.map(p => p.key)).toEqual(['ceiling.livretA', 'inflation', 'taxBrackets']);
    expect(isRateProposal({ key: 'socialChargesCapital' })).toBe(false);
  });

  it('taux actuels d’un groupe : une fois s’ils sont égaux, chacun le sien sinon', () => {
    const at = (name: string, interestRate?: number) => ({ name, interestRate });
    expect(groupRatesText([at('Livret A', 1.7), at('LDDS', 1.7)])).toBe('1,7 % · Livret A, LDDS');
    expect(groupRatesText([at('Livret A', 1.5), at('LDDS', 1.7)])).toBe('Livret A 1,5 %, LDDS 1,7 %');
    expect([groupRatesText([]), groupRatesText([at('LEP')])]).toEqual(['—', '— · LEP']);
  });

  it('autres comptes : livrets bancaires et assurance vie seulement', () => {
    const acc = (id: string, type: AccountType) => ({ id, type }) as SavingsAccount;
    const list = [acc('la', AccountType.LIVRET_A), acc('lb', AccountType.LIVRET_BANCAIRE), acc('av', AccountType.ASSURANCE_VIE), acc('pel', AccountType.PEL)];
    expect(otherRateAccounts(list).map(a => a.id)).toEqual(['lb', 'av']);
  });
});
