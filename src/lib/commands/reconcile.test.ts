// @vitest-environment node
// Rapprocher un compte de sa banque (AUDIT-PROD-03).
import { describe, expect, it } from 'vitest';
import { AccountType, type SavingsAccount } from '../../types';
import { makeAccount, makeMovement } from '../../test/factories';
import { explanationsFor, reconcile, type Explanation } from '../reconcile';
import { savedIn } from '../closingTestHelpers';
import { quickAdd, updateBalances, type CommandState } from '.';
import { explainGaps } from './reconcile';
import { applyPatch } from './testHelpers';

const TODAY = '2026-12-28';
const livret = (patch: Partial<SavingsAccount> = {}): SavingsAccount =>
  makeAccount({
    id: 'la',
    name: 'Livret A',
    type: AccountType.LIVRET_A,
    ownedAmount: 8200,
    parentalCapital: 500,
    totalAmount: 8700,
    movements: [
      makeMovement({ id: 'i', date: '2026-01-01', amount: 8000, label: 'Solde initial', tag: 'initial' }),
      makeMovement({ id: 'ip', date: '2026-01-01', amount: 500, label: 'Part', kind: 'parental', tag: 'initial' }),
      makeMovement({ id: 'm', date: '2026-10-01', amount: 200, label: 'Épargne' }),
    ],
    ...patch,
  });
const la = (s: CommandState) => s.accounts[0]!;
/** La banque affiche `owned` pour votre part, le 24 décembre. */
const read = (owned: number, from = livret()): CommandState => {
  const s: CommandState = { accounts: [from] };
  const r = updateBalances(s, {
    updates: [{ accountId: 'la', date: '2026-12-24', owned, parental: from.parentalCapital, confirm: true }],
  });
  if (!r.ok) throw new Error(r.error);
  return applyPatch(s, r.next);
};
const answer = (s: CommandState, a: Explanation, keys = reconcile(la(s), TODAY)!.gaps.map(g => g.key)) => {
  const r = explainGaps(s, { accountId: 'la', keys, answer: a, today: TODAY });
  if (!r.ok) throw new Error(r.error);
  const after = applyPatch(s, r.next);
  const back = r.undo(after);
  if ('ok' in back) throw new Error(back.error);
  return { after, undone: applyPatch(after, back), undo: r.undo, message: r.message.replace(/\s/g, ' ') };
};

describe('rapprocher un compte de sa banque', () => {
  it('solde lu égal aux mouvements : expliqué au centime, jusqu’au jour de la lecture', () => {
    expect(reconcile(la(read(8200)), TODAY)).toEqual({ until: '2026-12-24', gaps: [], total: 0 });
  });

  it('12,40 € de plus : un écart, et chaque réponse le ramène à zéro sans toucher au solde', () => {
    const s = read(8212.4);
    const state = reconcile(la(s), TODAY)!;
    expect(state).toMatchObject({ until: '2026-12-24', total: 12.4, gaps: [{ amount: 12.4, date: '2026-12-24' }] });
    expect(explanationsFor(state.gaps[0]!, false)).toEqual(['interest', 'forgotten', 'correction']);
    for (const [a, own, line] of [
      ['interest', 0, { label: 'Intérêts', kind: 'adjustment', tag: 'interest' }],
      ['forgotten', 12.4, { label: 'Versement oublié', tag: 'deposit' }],
      ['correction', 0, { kind: 'adjustment', tag: 'reading' }],
    ] as const) {
      const { after, undone } = answer(s, a);
      expect(reconcile(la(after), TODAY), a).toEqual({ until: '2026-12-24', gaps: [], total: 0 });
      expect(la(after), a).toMatchObject({ ownedAmount: 8212.4, parentalCapital: 500, totalAmount: 8712.4 });
      expect(la(after).movements.at(-1), a).toMatchObject({ amount: 12.4, ...line });
      // Seul un versement oublié est de l'épargne.
      expect(savedIn(la(after), '2026-12-01'), a).toBe(own);
      expect(undone, a).toEqual(s);
    }
  });

  it('30 € de moins : un retrait oublié ou une correction, jamais des intérêts', () => {
    const s = read(8170);
    const gap = reconcile(la(s), TODAY)!.gaps[0]!;
    expect(gap.amount).toBe(-30);
    expect(explanationsFor(gap, false)).toEqual(['forgotten', 'correction']);
    expect(explainGaps(s, { accountId: 'la', keys: [gap.key], answer: 'interest', today: TODAY })).toMatchObject({
      ok: false,
      code: 'invalid',
    });
    const { after, message } = answer(s, 'forgotten');
    expect(la(after).movements.at(-1)).toMatchObject({ label: 'Retrait oublié', type: 'OUT', amount: 30 });
    expect(message).toBe('Retrait oublié de 30,00 € noté');
  });

  it('plusieurs soldes relus : le plus récent d’abord, et une seule réponse pour tous', () => {
    const first = read(8212.4);
    const r = updateBalances(first, {
      updates: [{ accountId: 'la', date: '2026-12-27', owned: 8200, parental: 500, confirm: true }],
    });
    const s = r.ok ? applyPatch(first, r.next) : first;
    const state = reconcile(la(s), TODAY)!;
    expect(state.gaps.map(g => [g.date, g.amount])).toEqual([
      ['2026-12-27', -12.4],
      ['2026-12-24', 12.4],
    ]);
    const { after, undone, message } = answer(s, 'forgotten');
    expect(message).toBe('2 écarts notés comme versements ou retraits');
    expect(reconcile(la(after), TODAY)!.gaps).toEqual([]);
    expect(undone).toEqual(s);
  });

  it('historique qui n’explique pas le solde : les trois réponses, le solde ne bouge pas', () => {
    const s: CommandState = { accounts: [livret({ ownedAmount: 8212.4, totalAmount: 8712.4 })] };
    expect(reconcile(la(s), TODAY)!.gaps).toMatchObject([{ from: 'history', part: 'own', amount: 12.4 }]);
    for (const a of ['interest', 'forgotten', 'correction'] as const) {
      const { after, undone } = answer(s, a);
      expect(reconcile(la(after), TODAY)!.gaps, a).toEqual([]);
      expect(la(after).ownedAmount, a).toBe(8212.4);
      expect(undone, a).toEqual(s);
    }
  });

  it('part des parents : une correction seulement', () => {
    const s: CommandState = { accounts: [livret({ parentalCapital: 520, totalAmount: 8720 })] };
    const gap = reconcile(la(s), TODAY)!.gaps[0]!;
    expect(gap).toMatchObject({ part: 'parental', amount: 20 });
    expect(explanationsFor(gap, false)).toEqual(['correction']);
    const { after, undone } = answer(s, 'correction');
    expect(reconcile(la(after), TODAY)!.gaps).toEqual([]);
    expect(la(after)).toMatchObject({ ownedAmount: 8200, parentalCapital: 520 });
    expect(undone).toEqual(s);
  });

  it('« Annuler » garde ce qui a été noté depuis', () => {
    const s = read(8212.4);
    const { after, undo } = answer(s, 'interest');
    const add = quickAdd(after, { accountId: 'la', amount: 50, type: 'IN', label: 'Plus', date: TODAY, id: 'p' });
    const more = add.ok ? applyPatch(after, add.next) : after;
    const back = applyPatch(more, undo(more));
    expect(la(back).ownedAmount).toBe(8262.4);
    expect(la(back).movements.map(m => m.label)).toEqual([...la(s).movements.map(m => m.label), 'Plus']);
  });

  it('compte courant, bien, compte jamais vérifié : rien à dire ; variation d’un placement : expliquée', () => {
    expect(reconcile(livret({ type: AccountType.COMPTE_COURANT }), TODAY)).toBeNull();
    expect(reconcile(makeAccount({ id: 'v', ownedAmount: 10, totalAmount: 10 }), TODAY)).toBeNull();
    const pea = makeAccount({
      id: 'pea',
      type: AccountType.PEA,
      ownedAmount: 1100,
      totalAmount: 1100,
      totalDeposits: 1000,
      balanceCheckedAt: '2026-12-20',
      movements: [
        makeMovement({ id: 'a', date: '2026-01-01', amount: 1000, label: 'Solde initial', tag: 'initial' }),
        makeMovement({
          id: 'b',
          date: '2026-12-20',
          amount: 100,
          label: 'Valorisation (+)',
          kind: 'valuation',
          tag: 'reading',
        }),
      ],
    });
    expect(reconcile(pea, TODAY)?.gaps).toEqual([]);
  });
});
