// Capture des soldes et facture : filtrage de ce que Gemini renvoie, puis ce qui remplit l'écran.
import { describe, expect, it } from 'vitest';
import { AccountType, type SavingsAccount } from '../types';
import { billToForm, matchBalances, sanitizeBalances, sanitizeBill } from './captures';

const livret: SavingsAccount = {
  id: 'la',
  name: 'Livret A',
  institution: 'Banque',
  type: AccountType.LIVRET_A,
  totalAmount: 100,
  ownedAmount: 100,
  parentalCapital: 0,
  movements: [],
};

describe('soldes d une capture', () => {
  it('comptes reconnus, les autres gardent leur nom, numéros masqués', () => {
    const read = sanitizeBalances({
      bank: 'Banque',
      accounts: [
        { name: 'Livret A', balance: 1250.5 },
        { name: 'Carte cadeau 123456789', balance: 40 },
        { name: 'Illisible', balance: 'abc' },
        null,
      ],
    });
    const { found, unknown } = matchBalances(read, [livret]);
    expect(found).toEqual([{ accountId: 'la', total: 1250.5 }]);
    expect(unknown).toEqual(['Carte cadeau ···6789']);
  });
  it('réponse vide ou inattendue : aucun compte', () => {
    expect(sanitizeBalances(null).accounts).toEqual([]);
    expect(sanitizeBalances({ accounts: 'non' }).accounts).toEqual([]);
  });
});

describe('facture', () => {
  it('champs lisibles seulement', () => {
    expect(sanitizeBill({ name: ' Internet Démo ', amount: 29.991, frequency: 'MONTHLY', date: '2026-11-05' })).toEqual(
      { name: 'Internet Démo', amount: 29.99, frequency: 'monthly', date: '2026-11-05' },
    );
    expect(sanitizeBill({ name: '', amount: -3, frequency: 'DAILY', date: '2026-13-05' })).toEqual({});
    expect(sanitizeBill(undefined)).toEqual({});
  });
  it('remplit le formulaire, montant à la française', () => {
    expect(billToForm({ name: 'Internet', amount: 29.99, frequency: 'monthly', date: '2026-11-05' })).toEqual({
      name: 'Internet',
      amount: '29,99',
      frequency: 'monthly',
      anchorDate: '2026-11-05',
    });
    expect(billToForm({})).toEqual({});
  });
});
