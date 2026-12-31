// « Vraiment ce montant ? » : la question partagée par « Actualiser » et la clôture de l'année.
import { describe, it, expect } from 'vitest';
import { AccountType } from '../types';
import { isUnlikelyBalance, oddAmountsQuestion } from './unlikelyAmount';

const L = AccountType.LIVRET_A,
  CC = AccountType.COMPTE_COURANT;

describe('isUnlikelyBalance : un chiffre en trop ou en moins', () => {
  it('demande confirmation pour un zéro de trop, un de moins, une virgule oubliée', () => {
    expect(isUnlikelyBalance(L, 1250, 12_500)).toBe(true);
    expect(isUnlikelyBalance(L, 12_500, 1250)).toBe(true);
    expect(isUnlikelyBalance(L, 1250.3, 125_030)).toBe(true);
  });
  it('un compte qui contenait de l’argent ramené à 0 € : toujours demandé, même petit, même le compte courant', () => {
    expect(isUnlikelyBalance(L, 8000, 0)).toBe(true);
    expect(isUnlikelyBalance(CC, 1200, 0)).toBe(true);
    expect(isUnlikelyBalance(L, 1, 0)).toBe(true);
    expect(isUnlikelyBalance(L, 0.4, 0)).toBe(false);
  });
  it('se tait pour un gros versement, un petit compte, un compte neuf ou resté à zéro, et la paie sur le compte courant', () => {
    expect(isUnlikelyBalance(L, 3000, 9000)).toBe(false);
    expect(isUnlikelyBalance(L, 50, 500)).toBe(false);
    expect(isUnlikelyBalance(L, 0, 8000)).toBe(false);
    expect(isUnlikelyBalance(L, 0, 0)).toBe(false);
    expect(isUnlikelyBalance(CC, 180, 2600)).toBe(false);
  });
});

describe('oddAmountsQuestion', () => {
  it('un montant : il est dans le titre ; plusieurs : une ligne chacun', () => {
    const one = oddAmountsQuestion([{ name: 'PEA', amount: 65_000, known: 'Pécule en est à 6 400 €.' }]);
    expect(one.title).toMatch(/^Vraiment 65\s000\s€ \?$/);
    expect(one.message).toMatch(/^PEA : 65\s000\s€\. Pécule en est à 6 400 €\.$/);
    expect(one).toMatchObject({ cancelLabel: 'Corriger', confirmLabel: "Oui, c'est juste" });
    const two = oddAmountsQuestion([
      { name: 'PEA', amount: 0, known: 'A.' },
      { name: 'LDDS', amount: 0, known: 'B.' },
    ]);
    expect(two.title).toBe('Vraiment ces montants ?');
    expect(two.message.split('\n')).toHaveLength(2);
  });
});
