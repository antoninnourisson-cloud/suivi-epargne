// @vitest-environment node
// Corriger un mouvement sans le supprimer (AUDIT-PROD-04).
import { describe, expect, it } from 'vitest';
import { AccountType, type SavingsAccount } from '../../types';
import { makeAccount, makeMovement } from '../../test/factories';
import {
  deleteMovement,
  linkedTransfer,
  quickAdd,
  recordPay,
  updateBalances,
  type CommandResult,
  type CommandState,
} from '.';
import { editLock, editMovement, type MovementEdit } from './editMovement';
import { applyPatch } from './testHelpers';

const done = (s: CommandState, r: CommandResult): CommandState => {
  if (!r.ok) throw new Error(r.error);
  return applyPatch(s, r.next);
};
const undone = (r: CommandResult, s: CommandState): CommandState => {
  if (!r.ok) throw new Error(r.error);
  const back = r.undo(s);
  if ('ok' in back) throw new Error(back.error);
  return applyPatch(s, back);
};
const acc = (s: CommandState, id: string): SavingsAccount => s.accounts.find(a => a.id === id)!;
const mov = (s: CommandState, accountId: string, id: string) => acc(s, accountId).movements.find(m => m.id === id)!;
const edit = (s: CommandState, accountId: string, movementId: string, patch: Partial<MovementEdit>) => {
  const { amount, date, label } = mov(s, accountId, movementId);
  return editMovement(s, { accountId, movementId, amount, date, label, ...patch });
};

const start = (): CommandState => ({
  accounts: [
    makeAccount({
      id: 'la',
      name: 'Livret A',
      type: AccountType.LIVRET_A,
      ownedAmount: 1150,
      parentalCapital: 500,
      totalAmount: 1650,
      movements: [
        makeMovement({ id: 'i', date: '2026-01-01', amount: 1000, label: 'Solde initial', tag: 'initial' }),
        makeMovement({ id: 'ip', date: '2026-01-01', amount: 500, label: 'Part', kind: 'parental' }),
        makeMovement({ id: 'm', date: '2026-10-01', amount: 150, label: 'Épargne du mois' }),
      ],
    }),
    makeAccount({
      id: 'pea',
      name: 'PEA',
      type: AccountType.PEA,
      ownedAmount: 10_000,
      totalAmount: 10_000,
      totalDeposits: 8000,
      movements: [
        makeMovement({ id: 'p0', date: '2026-01-01', amount: 10_000, label: 'Solde initial', tag: 'initial' }),
      ],
    }),
  ],
  pays: [],
});

describe('corriger un mouvement', () => {
  it('150 € tapés au lieu de 105 € : le solde suit, le nom et la place restent, et « Annuler » rend tout', () => {
    const s = start();
    const r = edit(s, 'la', 'm', { amount: 105 });
    const after = done(s, r);
    expect(acc(after, 'la')).toMatchObject({ ownedAmount: 1105, parentalCapital: 500, totalAmount: 1605 });
    expect(mov(after, 'la', 'm')).toEqual({ ...mov(s, 'la', 'm'), amount: 105 });
    expect(r.ok && r.message.replace(/\s/g, ' ')).toBe(
      '« Épargne du mois » corrigé : 150 € → 105 €. Solde de Livret A : 1 605 €',
    );
    expect(undone(r, after)).toEqual(s);
  });

  it('date et libellé seuls : aucun solde ne bouge ; rien de changé : refus', () => {
    const s = start();
    const after = done(s, edit(s, 'la', 'm', { date: '2026-09-30', label: ' Prime ' }));
    expect(mov(after, 'la', 'm')).toMatchObject({ date: '2026-09-30', label: 'Prime', amount: 150 });
    expect(acc(after, 'la').totalAmount).toBe(1650);
    expect(edit(s, 'la', 'm', {})).toMatchObject({ ok: false, code: 'nothing-to-do' });
    expect(edit(s, 'la', 'm', { amount: 0 })).toMatchObject({ ok: false, code: 'invalid' });
    expect(edit(s, 'la', 'm', { date: '2026-02-30' })).toMatchObject({ ok: false, code: 'invalid' });
  });

  it('virement entre deux comptes : les deux moitiés suivent, chacune garde son nom', () => {
    const base = start();
    const s = done(
      base,
      linkedTransfer(base, {
        sourceId: 'la',
        destId: 'pea',
        amount: 200,
        date: '2026-10-02',
        ids: { linkId: 'l', out: 'o', in: 'n' },
      }),
    );
    const r = edit(s, 'pea', 'n', { amount: 320.5, date: '2026-10-05' });
    const after = done(s, r);
    expect(mov(after, 'la', 'o')).toEqual({ ...mov(s, 'la', 'o'), amount: 320.5, date: '2026-10-05' });
    expect(acc(after, 'la').ownedAmount).toBe(829.5);
    expect(acc(after, 'pea')).toMatchObject({ ownedAmount: 10_320.5, totalDeposits: 8320.5 });
    expect(undone(r, after)).toEqual(s);
    // Plus que ce que le compte de départ contient : refusé.
    expect(edit(s, 'pea', 'n', { amount: 5000 })).toMatchObject({ ok: false, code: 'forbidden' });
  });

  it('retrait d’un PEA : il emporte la même proportion de versements, même corrigé après un autre versement', () => {
    const base = start();
    const out = { accountId: 'pea', type: 'OUT' as const, label: 'Retrait', date: '2026-10-01', id: 'r' };
    const later = {
      accountId: 'pea',
      amount: 700,
      type: 'IN' as const,
      label: 'Versement',
      date: '2026-10-09',
      id: 'v',
    };
    const wrong = done(base, quickAdd(base, { ...out, amount: 1000 }));
    const s = done(wrong, quickAdd(wrong, later));
    expect(acc(s, 'pea').totalDeposits).toBe(7900);
    const after = done(s, edit(s, 'pea', 'r', { amount: 100 }));
    const right = done(base, quickAdd(base, { ...out, amount: 100 }));
    expect(acc(after, 'pea')).toEqual(acc(done(right, quickAdd(right, later)), 'pea'));
  });

  it('versement d’une paie : sa ligne suit, et revient avec « Annuler », même après une autre saisie', () => {
    const base = start();
    const s = done(
      base,
      recordPay(base, {
        pay: { receivedOn: '2026-10-27', amount: 2000 },
        lines: [{ key: 's:la', label: 'Livret A', amount: 300, kind: 'saving', accountId: 'la' }],
        done: [{ key: 's:la', amount: 300 }],
        transferDate: '2026-10-28',
        ids: { movements: ['x'] },
      }),
    );
    const r = edit(s, 'la', 'x', { amount: 250 });
    const after = done(s, r);
    expect(after.pays?.[0]?.done['s:la']).toMatchObject({ amount: 250, movementId: 'x' });
    expect(mov(after, 'la', 'x').payId).toBe(s.pays?.[0]?.id);
    const more = done(
      after,
      quickAdd(after, { accountId: 'la', amount: 10, type: 'IN', label: 'Café', date: '2026-11-02', id: 'c' }),
    );
    const back = undone(r, { ...more, pays: [...(more.pays ?? [])] });
    expect(back.pays?.[0]?.done['s:la']?.amount).toBe(300);
    expect(acc(back, 'la').ownedAmount).toBe(1460);
  });

  it('« Annuler » quand le mouvement corrigé a été supprimé depuis : rien ne revient, rien ne se décale', () => {
    const base = start();
    const s = done(
      base,
      quickAdd(base, { accountId: 'pea', amount: 500, type: 'IN', label: 'Versement', date: '2026-10-01', id: 'v' }),
    );
    const r = edit(s, 'pea', 'v', { amount: 900 });
    const after = done(s, r);
    const without = done(after, deleteMovement(after, { accountId: 'pea', movementId: 'v' }));
    expect(acc(undone(r, without), 'pea')).toMatchObject({ totalAmount: 10_000, totalDeposits: 8000 });
  });

  it('part des parents : corrigée, jamais sous zéro', () => {
    const s = start();
    expect(acc(done(s, edit(s, 'la', 'ip', { amount: 400 })), 'la')).toMatchObject({
      ownedAmount: 1150,
      parentalCapital: 400,
      totalAmount: 1550,
    });
  });

  it('solde de départ et solde relu : le montant ne se corrige pas, le nom si ; restitution : rien', () => {
    const s = start();
    expect(editLock(s, 'la', 'i')).toMatch(/solde de départ/);
    expect(edit(s, 'la', 'i', { amount: 5 })).toMatchObject({ ok: false, code: 'forbidden' });
    expect(editLock(s, 'la', 'm')).toBeNull();
    const read = done(
      s,
      updateBalances(s, {
        updates: [{ accountId: 'la', date: '2026-11-02', owned: 1162.4, parental: 500, confirm: true }],
      }),
    );
    const reading = acc(read, 'la').movements.at(-1)!;
    expect(edit(read, 'la', reading.id, { amount: 5 })).toMatchObject({ error: expect.stringMatching(/Actualiser/) });
    expect(edit(read, 'la', reading.id, { label: 'Intérêts ?' })).toMatchObject({ ok: true });
    const kept: CommandState = {
      accounts: [
        makeAccount({ id: 'k', movements: [makeMovement({ id: 'z', kind: 'parental', tag: 'restitution' })] }),
      ],
    };
    expect(edit(kept, 'k', 'z', { label: 'x' })).toMatchObject({ ok: false, code: 'forbidden' });
  });
});
