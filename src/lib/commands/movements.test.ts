import { describe, it, expect } from 'vitest';
import { AccountType, SavingsAccount } from '../../types';
import { findCancellingGroups } from '../accountOps';
import { computeMonthSavedAmount } from '../finance';
import { depositsGap } from './accounts';
import {
  CommandState,
  quickAdd,
  linkedTransfer,
  recordNeedWithdrawal,
  deleteMovement,
  isUndoError,
  removeCancellingMovements,
  saveAccount,
  deleteAccount,
  planMovementDeletion,
} from './index';
import { applyPatch } from './testHelpers';

const state = (): CommandState => ({
  accounts: [
    {
      id: 'la',
      name: 'Livret A',
      institution: 'B',
      type: AccountType.LIVRET_A,
      totalAmount: 15200,
      ownedAmount: 8200,
      parentalCapital: 7000,
      movements: [
        { id: 'p+', date: '2025-01-01', amount: 9000, label: 'Part des parents (+)', type: 'IN', kind: 'parental' },
        { id: 'p-', date: '2025-06-01', amount: 2000, label: 'Part des parents (-)', type: 'OUT', kind: 'parental' },
        { id: 't1', date: '2026-08-26', amount: 2, label: 'Test', type: 'IN' },
        { id: 't2', date: '2026-08-26', amount: 2, label: 'Test', type: 'OUT' },
      ],
    },
    {
      id: 'av',
      name: 'Assurance vie',
      institution: 'A',
      type: AccountType.ASSURANCE_VIE,
      totalAmount: 4300,
      ownedAmount: 4300,
      parentalCapital: 0,
      totalDeposits: 4000,
      movements: [{ id: 'v1', date: '2026-09-01', amount: 300, label: 'Virement', type: 'IN', linkId: 'L' }],
    },
    {
      id: 'cc',
      name: 'Compte courant',
      institution: 'B',
      type: AccountType.COMPTE_COURANT,
      totalAmount: 1400,
      ownedAmount: 1400,
      parentalCapital: 0,
      movements: [{ id: 'v2', date: '2026-09-01', amount: 300, label: 'Virement', type: 'OUT', linkId: 'L' }],
    },
  ],
});
const ok = <T extends { ok: boolean }>(r: T) => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const acc = (s: CommandState, id: string) => s.accounts.find(a => a.id === id)!;

describe('quickAdd', () => {
  it('ajoute un versement arrondi au centime et suit les versements cumulés', () => {
    const s0 = state();
    const r = ok(
      quickAdd(s0, {
        accountId: 'av',
        amount: 100.004,
        type: 'IN',
        label: 'Virement de paie',
        date: '2026-10-01',
        id: 'x',
      }),
    );
    const s1 = applyPatch(s0, r.next);
    expect(acc(s1, 'av')).toMatchObject({ ownedAmount: 4400, totalAmount: 4400, totalDeposits: 4100 });
    expect(r.movementId).toBe('x');
    expect(r.message).toMatch(/^Virement de paie : \+100\s€ sur Assurance vie$/);
    expect(applyPatch(s1, r.undo(s1))).toEqual(s0);
  });

  it('refuse un retrait supérieur à la part propre (le capital des parents est intouchable)', () => {
    const r = quickAdd(state(), {
      accountId: 'la',
      amount: 8200.01,
      type: 'OUT',
      label: 'Retrait',
      date: '2026-10-01',
    });
    expect(r).toMatchObject({ ok: false, code: 'forbidden' });
    expect(!r.ok && r.error).toMatch(/^Retrait impossible : votre part sur Livret A n'est que de 8\s200\s€\.$/);
    // …mais autorise toute la part propre
    const all = ok(
      quickAdd(state(), { accountId: 'la', amount: 8200, type: 'OUT', label: 'Retrait', date: '2026-10-01' }),
    );
    expect(acc(applyPatch(state(), all.next), 'la')).toMatchObject({
      ownedAmount: 0,
      parentalCapital: 7000,
      totalAmount: 7000,
    });
    expect(all.message).toMatch(/^Retrait : −8\s200\s€ sur Livret A$/);
  });

  it('refuse un compte inconnu ou un montant invalide', () => {
    expect(quickAdd(state(), { accountId: 'zz', amount: 5, type: 'IN', label: 'x', date: '2026-10-01' })).toMatchObject(
      { ok: false, code: 'not-found' },
    );
    for (const amount of [0, -3, Number.NaN])
      expect(quickAdd(state(), { accountId: 'la', amount, type: 'IN', label: 'x', date: '2026-10-01' })).toMatchObject({
        ok: false,
        code: 'invalid',
      });
  });
});

describe('deleteMovement', () => {
  it("refuse de rendre la part des parents négative : leur capital restant n'est jamais effacé", () => {
    const s0 = state(); // ajout de 9 000 €, il leur reste 7 000 €
    const r = deleteMovement(s0, { accountId: 'la', movementId: 'p+' });
    expect(r).toMatchObject({ ok: false, code: 'forbidden' });
    expect(r.ok ? '' : r.error).toMatch(/la part de vos parents sur Livret A passerait à -2\s000,00\s€/);
  });

  it('un ajout des parents encore entier se supprime, et s’annule à l’identique', () => {
    const s0 = state();
    s0.accounts = s0.accounts.map(a =>
      a.id === 'la' ? { ...a, parentalCapital: 9000, totalAmount: a.ownedAmount + 9000 } : a,
    );
    const r = ok(deleteMovement(s0, { accountId: 'la', movementId: 'p+' }));
    const s1 = applyPatch(s0, r.next);
    expect(acc(s1, 'la')).toMatchObject({ parentalCapital: 0, ownedAmount: 8200, totalAmount: 8200 });
    expect(r.message).toBe('Mouvement supprimé');
    expect(applyPatch(s1, r.undo(s1))).toEqual(s0);
  });

  it('supprime les deux lignes d’un virement interne ensemble', () => {
    const s0 = state();
    const plan = planMovementDeletion(s0.accounts, 'av', 'v1');
    expect(plan).toMatchObject({ ok: true, isTransfer: true });
    const r = ok(deleteMovement(s0, { accountId: 'av', movementId: 'v1' }));
    const s1 = applyPatch(s0, r.next);
    expect(r.message).toBe('Virement supprimé (2 lignes)');
    // Le versement retiré sort aussi des versements cumulés.
    expect(acc(s1, 'av')).toMatchObject({ ownedAmount: 4000, totalAmount: 4000, totalDeposits: 3700, movements: [] });
    expect(acc(s1, 'cc')).toMatchObject({ ownedAmount: 1700, totalAmount: 1700, movements: [] });
    expect(applyPatch(s1, r.undo(s1))).toEqual(s0);
  });

  it('refuse un mouvement disparu', () => {
    expect(deleteMovement(state(), { accountId: 'la', movementId: 'nope' })).toMatchObject({
      ok: false,
      code: 'not-found',
    });
  });

  it('versement supprimé depuis le journal : versements cumulés réduits d’autant', () => {
    const s0 = state();
    const s1 = applyPatch(
      s0,
      ok(quickAdd(s0, { accountId: 'av', amount: 100, type: 'IN', label: 'Versement', date: '2026-10-01', id: 'd' }))
        .next,
    );
    expect(acc(s1, 'av').totalDeposits).toBe(4100);
    const r = ok(deleteMovement(s1, { accountId: 'av', movementId: 'd' }));
    expect(acc(applyPatch(s1, r.next), 'av')).toMatchObject({ ownedAmount: 4300, totalDeposits: 4000 });
  });

  it('refuse une suppression qui rendrait la part propre négative (solde initial déjà dépensé)', () => {
    const s0: CommandState = {
      accounts: [
        {
          id: 'l',
          name: 'LDDS',
          institution: 'B',
          type: AccountType.LDDS,
          totalAmount: 100,
          ownedAmount: 100,
          parentalCapital: 0,
          movements: [
            { id: 'i', date: '2026-01-01', amount: 5000, label: 'Solde initial', type: 'IN', tag: 'initial' },
            { id: 'o', date: '2026-02-01', amount: 4900, label: 'Retrait', type: 'OUT' },
          ],
        },
      ],
    };
    const plan = planMovementDeletion(s0.accounts, 'l', 'i');
    expect(plan).toMatchObject({ ok: false, code: 'forbidden' });
    expect(!plan.ok && plan.error).toMatch(/passerait à -4\s900,00\s€/);
    expect(deleteMovement(s0, { accountId: 'l', movementId: 'i' })).toMatchObject({ ok: false, code: 'forbidden' });
    // Le retrait, lui, se supprime.
    expect(deleteMovement(s0, { accountId: 'l', movementId: 'o' }).ok).toBe(true);
  });
});

describe('annulations hors ordre', () => {
  it('versements cumulés justes après l’annulation d’un versement plus ancien', () => {
    const s0 = state();
    const a = ok(quickAdd(s0, { accountId: 'av', amount: 100, type: 'IN', label: 'A', date: '2026-10-01', id: 'A' }));
    const s1 = applyPatch(s0, a.next);
    const s2 = applyPatch(
      s1,
      ok(quickAdd(s1, { accountId: 'av', amount: 50, type: 'IN', label: 'B', date: '2026-10-02', id: 'B' })).next,
    );
    const s3 = applyPatch(s2, a.undo(s2));
    expect(acc(s3, 'av')).toMatchObject({ ownedAmount: 4350, totalAmount: 4350, totalDeposits: 4050 });
  });

  it('refuse (sans rien changer) une annulation qui rendrait la part propre négative', () => {
    const s0 = state();
    const a = ok(quickAdd(s0, { accountId: 'cc', amount: 100, type: 'IN', label: 'A', date: '2026-10-01', id: 'A' }));
    const s1 = applyPatch(s0, a.next);
    const s2 = applyPatch(
      s1,
      ok(quickAdd(s1, { accountId: 'cc', amount: 1500, type: 'OUT', label: 'B', date: '2026-10-02', id: 'B' })).next,
    );
    expect(acc(s2, 'cc').ownedAmount).toBe(0);
    expect(applyPatch(s2, a.undo(s2))).toEqual(s2);
  });
});

describe('removeCancellingMovements', () => {
  it('retire les mouvements qui s’annulent sans toucher aux soldes, et l’annulation les remet', () => {
    const s0 = state();
    const r = ok(removeCancellingMovements(s0, findCancellingGroups(s0.accounts)));
    const s1 = applyPatch(s0, r.next);
    expect(r.message).toBe('2 mouvements supprimés (soldes inchangés)');
    expect(acc(s1, 'la')).toMatchObject({ ownedAmount: 8200, parentalCapital: 7000, totalAmount: 15200 });
    expect(acc(s1, 'la').movements?.map(m => m.id)).toEqual(['p+', 'p-']);
    expect(applyPatch(s1, r.undo(s1))).toEqual(s0);
  });
  it('refuse des mouvements qui ne s’annulent pas ou touchent la part des parents', () => {
    const s0 = state();
    const la = acc(s0, 'la');
    expect(
      removeCancellingMovements(s0, [
        { accountId: 'la', accountName: 'Livret A', date: '2026-08-26', movements: [la.movements![2]] },
      ]),
    ).toMatchObject({ ok: false, code: 'invalid' });
    expect(
      removeCancellingMovements(s0, [
        { accountId: 'la', accountName: 'Livret A', date: 'x', movements: la.movements!.slice(0, 1) },
      ]),
    ).toMatchObject({ ok: false, code: 'forbidden' });
  });
});

describe('saveAccount / deleteAccount', () => {
  const edited = (over: Partial<SavingsAccount>): SavingsAccount => ({ ...state().accounts[0], ...over });

  it('recalcule le total, trace la correction et rétablit la fiche à l’annulation', () => {
    const s0 = state();
    const r = ok(
      saveAccount(s0, {
        account: edited({ name: 'LA', ownedAmount: 8300, parentalCapital: 6900, totalAmount: 1 }),
        today: '2026-10-07',
      }),
    );
    const s1 = applyPatch(s0, r.next);
    expect(s1.accounts.map(a => a.id)).toEqual(['la', 'av', 'cc']);
    expect(acc(s1, 'la')).toMatchObject({ name: 'LA', ownedAmount: 8300, parentalCapital: 6900, totalAmount: 15200 });
    // Une correction de fiche n'est pas de l'épargne.
    expect(
      acc(s1, 'la')
        .movements?.slice(-2)
        .map(m => [m.label, m.amount, m.kind]),
    ).toEqual([
      ['Correction de solde (+)', 100, 'adjustment'],
      ['Part des parents (-)', 100, 'parental'],
    ]);
    expect(applyPatch(s1, r.undo(s1))).toEqual(s0);
  });

  // AUDIT-FIN-22, ARB-06 : corriger le chiffre n'est pas épargner.
  describe('placement : versements cumulés changés dans la fiche', () => {
    const change = (over: Partial<SavingsAccount>, depositsChange?: 'correction' | 'cash') => {
      const s0 = state();
      const r = ok(
        saveAccount(s0, {
          account: { ...acc(s0, 'av'), ...over },
          today: '2026-10-07',
          ...(depositsChange ? { depositsChange } : {}),
        }),
      );
      const s1 = applyPatch(s0, r.next);
      return {
        s0,
        s1,
        r,
        added: acc(s1, 'av')
          .movements.slice(1)
          .map(m => [m.label, m.amount, m.kind]),
      };
    };
    const saved = (s: CommandState) => computeMonthSavedAmount(s.accounts, new Date(2026, 9, 7));

    it('simple correction, par défaut : le chiffre change, aucun mouvement, aucune épargne', () => {
      for (const deposits of [4200, 3800]) {
        const { s0, s1, r, added } = change({ totalDeposits: deposits });
        expect(added).toEqual([]);
        expect(acc(s1, 'av')).toMatchObject({ totalAmount: 4300, totalDeposits: deposits });
        expect(acc(s1, 'av').balanceCheckedAt).toBeUndefined();
        expect(saved(s1)).toBe(saved(s0));
        expect(r.message).toBe('« Assurance vie » enregistré');
        expect(applyPatch(s1, r.undo(s1))).toEqual(s0);
      }
    });

    it('correction et nouveau solde ensemble : l’écart de solde est une correction, hors épargne', () => {
      const { s0, s1, added } = change({ ownedAmount: 4600, totalAmount: 4600, totalDeposits: 4200 });
      expect(added).toEqual([['Correction de solde (+)', 300, 'adjustment']]);
      expect(saved(s1)).toBe(saved(s0));
    });

    it('vrai versement ou vrai retrait : le mouvement est noté, compté, et le message le dit', () => {
      const plus = change({ ownedAmount: 4600, totalAmount: 4600, totalDeposits: 4200 }, 'cash');
      expect(plus.added).toEqual([
        ['Versement (+)', 200, undefined],
        ['Valorisation (+)', 100, 'valuation'],
      ]);
      expect(saved(plus.s1)).toBe(saved(plus.s0) + 200);
      expect(plus.r.message).toMatch(/enregistré, versement de 200,00\s€ compté dans votre épargne$/);
      const minus = change({ totalDeposits: 3800 }, 'cash');
      expect(minus.added).toEqual([
        ['Retrait (-)', 215, undefined],
        ['Valorisation (+)', 215, 'valuation'],
      ]);
      expect(minus.r.message).toMatch(/retrait de 215,00\s€ déduit de votre épargne$/);
      expect(applyPatch(minus.s1, minus.r.undo(minus.s1))).toEqual(minus.s0);
    });

    it('première saisie ou champ vidé : aucun mouvement, quel que soit le choix', () => {
      expect(change({ totalDeposits: undefined }, 'cash').added).toEqual([]);
      const s0 = state();
      const unknown: CommandState = {
        accounts: s0.accounts.map(a => (a.id === 'av' ? { ...a, totalDeposits: undefined } : a)),
      };
      const r = ok(
        saveAccount(unknown, {
          account: { ...acc(unknown, 'av'), totalDeposits: 8000 },
          today: '2026-10-07',
          depositsChange: 'cash',
        }),
      );
      expect(acc(applyPatch(unknown, r.next), 'av').movements).toHaveLength(1);
    });

    it('annulée après un versement : le versement reste', () => {
      const { s1, r } = change({ totalDeposits: 4200 });
      const s2 = applyPatch(
        s1,
        ok(quickAdd(s1, { accountId: 'av', amount: 100, type: 'IN', label: 'Versement', date: '2026-10-08' })).next,
      );
      expect(acc(applyPatch(s2, r.undo(s2)), 'av')).toMatchObject({ totalAmount: 4400, totalDeposits: 4100 });
    });

    it('écart annoncé : au centime, seulement si les versements étaient connus sur un placement', () => {
      const pea = { type: AccountType.PEA, totalDeposits: 8000 };
      expect([8200, 8000.004, 8000.01, 7900].map(v => depositsGap(pea, v))).toEqual([200, 0, 0.01, -100]);
      expect(depositsGap(pea, undefined)).toBe(0);
      expect(depositsGap({ type: AccountType.PEA }, 8000)).toBe(0);
      expect(depositsGap({ type: AccountType.LIVRET_A, totalDeposits: 8000 }, 9000)).toBe(0);
    });
  });

  it('refuse un total inférieur à la part des parents et une saisie illisible', () => {
    const s0 = state();
    expect(
      saveAccount(s0, { account: edited({ ownedAmount: -1, totalAmount: 6999 }), today: '2026-10-07' }),
    ).toMatchObject({ ok: false, code: 'invalid' });
    expect(saveAccount(s0, { account: edited({ ownedAmount: Number.NaN }), today: '2026-10-07' })).toMatchObject({
      ok: false,
      code: 'invalid',
    });
  });

  it('nouveau compte : solde initial, annulable ; part des parents négative refusée', () => {
    const s0 = state();
    const r = ok(
      saveAccount(s0, {
        account: {
          id: 'n',
          name: 'PEA',
          institution: 'B',
          type: AccountType.PEA,
          totalAmount: 0,
          ownedAmount: 500,
          parentalCapital: 0,
          movements: [],
        },
        today: '2026-10-07',
      }),
    );
    const s1 = applyPatch(s0, r.next);
    expect(acc(s1, 'n')).toMatchObject({
      totalAmount: 500,
      movements: [{ label: 'Solde initial', amount: 500, tag: 'initial' }],
    });
    expect(applyPatch(s1, r.undo(s1))).toEqual(s0);
    expect(saveAccount(s0, { account: edited({ parentalCapital: -1 }), today: '2026-10-07' })).toMatchObject({
      ok: false,
      code: 'invalid',
    });
  });

  it('un « Solde initial » supprimé ne réduit pas les versements cumulés saisis avec la fiche', () => {
    const s0: CommandState = {
      accounts: [
        {
          id: 'p',
          name: 'PEA',
          institution: 'B',
          type: AccountType.PEA,
          totalAmount: 500,
          ownedAmount: 500,
          parentalCapital: 0,
          totalDeposits: 450,
          movements: [{ id: 'i', date: '2026-01-01', amount: 500, label: 'Solde initial', type: 'IN', tag: 'initial' }],
        },
      ],
    };
    const r = ok(deleteMovement(s0, { accountId: 'p', movementId: 'i' }));
    expect(acc(applyPatch(s0, r.next), 'p')).toMatchObject({ ownedAmount: 0, totalDeposits: 450 });
  });

  it('suppression de compte : l’annulation le remet à sa place', () => {
    const s0 = state();
    const r = ok(deleteAccount(s0, { accountId: 'av', today: '2026-12-30' }));
    const s1 = applyPatch(s0, r.next);
    expect(s1.accounts.map(a => a.id)).toEqual(['la', 'cc']);
    expect(r.message).toBe('« Assurance vie » supprimé');
    expect(applyPatch(s1, r.undo(s1))).toEqual(s0);
  });

  it('n’écrit que les champs touchés sur le compte du moment : un dépôt fait pendant l’ouverture de la fiche reste intact (AUDIT-DATA-05)', () => {
    const s0 = state();
    const staleFormAccount = { ...acc(s0, 'la'), name: 'Livret A renommé' };
    const s1 = applyPatch(
      s0,
      ok(
        quickAdd(s0, {
          accountId: 'la',
          amount: 50,
          type: 'IN',
          label: 'Épargne du mois',
          date: '2026-10-06',
          id: 'dep-50',
        }),
      ).next,
    );
    expect(acc(s1, 'la').ownedAmount).toBe(8250);
    const beforeCount = acc(s1, 'la').movements.length;

    const r = ok(saveAccount(s1, { account: staleFormAccount, today: '2026-10-07', touched: new Set(['name']) }));
    const s2 = applyPatch(s1, r.next);
    expect(acc(s2, 'la')).toMatchObject({
      name: 'Livret A renommé',
      ownedAmount: 8250,
      parentalCapital: 7000,
      totalAmount: 15250,
    });
    expect(acc(s2, 'la').movements).toHaveLength(beforeCount);

    const rPar = ok(
      saveAccount(s1, {
        account: { ...staleFormAccount, parentalCapital: 6500 },
        today: '2026-10-07',
        touched: new Set(['parental']),
      }),
    );
    const s3 = applyPatch(s1, rPar.next);
    // La part des parents baisse, le total de la banque non : la différence vous revient.
    expect(acc(s3, 'la')).toMatchObject({ ownedAmount: 8750, parentalCapital: 6500, totalAmount: 15250 });
    const undone = rPar.undo(s3);
    expect(isUndoError(undone)).toBe(false);
    if (!isUndoError(undone))
      expect(acc(applyPatch(s3, undone), 'la')).toMatchObject({
        ownedAmount: 8250,
        parentalCapital: 7000,
        totalAmount: 15250,
      });

    // `touched` avec total, owned, changement de taux (rateHistory) et changement de type (PEA sans taux servi)
    const withRate: CommandState = {
      accounts: s1.accounts.map(a => (a.id === 'la' ? { ...a, interestRate: 2.4 } : a)),
    };
    const rRate = ok(
      saveAccount(withRate, {
        account: { ...acc(withRate, 'la'), interestRate: 1.7, totalAmount: 15500 },
        today: '2026-10-07',
        rateEffectiveDate: '2026-08-01',
        touched: new Set(['interestRate', 'total']),
      }),
    );
    const s4 = applyPatch(withRate, rRate.next);
    expect(acc(s4, 'la')).toMatchObject({ ownedAmount: 8500, totalAmount: 15500, interestRate: 1.7 });
    expect(acc(s4, 'la').rateHistory?.length).toBeGreaterThan(0);

    const rType = ok(
      saveAccount(s4, {
        account: {
          ...acc(s4, 'la'),
          type: AccountType.PEA,
          ownedAmount: 9000,
          interestRate: undefined,
          isTaxable: true,
          totalDeposits: 8000,
        },
        today: '2026-10-08',
        touched: new Set(['type', 'owned', 'totalDeposits']),
      }),
    );
    const s5 = applyPatch(s4, rType.next);
    expect(acc(s5, 'la')).toMatchObject({
      type: AccountType.PEA,
      ownedAmount: 9000,
      isTaxable: true,
      totalDeposits: 8000,
      rateHistory: undefined,
    });

    expect(saveAccount(s0, { account: { ...acc(s0, 'av'), totalDeposits: -10 }, today: '2026-10-07' })).toMatchObject({
      ok: false,
      code: 'invalid',
    });
  });

  it.each(['', '2026-02-31', '2026-13-01', 'hier'])(
    'refuse la date invalide « %s » dans quickAdd, linkedTransfer et recordNeedWithdrawal (AUDIT-DATA-04)',
    badDate => {
      const s0 = state();
      expect(quickAdd(s0, { accountId: 'la', amount: 100, type: 'IN', label: 'Dépôt', date: badDate })).toMatchObject({
        ok: false,
        code: 'invalid',
      });
      expect(linkedTransfer(s0, { sourceId: 'la', destId: 'cc', amount: 100, date: badDate })).toMatchObject({
        ok: false,
        code: 'invalid',
      });
      expect(
        recordNeedWithdrawal(s0, { lines: [{ accountId: 'la', amount: 100 }], destId: 'cc', date: badDate }),
      ).toMatchObject({ ok: false, code: 'invalid' });
    },
  );
});
