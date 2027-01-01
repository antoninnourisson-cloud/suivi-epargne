import { describe, it, expect } from 'vitest';
import { AccountType, type SavingsAccount } from '../../types';
import { asksIfInterest } from '../finance/interest';
import { revertRateChange, setMovementNature, toggleMovementAdjustment } from './edits';
import { quickAdd } from './quickAdd';
import { applyPatch, renameMovement } from './testHelpers';

const account = (id: string, type: AccountType, extra: Partial<SavingsAccount> = {}): SavingsAccount => ({
  id,
  name: id,
  institution: 'Banque',
  type,
  totalAmount: 100,
  ownedAmount: 100,
  parentalCapital: 0,
  movements: [],
  ...extra,
});

describe('renommer un mouvement', () => {
  const accounts = [
    account('a', AccountType.LIVRET_A, {
      movements: [
        { id: 'm1', date: '2026-01-05', amount: 10, label: 'Ancien', type: 'IN' },
        {
          id: 'r1',
          date: '2027-01-01',
          amount: 50,
          label: 'Restitution aux parents',
          type: 'OUT',
          kind: 'parental',
          tag: 'restitution',
        },
      ],
    }),
  ];
  it('change seulement le libellé du mouvement visé', () => {
    const next = renameMovement(accounts, 'a', 'm1', 'Nouveau');
    expect(next[0].movements![0]).toEqual({ ...accounts[0].movements![0], label: 'Nouveau' });
    expect(next[0].movements![1]).toBe(accounts[0].movements![1]);
  });
  it('libellé vide, mouvement introuvable ou restitution aux parents : rien ne change', () => {
    expect(renameMovement(accounts, 'a', 'm1', '')).toBe(accounts);
    expect(renameMovement(accounts, 'a', 'absent', 'X')).toBe(accounts);
    expect(renameMovement(accounts, 'a', 'r1', 'X')).toBe(accounts);
  });
});

describe('marquer un mouvement comme ajustement', () => {
  it('pose puis retire la marque, sans toucher aux autres mouvements', () => {
    const accounts = [
      account('a', AccountType.LIVRET_A, {
        movements: [
          { id: 'm1', date: '2026-01-05', amount: 10, label: 'Intérêts', type: 'IN' },
          { id: 'm2', date: '2026-01-06', amount: 5, label: 'Autre', type: 'IN' },
        ],
      }),
      account('b', AccountType.LDDS),
    ];
    const marked = toggleMovementAdjustment(accounts, 'a', 'm1');
    expect(marked[0].movements![0].kind).toBe('adjustment');
    expect(marked[0].movements![1].kind).toBeUndefined();
    expect(marked[1]).toBe(accounts[1]);
    expect(toggleMovementAdjustment(marked, 'a', 'm1')[0].movements![0].kind).toBeUndefined();
  });

  it('un solde relu et sa reprise par la clôture changent ensemble : seuls, ils inventeraient un mouvement', () => {
    const accounts = [
      account('a', AccountType.LIVRET_A, {
        movements: [
          { id: 'r', date: '2027-01-05', amount: 150, label: 'Actualisation (+)', type: 'IN', tag: 'reading' },
          {
            id: 'b',
            date: '2027-01-05',
            amount: 150,
            label: 'Reprise sur le solde relu (-)',
            type: 'OUT',
            tag: 'reread',
            rereadOf: ['r'],
          },
          { id: 'v', date: '2027-01-05', amount: 40, label: 'Virement', type: 'IN' },
        ],
      }),
    ];
    const kinds = (list: SavingsAccount[]) => list[0].movements!.map(m => m.kind ?? null);
    const marked = toggleMovementAdjustment(accounts, 'a', 'r');
    expect(kinds(marked)).toEqual(['adjustment', 'adjustment', null]);
    expect(kinds(toggleMovementAdjustment(marked, 'a', 'b'))).toEqual([null, null, null]);
    expect(kinds(toggleMovementAdjustment(accounts, 'a', 'v'))).toEqual([null, null, 'adjustment']);
  });

  it('solde relu deux fois le même jour : les deux lectures suivent, la marque ne coupe jamais le groupe', () => {
    const accounts = [
      account('a', AccountType.LIVRET_A, {
        movements: [
          { id: 'r1', date: '2027-01-05', amount: 100, label: 'Actualisation (+)', type: 'IN', tag: 'reading' },
          { id: 'r2', date: '2027-01-05', amount: 50, label: 'Actualisation (+)', type: 'IN', tag: 'reading' },
          {
            id: 'b',
            date: '2027-01-05',
            amount: 150,
            label: 'Reprise sur le solde relu (-)',
            type: 'OUT',
            tag: 'reread',
            rereadOf: ['r1', 'r2'],
          },
          // Relu une troisième fois, après la clôture : une lecture à part.
          { id: 'r3', date: '2027-01-05', amount: 30, label: 'Actualisation (+)', type: 'IN', tag: 'reading' },
        ],
      }),
    ];
    const kinds = (id: string) => toggleMovementAdjustment(accounts, 'a', id)[0].movements.map(m => m.kind);
    for (const id of ['r1', 'r2', 'b'])
      expect(kinds(id)).toEqual(['adjustment', 'adjustment', 'adjustment', undefined]);
    expect(kinds('r3')).toEqual([undefined, undefined, undefined, 'adjustment']);
  });

  it('retirer la marque retire aussi celle des intérêts ; les autres marques restent', () => {
    const accounts = [
      account('a', AccountType.LIVRET_A, {
        movements: [
          {
            id: 'm1',
            date: '2026-01-05',
            amount: 10,
            label: 'Banque',
            type: 'IN',
            kind: 'adjustment',
            tag: 'interest',
          },
          {
            id: 'm2',
            date: '2026-01-06',
            amount: 5,
            label: 'Ouverture',
            type: 'IN',
            kind: 'adjustment',
            tag: 'initial',
          },
        ],
      }),
    ];
    const [a] = toggleMovementAdjustment(toggleMovementAdjustment(accounts, 'a', 'm1'), 'a', 'm2');
    expect(a.movements![0]).toEqual({ id: 'm1', date: '2026-01-05', amount: 10, label: 'Banque', type: 'IN' });
    expect(a.movements![1]).toEqual({
      id: 'm2',
      date: '2026-01-06',
      amount: 5,
      label: 'Ouverture',
      type: 'IN',
      tag: 'initial',
    });
  });
});

describe('annuler un changement de taux', () => {
  const change = '2026-08-01';
  const state = () => ({
    accounts: [
      account('la', AccountType.LIVRET_A, {
        interestRate: 1.7,
        rateHistory: [
          { date: '2026-02-01', rate: 2.4 },
          { date: change, rate: 2.4 },
        ],
        rateReviewedAt: '2026-08-02',
      }),
      account('ldds', AccountType.LDDS, {
        interestRate: 1.7,
        rateHistory: [{ date: change, rate: 2.4 }],
        rateReviewedAt: '2026-07-01',
      }),
      account('lep', AccountType.LEP, { interestRate: 2.7, rateHistory: [{ date: change, rate: 3.5 }] }),
    ],
  });

  it('annule sur tout le groupe Livret A et LDDS, jamais sur le LEP', () => {
    const r = revertRateChange(state(), { accountId: 'la', entryDate: change });
    if (!r.ok) throw new Error(r.error);
    expect(r.count).toBe(2);
    expect(r.message).toBe('Changement de taux annulé (2 comptes)');
    const [la, ldds, lep] = r.next.accounts!;
    expect(la).toMatchObject({ interestRate: 2.4, rateHistory: [{ date: '2026-02-01', rate: 2.4 }] });
    // Révision faite à partir du changement : le rappel de révision reprend.
    expect(la.rateReviewedAt).toBeUndefined();
    // Dernière entrée retirée : plus d'historique ; révision plus ancienne gardée.
    expect(ldds).toMatchObject({ interestRate: 2.4, rateHistory: undefined, rateReviewedAt: '2026-07-01' });
    expect(lep).toEqual(state().accounts[2]);
  });

  it('« Rétablir » remet exactement les taux, historiques et révisions d’avant', () => {
    const before = state();
    const r = revertRateChange(before, { accountId: 'la', entryDate: change });
    if (!r.ok) throw new Error(r.error);
    const after = applyPatch(before, r.next);
    const restored = applyPatch(after, r.undo(after));
    for (const id of ['la', 'ldds']) {
      const a = restored.accounts.find(x => x.id === id)!;
      const b = before.accounts.find(x => x.id === id)!;
      expect({ rate: a.interestRate, history: a.rateHistory, reviewed: a.rateReviewedAt }).toEqual({
        rate: b.interestRate,
        history: b.rateHistory,
        reviewed: b.rateReviewedAt,
      });
    }
  });

  it('un seul compte concerné : message au singulier ; compte disparu : refus silencieux', () => {
    const r = revertRateChange(state(), { accountId: 'lep', entryDate: change });
    expect(r.ok && r.message).toBe('Changement de taux annulé');
    const missing = revertRateChange(state(), { accountId: 'absent', entryDate: change });
    expect(missing).toMatchObject({ ok: false, code: 'not-found' });
  });
});

describe('setMovementNature (AUDIT-UX-09, AUDIT-FIN-40)', () => {
  const pea = account('pea', AccountType.PEA, {
    totalAmount: 1012.35,
    ownedAmount: 1012.35,
    totalDeposits: 1012.35,
    movements: [
      { id: 'd', date: '2026-01-05', amount: 1000, label: 'Versement', type: 'IN' },
      { id: 'i', date: '2026-02-05', amount: 12.35, label: 'Intérêts créditeurs', type: 'IN' },
    ],
  });
  const answer = (accounts: SavingsAccount[], nature: 'savings' | 'interest' | 'aside', movementId = 'i') => {
    const r = setMovementNature({ accounts }, { accountId: 'pea', movementId, nature });
    if (!r.ok) throw new Error(r.error);
    return r;
  };

  it('« intérêts » puis « versement » : les versements cumulés suivent, les soldes jamais', () => {
    const interest = answer([pea], 'interest').next.accounts![0];
    expect(interest.movements[1]).toMatchObject({ kind: 'adjustment', tag: 'interest' });
    expect(interest).toMatchObject({ totalDeposits: 1000, totalAmount: 1012.35, ownedAmount: 1012.35 });
    const back = answer([interest], 'savings').next.accounts![0];
    expect(back).toMatchObject({ totalDeposits: 1012.35, totalAmount: 1012.35, ownedAmount: 1012.35 });
    expect(back.movements[1].kind).toBeUndefined();
  });

  it('la réponse « versement » reste avec le mouvement : la question n’est plus posée', () => {
    expect(asksIfInterest(pea.movements[1])).toBe(true);
    const said = answer([pea], 'savings').next.accounts![0];
    expect(asksIfInterest(said.movements[1])).toBe(false);
    expect(said.totalDeposits).toBe(1012.35);
  });

  it.each(['savings', 'interest', 'aside'] as const)('« %s » : annoncé, et « Annuler » rend l’état exact', nature => {
    const r = answer([pea], nature);
    expect(r.message).toMatch(/^« Intérêts créditeurs » \(12,35\s€\) /);
    const undone = r.undo({ accounts: r.next.accounts! });
    expect('accounts' in undone && undone.accounts).toEqual([pea]);
  });

  it('« Annuler » après une autre saisie sur le même placement : elle reste, et les versements cumulés sont justes', () => {
    const r = answer([pea], 'interest');
    const after = r.next.accounts!;
    const added = quickAdd(
      { accounts: after },
      { accountId: 'pea', amount: 100, type: 'IN', label: 'Versement', date: '2026-03-05', id: 'n' },
    );
    if (!added.ok) throw new Error(added.error);
    const undone = r.undo({ accounts: added.next.accounts! });
    if (!('accounts' in undone)) throw new Error('annulation refusée');
    const [a] = undone.accounts!;
    expect(a).toMatchObject({ totalDeposits: 1112.35, totalAmount: 1112.35 });
    expect(a.movements.find(m => m.id === 'i')).toEqual(pea.movements[1]);
  });

  it('mouvement disparu entre-temps : refus, rien d’écrit', () => {
    expect(
      setMovementNature({ accounts: [pea] }, { accountId: 'pea', movementId: 'x', nature: 'aside' }),
    ).toMatchObject({
      ok: false,
    });
  });
});
