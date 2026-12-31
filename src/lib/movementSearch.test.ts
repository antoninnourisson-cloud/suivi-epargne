// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { makeAccount, makeMovement } from '../test/factories';
import { must } from './must';
import { ownNet, searchMovements } from './movementSearch';

const ids = (found: { m: { id: string } }[]) => found.map(f => f.m.id);
const accounts = [
  makeAccount({
    id: 'a',
    name: 'Livret Épargne',
    movements: [
      makeMovement({ id: 'a1', date: '2026-09-15', amount: 250, label: 'Prime d’été' }),
      makeMovement({ id: 'a2', date: '2026-10-02', amount: 12.5, label: 'Virement', type: 'OUT' }),
    ],
  }),
  makeAccount({
    id: 'b',
    name: 'Compte à terme',
    movements: [
      makeMovement({ id: 'b1', date: '2026-10-02', amount: 100.1, label: 'Épargne du mois' }),
      makeMovement({ id: 'b2', date: '2026-09-20', amount: 0.2, label: 'Virement', kind: 'parental' }),
    ],
  }),
];

describe('recherche dans les mouvements', () => {
  it('un mot du libellé ou du nom du compte, sans accent, du plus récent au plus ancien', () => {
    expect(ids(searchMovements(accounts, 'epargne'))).toEqual(['a2', 'b1', 'a1']);
    expect(ids(searchMovements(accounts, 'VIREMENT'))).toEqual(['a2', 'b2']);
    expect(ids(searchMovements(accounts, 'epargne', 'OUT'))).toEqual(['a2']);
  });
  it('un montant, un jour ou un mois ne cherchent ni dans les libellés ni dans les noms', () => {
    expect(ids(searchMovements(accounts, '250'))).toEqual(['a1']);
    expect(ids(searchMovements(accounts, '12,5'))).toEqual(['a2']);
    expect(ids(searchMovements(accounts, '15/09/2026'))).toEqual(['a1']);
    expect(ids(searchMovements(accounts, '09/2026'))).toEqual(['b2', 'a1']);
  });
  it('rien à chercher : aucun résultat ; un libellé corrigé se retrouve sous son nouveau nom', () => {
    expect(searchMovements(accounts, '  ')).toEqual([]);
    const [a] = accounts;
    const first = must(a, 'premier compte');
    const renamed = [
      { ...first, movements: first.movements.map(m => (m.id === 'a1' ? { ...m, label: 'Cadeau' } : m)) },
    ];
    expect(ids(searchMovements(renamed, 'cadeau'))).toEqual(['a1']);
    expect(ids(searchMovements(renamed, 'prime'))).toEqual([]);
  });
  it('solde net : votre part seulement, au centime', () => {
    // Une année seule rend tous ses mouvements : 250 + 100,10 − 12,50, sans les 0,20 € des parents.
    expect(ids(searchMovements(accounts, '2026'))).toHaveLength(4);
    expect(ownNet(accounts.flatMap(a => a.movements.map(m => ({ m }))))).toBe(337.6);
    expect(ownNet([])).toBe(0);
  });
});
