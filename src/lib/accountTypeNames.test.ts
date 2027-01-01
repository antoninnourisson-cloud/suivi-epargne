import { describe, expect, it } from 'vitest';
import { AccountType } from '../types';
import { ACCOUNT_TYPE_LABELS, defaultAccountName, typeBesideName } from './accountTypeNames';

describe('nom d’un type de compte (AUDIT-UI-21)', () => {
  it('chaque type a son nom d’affichage', () => {
    for (const type of Object.values(AccountType)) expect(ACCOUNT_TYPE_LABELS[type], type).toBeTruthy();
  });
  it('compte créé sans nom : le nom affiché, pas la valeur enregistrée', () => {
    expect(defaultAccountName(AccountType.COMPTE_COURANT, ' BP ')).toBe('Compte courant - BP');
  });
  it('à côté du nom, seulement quand le nom ne le dit pas, majuscules et accents mis à part', () => {
    expect(typeBesideName({ name: 'Compte courant', type: AccountType.COMPTE_COURANT })).toBeUndefined();
    expect(typeBesideName({ name: 'LIVRET A (Banque Démo)', type: AccountType.LIVRET_A })).toBeUndefined();
    expect(typeBesideName({ name: 'Contrat Avenir', type: AccountType.ASSURANCE_VIE })).toBe('Assurance vie');
  });
});
