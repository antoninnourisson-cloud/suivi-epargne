import { DEFAULT_FISCAL_CONFIG } from '../../constants';
import { describe, it, expect } from 'vitest';
import { AccountType, type PayChecklistLine, type PayRecord, type SavingsAccount } from '../../types';
import { computeMonthSavedAmount } from '../finance';
import { round2 } from '../money';
import {
  toggleMovementAdjustment,
  CommandState,
  deletePay,
  deleteMovement,
  isUndoError,
  quickAdd,
  recordPay,
  recordRestitution,
  recordYearClosing,
  uncheckPayLine,
  updateBalances,
  updatePay,
  PAY_DEPOSIT_LABEL,
} from './index';
import { applyPatch } from './testHelpers';
import { payChecklistOf } from '../payRecords';

const ok = <T extends { ok: boolean }>(r: T) => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};

// Livret A avec une part des parents, assurance vie (versements cumulés suivis), compte courant.
const state = (pays?: PayRecord[]): CommandState => ({
  accounts: [
    {
      id: 'la',
      name: 'Livret A',
      institution: 'B',
      type: AccountType.LIVRET_A,
      totalAmount: 15200,
      ownedAmount: 8200,
      parentalCapital: 7000,
      interestRate: 2.4,
      movements: [],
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
      movements: [],
    },
    {
      id: 'pea',
      name: 'PEA',
      institution: 'C',
      type: AccountType.PEA,
      totalAmount: 1000,
      ownedAmount: 1000,
      parentalCapital: 0,
      totalDeposits: 1000,
      movements: [],
    },
  ],
  parentalRestitution: { plannedDate: '2027-01-01' },
  ...(pays ? { pays } : {}),
});
const acc = (s: CommandState, id: string) => s.accounts.find(a => a.id === id)!;

const lines: PayChecklistLine[] = [
  { key: 't:e:loyer', label: 'Revolut commun', amount: 800, kind: 'transfer' },
  { key: 't:leisure', label: 'Argent plaisir', amount: 250, kind: 'transfer' },
  { key: 's:la', label: 'Livret A', amount: 500, kind: 'saving', accountId: 'la' },
  { key: 's:av', label: 'Assurance vie', amount: 400, kind: 'saving', accountId: 'av' },
];
const newPay = { receivedOn: '2026-10-27', amount: 2512.345 };
const allDone = lines.map(l => ({ key: l.key, amount: l.amount }));

describe('mensualité du prêt étudiant', () => {
  it("jamais enregistrée dans les lignes d'une paie : elle suit le choix du moment, pas celui du jour de paie", () => {
    const loanLine: PayChecklistLine = { key: 't:loan', label: 'Prêt étudiant', amount: 310.45, kind: 'transfer' };
    const s0 = state([]);
    const r = ok(
      recordPay(s0, { pay: newPay, lines: [loanLine, ...lines], done: allDone, transferDate: '2026-10-28' }),
    );
    const s1 = applyPatch(s0, r.next);
    expect(s1.pays![0].lines).toEqual(lines);
    const undone = { ...s1, pays: s1.pays!.map(p => ({ ...p, done: {} })) };
    expect(ok(updatePay(undone, { payId: r.payId, lines: [...lines, loanLine] })).next.pays![0].lines).toEqual(lines);
  });
});

describe('épargne conseillée sans compte où la placer (LDDS à ouvrir)', () => {
  it('figée avec les lignes, gardée ensuite, recalculée avec un nouveau plan, rendue par « Annuler »', () => {
    const s0 = state([]);
    const r = ok(
      recordPay(s0, {
        pay: newPay,
        lines,
        unplaced: 700.005,
        done: [{ key: 's:la', amount: 500 }],
        transferDate: '2026-10-28',
      }),
    );
    const s1 = applyPatch(s0, r.next);
    expect(s1.pays![0].unplaced).toBe(700.01);
    // Liste figée : cocher une ligne de plus ne la change pas, même si le plan du jour diffère.
    const more = ok(
      recordPay(s1, {
        pay: { id: r.payId },
        lines,
        unplaced: 50,
        done: [{ key: 's:av', amount: 400 }],
        transferDate: '2026-10-29',
      }),
    );
    expect(more.next.pays![0].unplaced).toBe(700.01);
    expect(ok(updatePay(s1, { payId: r.payId, amount: 2600, lines: [], unplaced: 0 })).next.pays![0]).toMatchObject({
      unplaced: 700.01,
      lines,
    });
    // Rien de fait : le nouveau plan remplace l'ancien en entier.
    const idle = applyPatch(s1, ok(uncheckPayLine(s1, { payId: r.payId, key: 's:la' })).next);
    const again = ok(updatePay(idle, { payId: r.payId, lines: lines.slice(0, 3) }));
    expect(again.next.pays![0]).not.toHaveProperty('unplaced');
    const s2 = applyPatch(idle, again.next);
    expect(applyPatch(s2, again.undo(s2)).pays).toEqual(idle.pays);
    // Une autre modification faite depuis : le plan revient, elle reste.
    const s3 = { ...s2, pays: s2.pays!.map(p => ({ ...p, reviewedAt: '2026-11-02' })) };
    expect(applyPatch(s3, again.undo(s3)).pays![0]).toMatchObject({
      unplaced: 700.01,
      lines,
      reviewedAt: '2026-11-02',
    });
  });
});

describe('recordPay : enregistrer la paie et ce qui a été fait', () => {
  it("« Tout est fait comme conseillé » : la paie, les coches et un versement par ligne d'épargne, rattachés à la paie", () => {
    const s0 = state([]);
    const r = ok(
      recordPay(s0, {
        pay: newPay,
        lines,
        done: allDone,
        transferDate: '2026-10-28',
        ids: { movements: ['m1', 'm2'] },
      }),
    );
    const s1 = applyPatch(s0, r.next);
    expect(r.payId).toBe('pay-2026-11');
    expect(r.movementIds).toEqual(['m1', 'm2']);
    expect(r.message).toMatch(/^Paie enregistrée : 2 versements, 900\s€ placés$/);
    expect(s1.pays).toEqual([
      {
        id: 'pay-2026-11',
        receivedOn: '2026-10-27',
        savingsMonth: '2026-11',
        amount: 2512.35,
        lines,
        done: {
          't:e:loyer': { amount: 800, on: '2026-10-28' },
          't:leisure': { amount: 250, on: '2026-10-28' },
          's:la': { amount: 500, movementId: 'm1' },
          's:av': { amount: 400, movementId: 'm2' },
        },
      },
    ]);
    // Versements datés du jour des virements (pas de la paie), libellé habituel, payId.
    expect(acc(s1, 'la').movements).toEqual([
      { id: 'm1', date: '2026-10-28', amount: 500, label: PAY_DEPOSIT_LABEL, type: 'IN', payId: 'pay-2026-11' },
    ]);
    expect(acc(s1, 'la')).toMatchObject({ ownedAmount: 8700, parentalCapital: 7000, totalAmount: 15700 });
    expect(acc(s1, 'av')).toMatchObject({ ownedAmount: 4700, totalDeposits: 4400 });
    // Les virements de la paie (charges, plaisir) ne créent rien ; le PEA n'est pas touché.
    expect(acc(s1, 'pea')).toEqual(acc(s0, 'pea'));
    // De l'épargne réelle (pas de `kind`).
    expect(computeMonthSavedAmount(s1.accounts, new Date(2026, 9, 30))).toBe(900);
  });

  it('une seule annulation remet tout exactement (paies et soldes)', () => {
    const s0 = state([]);
    const r = ok(recordPay(s0, { pay: newPay, lines, done: allDone, transferDate: '2026-10-28' }));
    const s1 = applyPatch(s0, r.next);
    expect(applyPatch(s1, r.undo(s1))).toEqual(s0);
    // Sans liste de paies au départ (ancien état) : rendue telle quelle aussi.
    const bare = state();
    const r2 = ok(recordPay(bare, { pay: newPay, lines, done: allDone, transferDate: '2026-10-28' }));
    const b1 = applyPatch(bare, r2.next);
    expect(applyPatch(b1, r2.undo(b1))).toEqual(bare);
  });

  it("annulation après d'autres changements : la paie retirée, le reste gardé", () => {
    const other: PayRecord = {
      id: 'sep',
      receivedOn: '2026-09-26',
      savingsMonth: '2026-10',
      amount: 2400,
      lines: [],
      done: {},
    };
    const s0 = state([other]);
    const r = ok(
      recordPay(s0, {
        pay: newPay,
        lines,
        done: allDone.slice(2, 3),
        transferDate: '2026-10-28',
        ids: { movements: ['m1'] },
      }),
    );
    let s1 = applyPatch(s0, r.next);
    // Entre-temps : la paie de septembre est modifiée, un versement à la main sur le Livret A.
    s1 = applyPatch(s1, ok(updatePay(s1, { payId: 'sep', amount: 2450 })).next);
    s1 = applyPatch(
      s1,
      ok(quickAdd(s1, { accountId: 'la', amount: 20, type: 'IN', label: 'x', date: '2026-10-29', id: 'q' })).next,
    );
    const s2 = applyPatch(s1, r.undo(s1));
    expect(s2.pays).toEqual([{ ...other, amount: 2450 }]);
    expect(acc(s2, 'la').movements.map(m => m.id)).toEqual(['q']);
    expect(acc(s2, 'la').ownedAmount).toBe(8220);
  });

  describe('annuler une coche ancienne, la paie ayant changé depuis', () => {
    /** Paie enregistrée sans rien de fait, puis le Livret A coché seul. */
    const ticked = () => {
      const tick = (s: CommandState, index: number, id: string) =>
        ok(
          recordPay(s, {
            pay: { ...newPay, id: 'paie' },
            lines,
            done: allDone.slice(index, index + 1),
            transferDate: '2026-10-28',
            ids: { movements: [id] },
          }),
        );
      const s0 = state([]);
      const empty = applyPatch(
        s0,
        ok(recordPay(s0, { pay: newPay, lines, done: [], transferDate: '2026-10-28', ids: { pay: 'paie' } })).next,
      );
      const first = tick(empty, 2, 'm-la');
      return { first, s1: applyPatch(empty, first.next), tick };
    };

    it('une autre ligne cochée entre-temps reste cochée, avec son argent', () => {
      const { first, s1, tick } = ticked();
      const s2 = applyPatch(s1, tick(s1, 3, 'm-av').next);
      const s3 = applyPatch(s2, first.undo(s2));
      expect(Object.keys(s3.pays?.[0]?.done ?? {})).toEqual(['s:av']);
      expect(acc(s3, 'la')).toMatchObject({ ownedAmount: 8200, totalAmount: 15200, movements: [] });
      expect(acc(s3, 'av')).toMatchObject({ ownedAmount: 4700, totalDeposits: 4400 });
    });

    it('un montant de paie corrigé depuis est gardé', () => {
      const { first, s1 } = ticked();
      const s2 = applyPatch(s1, ok(updatePay(s1, { payId: 'paie', amount: 2600 })).next);
      const s3 = applyPatch(s2, first.undo(s2));
      expect(s3.pays?.[0]).toMatchObject({ amount: 2600, done: {} });
      expect(acc(s3, 'la').ownedAmount).toBe(8200);
    });

    it('la même ligne décochée puis recochée : la nouvelle coche ne bouge pas', () => {
      const { first, s1, tick } = ticked();
      const s2 = applyPatch(s1, ok(uncheckPayLine(s1, { payId: 'paie', key: 's:la' })).next);
      const s3 = applyPatch(s2, tick(s2, 2, 'm-bis').next);
      const s4 = applyPatch(s3, first.undo(s3));
      expect(s4.pays?.[0]?.done['s:la']?.movementId).toBe('m-bis');
      expect(acc(s4, 'la')).toMatchObject({ ownedAmount: 8700, totalAmount: 15700 });
    });

    it('la paie supprimée depuis : refusé avec une phrase, aucun solde ne bouge', () => {
      const { first, s1 } = ticked();
      const s2 = applyPatch(s1, ok(deletePay(s1, { payId: 'paie', withMovements: false })).next);
      const undone = first.undo(s2);
      expect(undone).toMatchObject({ ok: false, error: expect.stringContaining('cette paie a été supprimée depuis') });
    });
  });

  it('montants réels, compte changé et « Autre compte »', () => {
    const s0 = state([]);
    const other: PayChecklistLine = {
      key: 'a:pea',
      label: 'PEA',
      amount: 0,
      kind: 'saving',
      accountId: 'pea',
      added: true,
    };
    const r = ok(
      recordPay(s0, {
        pay: newPay,
        lines: [...lines, other],
        done: [
          { key: 's:la', amount: 450.004 },
          { key: 's:av', amount: 400, accountId: 'pea' },
          { key: 'a:pea', amount: 75 },
        ],
        transferDate: '2026-10-28',
        ids: { movements: ['m1', 'm2', 'm3'] },
      }),
    );
    const s1 = applyPatch(s0, r.next);
    expect(s1.pays![0].done).toEqual({
      's:la': { amount: 450, movementId: 'm1' },
      's:av': { amount: 400, movementId: 'm2', accountId: 'pea' },
      'a:pea': { amount: 75, movementId: 'm3' },
    });
    expect(s1.pays![0].lines.at(-1)).toEqual(other);
    expect(acc(s1, 'la').ownedAmount).toBe(8650);
    expect(acc(s1, 'av')).toEqual(acc(s0, 'av'));
    expect(acc(s1, 'pea')).toMatchObject({ ownedAmount: 1475, totalDeposits: 1475 });
    expect(acc(s1, 'pea').movements.map(m => [m.id, m.amount, m.payId])).toEqual([
      ['m2', 400, 'pay-2026-11'],
      ['m3', 75, 'pay-2026-11'],
    ]);
  });

  it('partiel, puis la suite : le plan reste figé, les lignes faites ne sont pas refaites', () => {
    const s0 = state([]);
    const first = ok(
      recordPay(s0, {
        pay: newPay,
        lines,
        done: [{ key: 's:la', amount: 500 }],
        transferDate: '2026-10-28',
        ids: { movements: ['m1'] },
      }),
    );
    expect(first.message).toMatch(/^Virement de paie : \+500\s€ sur Livret A$/);
    const s1 = applyPatch(s0, first.next);
    // Plan recalculé ailleurs (soldes changés) : ignoré, il est figé.
    const recomputed = lines.map(l => ({ ...l, amount: l.amount + 1 }));
    const second = ok(
      recordPay(s1, {
        pay: { id: 'pay-2026-11' },
        lines: recomputed,
        done: [
          { key: 's:la', amount: 500 },
          { key: 't:e:loyer', amount: 800 },
        ],
        transferDate: '2026-10-30',
      }),
    );
    const s2 = applyPatch(s1, second.next);
    expect(second.movementIds).toEqual([]);
    expect(second.message).toBe('Fait');
    expect(s2.pays![0].lines).toEqual(lines);
    expect(Object.keys(s2.pays![0].done)).toEqual(['s:la', 't:e:loyer']);
    expect(acc(s2, 'la').movements).toHaveLength(1);
    expect(s2.pays![0]).toMatchObject({ receivedOn: '2026-10-27', amount: 2512.35 });
  });

  it('rien de fait : le plan se remplace encore (règle du gel)', () => {
    const s0 = state([]);
    const s1 = applyPatch(s0, ok(recordPay(s0, { pay: newPay, lines, done: [], transferDate: '2026-10-28' })).next);
    expect(s1.pays![0]).toMatchObject({ lines, done: {} });
    const recomputed = lines.slice(2);
    const s2 = applyPatch(
      s1,
      ok(recordPay(s1, { pay: { id: 'pay-2026-11' }, lines: recomputed, done: [], transferDate: '2026-10-28' })).next,
    );
    expect(s2.pays![0].lines).toEqual(recomputed);
  });

  it('« Déjà enregistré » : coché avec son montant, sans second versement', () => {
    const s0 = state([]);
    const r = ok(
      recordPay(s0, {
        pay: newPay,
        lines,
        done: [{ key: 's:av', amount: 380, alreadyRecorded: true }],
        transferDate: '2026-10-28',
      }),
    );
    const s1 = applyPatch(s0, r.next);
    expect(r.movementIds).toEqual([]);
    expect(s1.pays![0].done).toEqual({ 's:av': { amount: 380, alreadyRecorded: true } });
    expect(s1.accounts).toEqual(s0.accounts);
  });

  it('un versement supprimé à la main décoche sa ligne : elle peut être refaite', () => {
    const s0 = state([]);
    const s1 = applyPatch(
      s0,
      ok(
        recordPay(s0, {
          pay: newPay,
          lines,
          done: [{ key: 's:la', amount: 500 }],
          transferDate: '2026-10-28',
          ids: { movements: ['m1'] },
        }),
      ).next,
    );
    const s2 = applyPatch(s1, ok(deleteMovement(s1, { accountId: 'la', movementId: 'm1' })).next);
    expect(payChecklistOf({ ...s2, config: { paydayDay: 27 } }, new Date(2026, 10, 2))?.done).toEqual({});
    const again = ok(
      recordPay(s2, {
        pay: { id: 'pay-2026-11' },
        lines,
        done: [{ key: 's:la', amount: 500 }],
        transferDate: '2026-10-29',
        ids: { movements: ['m2'] },
      }),
    );
    const s3 = applyPatch(s2, again.next);
    expect(s3.pays![0].done).toEqual({ 's:la': { amount: 500, movementId: 'm2' } });
    expect(acc(s3, 'la').ownedAmount).toBe(8700);
  });

  it("compte supprimé depuis le plan : rien n'est enregistré", () => {
    const s0 = state([]);
    const ghost: PayChecklistLine = { key: 's:ldds', label: 'LDDS', amount: 100, kind: 'saving', accountId: 'ldds' };
    const r = recordPay(s0, {
      pay: newPay,
      lines: [...lines, ghost],
      done: [
        { key: 's:la', amount: 500 },
        { key: 's:ldds', amount: 100 },
      ],
      transferDate: '2026-10-28',
    });
    expect(r).toMatchObject({ ok: false, code: 'not-found', error: expect.stringContaining("« LDDS » n'existe plus") });
    // Coché comme déjà enregistré, ou à 0 : pas de versement, donc pas de refus.
    expect(
      recordPay(s0, {
        pay: newPay,
        lines: [ghost],
        done: [{ key: 's:ldds', amount: 100, alreadyRecorded: true }],
        transferDate: '2026-10-28',
      }).ok,
    ).toBe(true);
  });

  it("le capital des parents n'est jamais touché", () => {
    const s0 = state([]);
    const s1 = applyPatch(
      s0,
      ok(recordPay(s0, { pay: newPay, lines, done: allDone, transferDate: '2026-10-28' })).next,
    );
    for (const a of s1.accounts) expect(a.parentalCapital).toBe(acc(s0, a.id).parentalCapital);
    expect(s1.parentalRestitution).toEqual(s0.parentalRestitution);
  });

  it('saisies refusées', () => {
    const s0 = state([]);
    const base = { pay: newPay, lines, done: [], transferDate: '2026-10-28' };
    expect(recordPay(s0, { ...base, pay: { ...newPay, receivedOn: '27/10' } })).toMatchObject({
      ok: false,
      code: 'invalid',
    });
    expect(recordPay(s0, { ...base, pay: { receivedOn: '2026-10-27' } })).toMatchObject({
      ok: false,
      error: 'Montant reçu invalide.',
    });
    expect(recordPay(s0, { ...base, pay: { ...newPay, amount: -1 } })).toMatchObject({ ok: false, code: 'invalid' });
    expect(recordPay(s0, { ...base, pay: { ...newPay, bonus: Number.NaN } })).toMatchObject({
      ok: false,
      error: 'Prime invalide.',
    });
    expect(recordPay(s0, { ...base, pay: { ...newPay, toSave: -5 } })).toMatchObject({
      ok: false,
      error: 'Montant à placer invalide.',
    });
    expect(recordPay(s0, { ...base, pay: { ...newPay, savingsMonth: '2026-13' } })).toMatchObject({
      ok: false,
      code: 'invalid',
    });
    expect(recordPay(s0, { ...base, transferDate: '' })).toMatchObject({
      ok: false,
      error: 'Date des virements invalide.',
    });
    expect(recordPay(s0, { ...base, done: [{ key: 'inconnue', amount: 1 }] })).toMatchObject({
      ok: false,
      error: 'Ligne de paie inconnue.',
    });
    expect(
      recordPay(s0, {
        ...base,
        done: [
          { key: 's:la', amount: 1 },
          { key: 's:la', amount: 2 },
        ],
      }),
    ).toMatchObject({ ok: false, code: 'invalid' });
    expect(recordPay(s0, { ...base, lines: [lines[2], lines[2]] })).toMatchObject({ ok: false, code: 'invalid' });
    expect(recordPay(s0, { ...base, done: [{ key: 's:la', amount: -3 }] })).toMatchObject({
      ok: false,
      error: 'Montant invalide pour « Livret A ».',
    });
    expect(recordPay(s0, { ...base, pay: { id: 'disparue' } })).toMatchObject({ ok: false, code: 'not-found' });
  });

  it("mois d'épargne : règle du 15, choix à la main, 27 décembre → janvier", () => {
    const s0 = state([]);
    const dec = ok(
      recordPay(s0, {
        pay: { receivedOn: '2026-12-27', amount: 2500 },
        lines: [],
        done: [],
        transferDate: '2026-12-28',
      }),
    );
    expect(applyPatch(s0, dec.next).pays![0]).toMatchObject({ id: 'pay-2027-01', savingsMonth: '2027-01' });
    const early = ok(
      recordPay(s0, {
        pay: { receivedOn: '2026-11-03', amount: 2500 },
        lines: [],
        done: [],
        transferDate: '2026-11-03',
      }),
    );
    expect(applyPatch(s0, early.next).pays![0].savingsMonth).toBe('2026-11');
    const chosen = ok(
      recordPay(s0, {
        pay: { receivedOn: '2026-11-14', savingsMonth: '2026-12', amount: 2500 },
        lines: [],
        done: [],
        transferDate: '2026-11-14',
      }),
    );
    const s1 = applyPatch(s0, chosen.next);
    expect(s1.pays![0]).toMatchObject({ id: 'pay-2026-12', savingsMonth: '2026-12' });
    // Le choix reste quand on complète la paie sans changer sa date.
    const s2 = applyPatch(
      s1,
      ok(recordPay(s1, { pay: { id: 'pay-2026-12', amount: 2600 }, lines: [], done: [], transferDate: '2026-11-20' }))
        .next,
    );
    expect(s2.pays![0]).toMatchObject({ savingsMonth: '2026-12', amount: 2600 });
  });

  it('versement en plus (deuxième paie du mois) : son propre identifiant, prime et fiche gardées', () => {
    const regular: PayRecord = {
      id: 'pay-2026-11',
      receivedOn: '2026-10-27',
      savingsMonth: '2026-11',
      amount: 2500,
      lines: [],
      done: {},
    };
    const s0 = state([regular]);
    const extraLines: PayChecklistLine[] = [
      { key: 's:la', label: 'Livret A', amount: 300, kind: 'saving', accountId: 'la' },
    ];
    const r = ok(
      recordPay(s0, {
        pay: { receivedOn: '2026-11-05', amount: 300, kind: 'extra', payslipId: 'f9' },
        lines: extraLines,
        done: [{ key: 's:la', amount: 300 }],
        transferDate: '2026-11-05',
        ids: { movements: ['x'] },
      }),
    );
    const s1 = applyPatch(s0, r.next);
    expect(s1.pays).toEqual([
      regular,
      {
        id: 'pay-2026-11-2',
        receivedOn: '2026-11-05',
        savingsMonth: '2026-11',
        amount: 300,
        kind: 'extra',
        payslipId: 'f9',
        lines: extraLines,
        done: { 's:la': { amount: 300, movementId: 'x' } },
      },
    ]);
    expect(acc(s1, 'la').movements[0].payId).toBe('pay-2026-11-2');
  });

  it('argent reçu en plus : sa nature est gardée et nomme le versement (Journal) ; un remboursement sans ligne s’enregistre', () => {
    const regular: PayRecord = {
      id: 'pay-2026-11',
      receivedOn: '2026-10-27',
      savingsMonth: '2026-11',
      amount: 2500,
      lines: [],
      done: {},
    };
    const s0 = state([regular]);
    const giftLines: PayChecklistLine[] = [
      { key: 's:la', label: 'Livret A', amount: 150, kind: 'saving', accountId: 'la' },
    ];
    const gift = ok(
      recordPay(s0, {
        pay: { receivedOn: '2026-11-02', amount: 150, kind: 'extra', nature: 'gift' },
        lines: giftLines,
        done: [{ key: 's:la', amount: 150 }],
        transferDate: '2026-11-02',
        ids: { movements: ['g'] },
      }),
    );
    const s1 = applyPatch(s0, gift.next);
    expect(s1.pays![1]).toMatchObject({ kind: 'extra', nature: 'gift', amount: 150 });
    expect(acc(s1, 'la').movements[0]).toMatchObject({ label: 'Cadeau reçu', amount: 150 });
    expect(gift.message).toMatch(/^Cadeau reçu : \+150/);
    // Modifier sans redonner la nature : elle reste.
    const s2 = applyPatch(
      s1,
      ok(recordPay(s1, { pay: { id: s1.pays![1].id, amount: 160 }, lines: [], done: [], transferDate: '2026-11-02' }))
        .next,
    );
    expect(s2.pays![1]).toMatchObject({ nature: 'gift', amount: 160 });
    // Remboursement : rien à placer, rien à cocher.
    const refund = ok(
      recordPay(s0, {
        pay: { receivedOn: '2026-11-03', amount: 40, kind: 'extra', nature: 'refund' },
        lines: [],
        done: [],
        transferDate: '2026-11-03',
      }),
    );
    expect(refund.message).toBe('Argent reçu enregistré');
    expect(refund.movementIds).toEqual([]);
    expect(applyPatch(s0, refund.next).pays![1]).toMatchObject({
      kind: 'extra',
      nature: 'refund',
      lines: [],
      done: {},
    });
    // Une paie n'a pas de nature ; une nature illisible est refusée.
    expect(
      'nature' in
        applyPatch(
          s0,
          ok(
            recordPay(s0, {
              pay: { id: 'pay-2026-11', nature: 'gift' },
              lines: [],
              done: [],
              transferDate: '2026-11-03',
            }),
          ).next,
        ).pays![0],
    ).toBe(false);
    expect(
      recordPay(s0, {
        pay: { receivedOn: '2026-11-03', amount: 40, kind: 'extra', nature: 'loto' as never },
        lines: [],
        done: [],
        transferDate: '2026-11-03',
      }),
    ).toMatchObject({ ok: false });
  });

  it("prime et « à placer » saisis, champs inconnus d'une paie gardés", () => {
    const existing = {
      id: 'p',
      receivedOn: '2026-10-27',
      savingsMonth: '2026-11',
      amount: 2500,
      lines: [],
      done: {},
      reviewedAt: '2026-10-28',
      futur: 1,
    } as PayRecord;
    const s0 = state([existing]);
    const s1 = applyPatch(
      s0,
      ok(
        recordPay(s0, {
          pay: { id: 'p', amount: 3000, bonus: 500, toSave: 900.456 },
          lines,
          done: [],
          transferDate: '2026-10-28',
        }),
      ).next,
    );
    expect(s1.pays![0]).toEqual({ ...existing, amount: 3000, bonus: 500, toSave: 900.46, lines });
  });
});

describe('uncheckPayLine : décocher une ligne', () => {
  const recorded = () => {
    const s0 = state([]);
    return applyPatch(
      s0,
      ok(
        recordPay(s0, {
          pay: newPay,
          lines,
          done: allDone,
          transferDate: '2026-10-28',
          ids: { movements: ['m1', 'm2'] },
        }),
      ).next,
    );
  };

  it('le versement est retiré (solde et versements cumulés), annulation exacte', () => {
    const s1 = recorded();
    const r = ok(uncheckPayLine(s1, { payId: 'pay-2026-11', key: 's:av' }));
    const s2 = applyPatch(s1, r.next);
    expect(r.message).toBe('Versement annulé');
    expect(acc(s2, 'av')).toMatchObject({ ownedAmount: 4300, totalDeposits: 4000, movements: [] });
    expect(s2.pays![0].done['s:av']).toBeUndefined();
    expect(applyPatch(s2, r.undo(s2))).toEqual(s1);
  });

  it('virement de la paie ou versement déjà supprimé : seule la coche part', () => {
    const s1 = recorded();
    const t = ok(uncheckPayLine(s1, { payId: 'pay-2026-11', key: 't:leisure' }));
    expect(t.next.accounts).toBeUndefined();
    const s2 = applyPatch(s1, ok(deleteMovement(s1, { accountId: 'la', movementId: 'm1' })).next);
    const gone = ok(uncheckPayLine(s2, { payId: 'pay-2026-11', key: 's:la' }));
    expect(gone.message).toBe('Ligne décochée');
    expect(gone.next.accounts).toBeUndefined();
    expect(uncheckPayLine(s2, { payId: 'pay-2026-11', key: 'absente' })).toMatchObject({
      ok: false,
      code: 'not-found',
    });
  });

  it('refusé si un retrait fait depuis dépend du versement (part propre négative)', () => {
    const s1 = recorded();
    const s2 = applyPatch(
      s1,
      ok(quickAdd(s1, { accountId: 'av', amount: 4700, type: 'OUT', label: 'Retrait', date: '2026-10-29' })).next,
    );
    expect(uncheckPayLine(s2, { payId: 'pay-2026-11', key: 's:av' })).toMatchObject({ ok: false, code: 'forbidden' });
  });
});

describe('updatePay : modifier la paie', () => {
  const pay: PayRecord = {
    id: 'p',
    receivedOn: '2026-10-27',
    savingsMonth: '2026-11',
    amount: 2500,
    bonus: 200,
    toSave: 800,
    lines,
    done: {},
  };

  it('montant, date (mois recalculé), « à placer » et prime ; annulation exacte', () => {
    const s0 = state([pay]);
    const r = ok(updatePay(s0, { payId: 'p', amount: 2600.004, receivedOn: '2026-11-03', toSave: null, bonus: 0 }));
    const s1 = applyPatch(s0, r.next);
    expect(s1.pays![0]).toEqual({
      id: 'p',
      receivedOn: '2026-11-03',
      savingsMonth: '2026-11',
      amount: 2600,
      lines,
      done: {},
    });
    expect(r.message).toBe('Paie modifiée');
    expect(applyPatch(s1, r.undo(s1))).toEqual(s0);
    const s2 = applyPatch(s0, ok(updatePay(s0, { payId: 'p', receivedOn: '2026-10-10' })).next);
    expect(s2.pays![0].savingsMonth).toBe('2026-10');
  });

  it("un mois choisi à la main reste ; un mois donné l'emporte", () => {
    const s0 = state([{ ...pay, receivedOn: '2026-11-14', savingsMonth: '2026-12' }]);
    expect(applyPatch(s0, ok(updatePay(s0, { payId: 'p', receivedOn: '2026-11-13' })).next).pays![0].savingsMonth).toBe(
      '2026-12',
    );
    expect(applyPatch(s0, ok(updatePay(s0, { payId: 'p', savingsMonth: '2026-11' })).next).pays![0].savingsMonth).toBe(
      '2026-11',
    );
  });

  it("nouveau plan seulement si rien n'est fait ; les versements suivent la paie (payId)", () => {
    const s0 = state([pay]);
    const fresh = lines.slice(0, 1);
    expect(applyPatch(s0, ok(updatePay(s0, { payId: 'p', lines: fresh })).next).pays![0].lines).toEqual(fresh);
    const s1 = applyPatch(
      s0,
      ok(
        recordPay(s0, {
          pay: { id: 'p' },
          lines,
          done: [{ key: 's:la', amount: 500 }],
          transferDate: '2026-10-28',
          ids: { movements: ['m1'] },
        }),
      ).next,
    );
    const s2 = applyPatch(s1, ok(updatePay(s1, { payId: 'p', lines: fresh, receivedOn: '2026-11-02' })).next);
    expect(s2.pays![0].lines).toEqual(lines);
    expect(s2.accounts).toBe(s1.accounts);
  });

  it('saisies refusées', () => {
    const s0 = state([pay]);
    expect(updatePay(s0, { payId: 'x' })).toMatchObject({ ok: false, code: 'not-found' });
    expect(updatePay(s0, { payId: 'p', amount: -1 })).toMatchObject({ ok: false, code: 'invalid' });
    expect(updatePay(s0, { payId: 'p', receivedOn: 'demain' })).toMatchObject({ ok: false, code: 'invalid' });
    expect(updatePay(s0, { payId: 'p', savingsMonth: '11-2026' })).toMatchObject({ ok: false, code: 'invalid' });
    expect(updatePay(s0, { payId: 'p', toSave: Number.POSITIVE_INFINITY })).toMatchObject({
      ok: false,
      code: 'invalid',
    });
    expect(updatePay(s0, { payId: 'p', bonus: -2 })).toMatchObject({ ok: false, error: 'Prime invalide.' });
  });
});

describe('deletePay : supprimer la paie', () => {
  const recorded = () => {
    const other: PayRecord = {
      id: 'sep',
      receivedOn: '2026-09-26',
      savingsMonth: '2026-10',
      amount: 2400,
      lines: [],
      done: {},
    };
    const s0 = state([other]);
    return applyPatch(
      s0,
      ok(
        recordPay(s0, {
          pay: newPay,
          lines,
          done: allDone,
          transferDate: '2026-10-28',
          ids: { movements: ['m1', 'm2'] },
        }),
      ).next,
    );
  };

  it('avec ses versements : tout part, une seule annulation remet tout', () => {
    const s1 = recorded();
    const r = ok(deletePay(s1, { payId: 'pay-2026-11', withMovements: true }));
    const s2 = applyPatch(s1, r.next);
    expect(r.removed).toBe(2);
    expect(r.message).toBe('Paie supprimée, avec ses 2 versements');
    expect(s2.pays!.map(p => p.id)).toEqual(['sep']);
    expect(acc(s2, 'la')).toMatchObject({ ownedAmount: 8200, parentalCapital: 7000, movements: [] });
    expect(acc(s2, 'av')).toMatchObject({ ownedAmount: 4300, totalDeposits: 4000, movements: [] });
    expect(applyPatch(s2, r.undo(s2))).toEqual(s1);
  });

  it('sans ses versements : ils restent, détachés de la paie disparue ; annulation exacte', () => {
    const s1 = recorded();
    const r = ok(deletePay(s1, { payId: 'pay-2026-11', withMovements: false }));
    const s2 = applyPatch(s1, r.next);
    expect(r.message).toBe('Paie supprimée');
    expect(acc(s2, 'la')).toMatchObject({ ownedAmount: 8700 });
    expect(acc(s2, 'la').movements[0]).toEqual({
      id: 'm1',
      date: '2026-10-28',
      amount: 500,
      label: PAY_DEPOSIT_LABEL,
      type: 'IN',
    });
    expect(applyPatch(s2, r.undo(s2))).toEqual(s1);
  });

  it('versement marqué « Pas de l’épargne » entre-temps : les versements cumulés reviennent quand même (AUDIT-FIN-12)', () => {
    const s1 = recorded();
    expect(acc(s1, 'av').totalDeposits).toBe(4400);
    const marked: CommandState = { ...s1, accounts: toggleMovementAdjustment(s1.accounts, 'av', 'm2') };
    const s2 = applyPatch(marked, ok(deletePay(marked, { payId: 'pay-2026-11', withMovements: true })).next);
    expect(acc(s2, 'av')).toMatchObject({ ownedAmount: 4300, totalDeposits: 4000, movements: [] });
  });

  it("un versement déjà supprimé à la main est ignoré ; paie sans versement : rien d'autre ne bouge", () => {
    const s1 = recorded();
    const s2 = applyPatch(s1, ok(deleteMovement(s1, { accountId: 'la', movementId: 'm1' })).next);
    const r = ok(deletePay(s2, { payId: 'pay-2026-11', withMovements: true }));
    expect(r.removed).toBe(1);
    expect(r.message).toBe('Paie supprimée, avec son versement');
    const plain = ok(deletePay(s2, { payId: 'sep', withMovements: true }));
    expect(plain.next.accounts).toBeUndefined();
    expect(deletePay(s2, { payId: 'absente', withMovements: true })).toMatchObject({ ok: false, code: 'not-found' });
  });

  it("refusé si un retrait fait depuis dépend d'un de ses versements", () => {
    const s1 = recorded();
    const s2 = applyPatch(
      s1,
      ok(quickAdd(s1, { accountId: 'av', amount: 4700, type: 'OUT', label: 'Retrait', date: '2026-10-29' })).next,
    );
    expect(deletePay(s2, { payId: 'pay-2026-11', withMovements: true })).toMatchObject({
      ok: false,
      code: 'forbidden',
    });
    // Sans les versements, rien ne s'y oppose.
    expect(deletePay(s2, { payId: 'pay-2026-11', withMovements: false }).ok).toBe(true);
  });

  it('les comptes passés ne sont pas modifiés par la commande', () => {
    const s1 = recorded();
    const frozen = JSON.stringify(s1);
    deletePay(s1, { payId: 'pay-2026-11', withMovements: true });
    deletePay(s1, { payId: 'pay-2026-11', withMovements: false });
    expect(JSON.stringify(s1)).toBe(frozen);
    const sample: SavingsAccount = acc(s1, 'la');
    expect(sample.movements).toHaveLength(1);
  });
});

describe('compte courant de la paie : solde lu, puis ce qui y reste après « Tout est fait »', () => {
  const current = (over: Partial<SavingsAccount> = {}): SavingsAccount => ({
    id: 'cc',
    name: 'Compte courant',
    institution: 'B',
    type: AccountType.COMPTE_COURANT,
    totalAmount: 430,
    ownedAmount: 430,
    parentalCapital: 0,
    movements: [],
    balanceCheckedAt: '2026-10-20',
    ...over,
  });
  const withCurrent = (over: Partial<SavingsAccount> = {}, pays: PayRecord[] = []): CommandState => {
    const s = state(pays);
    return { ...s, accounts: [...s.accounts, current(over)] };
  };
  // Paie de 2 000 €, 30 € restaient : 2 030 € à répartir. Les abonnements (carte) et le plaisir restent sur le compte.
  const planLines: PayChecklistLine[] = [
    { key: 't:e:loyer', label: 'Loyer', amount: 800, kind: 'transfer' },
    { key: 't:subscriptions', label: 'Abonnements (Carte)', amount: 40, kind: 'transfer' },
    { key: 's:la', label: 'Livret A', amount: 500, kind: 'saving', accountId: 'la' },
    { key: 't:projects', label: 'Épargne projets', amount: 100, kind: 'transfer' },
    { key: 't:leisure', label: 'Argent plaisir', amount: 590, kind: 'transfer' },
  ];
  const all = planLines.map(l => ({ key: l.key, amount: l.amount }));
  const balance = { seen: 2030.004, before: 30.001, source: 'typed' as const };
  const pay = { receivedOn: '2026-10-27', amount: 2000, balance };

  it('le solde lu est gardé avec la paie (arrondi au centime) ; « Tout est fait » note ce qui reste : plaisir + abonnements', () => {
    const s0 = withCurrent();
    const r = ok(
      recordPay(s0, {
        pay,
        lines: planLines,
        done: all,
        transferDate: '2026-10-28',
        currentAccountId: 'cc',
        ids: { movements: ['m1'] },
      }),
    );
    const s1 = applyPatch(s0, r.next);
    expect(s1.pays![0].balance).toEqual({ seen: 2030, before: 30, source: 'typed' });
    // 30 + 2 000 − (800 + 500 + 100) = 630 € (590 € de plaisir + 40 € d'abonnements par carte).
    expect(acc(s1, 'cc')).toMatchObject({
      ownedAmount: 630,
      totalAmount: 630,
      parentalCapital: 0,
      balanceCheckedAt: '2026-10-28',
    });
    expect(acc(s1, 'cc').movements).toHaveLength(1);
    expect(acc(s1, 'cc').movements[0]).toMatchObject({ date: '2026-10-28', amount: 200, type: 'IN' });
    expect(r.message).toMatch(/· Compte courant : 630\s€$/);
    // Une seule annulation : paie, versement ET constat du compte courant (date comprise).
    expect(applyPatch(s1, r.undo(s1))).toEqual(s0);
    // Jamais constaté auparavant : l'annulation retire aussi la date.
    const n0 = withCurrent({ balanceCheckedAt: undefined });
    const rn = ok(
      recordPay(n0, { pay, lines: planLines, done: all, transferDate: '2026-10-28', currentAccountId: 'cc' }),
    );
    const n1 = applyPatch(n0, rn.next);
    const back = applyPatch(n1, rn.undo(n1));
    expect(acc(back, 'cc').balanceCheckedAt).toBeUndefined();
    expect(acc(back, 'cc')).toMatchObject({ ownedAmount: 430, movements: [] });
  });

  it('frais remboursés avec la paie : hors du salaire, ils restent sur le compte courant ; gardés si on complète la paie, retirables', () => {
    const s0 = withCurrent();
    // 2 087 € arrivés : 2 000 € de salaire et 87 € de frais ; 30 € restaient avant.
    const withRefund = {
      ...pay,
      balance: { seen: 2117, before: 30, source: 'typed' as const },
      reimbursed: 87,
      advanceIds: ['train'],
    };
    const r = ok(
      recordPay(s0, {
        pay: withRefund,
        lines: planLines,
        done: all,
        transferDate: '2026-10-28',
        currentAccountId: 'cc',
      }),
    );
    const s1 = applyPatch(s0, r.next);
    expect(s1.pays![0]).toMatchObject({ amount: 2000, reimbursed: 87, advanceIds: ['train'] });
    expect(acc(s1, 'cc').ownedAmount).toBe(717);
    expect(applyPatch(s1, r.undo(s1))).toEqual(s0);
    const again = applyPatch(
      s1,
      ok(recordPay(s1, { pay: { id: r.payId }, lines: planLines, done: [], transferDate: '2026-10-28' })).next,
    );
    expect(again.pays![0]).toMatchObject({ reimbursed: 87, advanceIds: ['train'] });
    const removed = applyPatch(
      s1,
      ok(
        recordPay(s1, {
          pay: { id: r.payId, reimbursed: 0, advanceIds: [] },
          lines: planLines,
          done: [],
          transferDate: '2026-10-28',
        }),
      ).next,
    );
    expect(removed.pays![0]).not.toHaveProperty('reimbursed');
    expect(removed.pays![0]).not.toHaveProperty('advanceIds');
    expect(
      recordPay(s0, { pay: { ...pay, reimbursed: -1 }, lines: planLines, done: all, transferDate: '2026-10-28' }).ok,
    ).toBe(false);
  });

  it('solde déjà juste : seul le constat est daté (aucun mouvement), annulé aussi', () => {
    const s0 = withCurrent({ totalAmount: 630, ownedAmount: 630 });
    const r = ok(
      recordPay(s0, { pay, lines: planLines, done: all, transferDate: '2026-10-28', currentAccountId: 'cc' }),
    );
    const s1 = applyPatch(s0, r.next);
    expect(acc(s1, 'cc')).toMatchObject({ ownedAmount: 630, balanceCheckedAt: '2026-10-28', movements: [] });
    expect(applyPatch(s1, r.undo(s1))).toEqual(s0);
  });

  it('pas de constat : solde inconnu, sans compte courant demandé, découvert après la paie ou versement en plus', () => {
    const s0 = withCurrent();
    const unknown = ok(
      recordPay(s0, {
        pay: { ...pay, balance: { before: 12, seen: 5, source: 'unknown' } },
        lines: planLines,
        done: all,
        transferDate: '2026-10-28',
        currentAccountId: 'cc',
      }),
    );
    expect(acc(applyPatch(s0, unknown.next), 'cc')).toEqual(acc(s0, 'cc'));
    // « Je ne sais pas » : seule la source est gardée.
    expect(applyPatch(s0, unknown.next).pays![0].balance).toEqual({ before: 0, source: 'unknown' });
    const noAccount = ok(recordPay(s0, { pay, lines: planLines, done: all, transferDate: '2026-10-28' }));
    expect(acc(applyPatch(s0, noAccount.next), 'cc')).toEqual(acc(s0, 'cc'));
    const overdraft = ok(
      recordPay(s0, {
        pay: { ...pay, balance: { seen: 1300, before: -700, source: 'typed' } },
        lines: planLines,
        done: all,
        transferDate: '2026-10-28',
        currentAccountId: 'cc',
      }),
    );
    expect(acc(applyPatch(s0, overdraft.next), 'cc')).toEqual(acc(s0, 'cc'));
    const extra = ok(
      recordPay(s0, {
        pay: { ...pay, kind: 'extra' },
        lines: planLines.slice(2, 3),
        done: [all[2]],
        transferDate: '2026-10-28',
        currentAccountId: 'cc',
      }),
    );
    const e1 = applyPatch(s0, extra.next);
    expect(e1.pays![0].balance).toBeUndefined();
    expect(acc(e1, 'cc')).toEqual(acc(s0, 'cc'));
  });

  it('enregistrement partiel : les lignes non cochées ne sont pas comptées comme sorties', () => {
    const s0 = withCurrent();
    const r = ok(
      recordPay(s0, { pay, lines: planLines, done: [all[0]], transferDate: '2026-10-28', currentAccountId: 'cc' }),
    );
    // 30 + 2 000 − 800 : le reste n'est pas encore viré.
    expect(acc(applyPatch(s0, r.next), 'cc').ownedAmount).toBe(1230);
  });

  it('solde illisible refusé ; une paie modifiée garde son solde, « avant la paie » suit le montant si le solde le comprenait', () => {
    const s0 = withCurrent();
    expect(
      recordPay(s0, {
        pay: { ...pay, balance: { before: Number.NaN, source: 'typed' } },
        lines: planLines,
        done: [],
        transferDate: '2026-10-28',
      }),
    ).toMatchObject({ ok: false, error: 'Solde du compte courant invalide.' });
    expect(
      recordPay(s0, {
        pay: { ...pay, balance: { before: 1, source: 'deviné' as never } },
        lines: planLines,
        done: [],
        transferDate: '2026-10-28',
      }),
    ).toMatchObject({ ok: false });
    const s1 = applyPatch(s0, ok(recordPay(s0, { pay, lines: planLines, done: [], transferDate: '2026-10-28' })).next);
    // Montant corrigé (fiche de paie) : 2 030 € lus, 1 990 € de paie, donc 40 € restaient.
    const s2 = applyPatch(s1, ok(updatePay(s1, { payId: 'pay-2026-11', amount: 1990 })).next);
    expect(s2.pays![0].balance).toEqual({ seen: 2030, before: 40, source: 'typed' });
    // Même chose par le rituel (recordPay sans solde) ; un solde lu sans la paie ne bouge pas.
    const s3 = applyPatch(
      s1,
      ok(
        recordPay(s1, {
          pay: { id: 'pay-2026-11', amount: 1980 },
          lines: planLines,
          done: [],
          transferDate: '2026-10-28',
        }),
      ).next,
    );
    expect(s3.pays![0].balance).toEqual({ seen: 2030, before: 50, source: 'typed' });
    const apart = applyPatch(
      s1,
      ok(updatePay(s1, { payId: 'pay-2026-11', balance: { seen: 30, before: 30, source: 'typed' } })).next,
    );
    expect(
      applyPatch(apart, ok(updatePay(apart, { payId: 'pay-2026-11', amount: 1990 })).next).pays![0].balance,
    ).toEqual({ seen: 30, before: 30, source: 'typed' });
    expect('balance' in applyPatch(s1, ok(updatePay(s1, { payId: 'pay-2026-11', balance: null })).next).pays![0]).toBe(
      false,
    );
    expect(
      updatePay(s1, { payId: 'pay-2026-11', balance: { before: Number.POSITIVE_INFINITY, source: 'typed' } }),
    ).toMatchObject({ ok: false, code: 'invalid' });
  });

  it('frais remboursés : le montant corrigé garde ce qui restait vraiment avant la paie (AUDIT-FIN-24)', () => {
    const s0 = withCurrent();
    // 2 040 € arrivés, dont 40 € de frais ; 2 440 € lus, donc 400 € restaient.
    const refunded = { ...pay, reimbursed: 40, balance: { seen: 2440, before: 400, source: 'typed' as const } };
    const s1 = applyPatch(
      s0,
      ok(recordPay(s0, { pay: refunded, lines: planLines, done: [], transferDate: '2026-10-28' })).next,
    );
    const by = [
      updatePay(s1, { payId: 'pay-2026-11', amount: 1990 }),
      recordPay(s1, {
        pay: { id: 'pay-2026-11', amount: 1990 },
        lines: planLines,
        done: [],
        transferDate: '2026-10-28',
      }),
    ];
    for (const r of by)
      expect(applyPatch(s1, ok<typeof r>(r).next).pays![0].balance).toEqual({
        seen: 2440,
        before: 410,
        source: 'typed',
      });
  });

  it('prélèvements déjà passés : rendus à « avant la paie », ils manquent bien au compte après « Tout est fait » (AUDIT-FIN-34)', () => {
    const s0 = withCurrent();
    // 30 € restaient, 2 000 € de paie, 310,45 € déjà prélevés : 1 719,55 € lus.
    const debited = {
      ...pay,
      balance: { seen: 1719.55, before: 30, source: 'typed' as const, withPay: true, debited: 310.45 },
    };
    const r = ok(
      recordPay(s0, { pay: debited, lines: planLines, done: all, transferDate: '2026-10-28', currentAccountId: 'cc' }),
    );
    const s1 = applyPatch(s0, r.next);
    expect(s1.pays![0].balance).toEqual(debited.balance);
    // 1 719,55 − (800 + 500 + 100) : le solde lu, moins les virements faits.
    expect(acc(s1, 'cc').ownedAmount).toBe(319.55);
    expect(applyPatch(s1, r.undo(s1))).toEqual(s0);
    expect(
      recordPay(s0, {
        pay: { ...pay, balance: { ...debited.balance, debited: Number.NaN } },
        lines: planLines,
        done: [],
        transferDate: '2026-10-28',
      }),
    ).toMatchObject({ ok: false, code: 'invalid' });
  });

  it('chaque coche garde le jour du virement, et son instant (AUDIT-FIN-18)', () => {
    const s0 = withCurrent({ balanceCheckedAt: '2026-10-28' }),
      tickedAt = '2026-10-28T18:00:00.000Z';
    const s1 = applyPatch(
      s0,
      ok(
        recordPay(s0, {
          pay,
          lines: planLines,
          done: [all[0], all[2]],
          transferDate: '2026-10-28',
          tickedAt,
          ids: { movements: ['m1'] },
        }),
      ).next,
    );
    expect(s1.pays![0].done).toEqual({
      't:e:loyer': { amount: 800, on: '2026-10-28', at: tickedAt },
      's:la': { amount: 500, movementId: 'm1', at: tickedAt },
    });
    // Versement saisi ailleurs : sa date est celle de son mouvement, pas celle de la coche.
    const elsewhere = ok(
      recordPay(s0, {
        pay,
        lines: planLines,
        done: [{ ...all[2], alreadyRecorded: true }],
        transferDate: '2026-10-28',
        tickedAt,
      }),
    );
    expect(applyPatch(s0, elsewhere.next).pays![0].done).toEqual({
      's:la': { amount: 500, alreadyRecorded: true, at: tickedAt },
    });
  });

  it("ancienne paie sans solde : rien n'est ajouté", () => {
    const old: PayRecord = {
      id: 'p',
      receivedOn: '2026-10-27',
      savingsMonth: '2026-11',
      amount: 2500,
      lines: [],
      done: {},
    };
    const s0 = withCurrent({}, [old]);
    expect('balance' in applyPatch(s0, ok(updatePay(s0, { payId: 'p', amount: 2400 })).next).pays![0]).toBe(false);
    expect(
      'balance' in
        applyPatch(s0, ok(recordPay(s0, { pay: { id: 'p' }, lines: [], done: [], transferDate: '2026-10-28' })).next)
          .pays![0],
    ).toBe(false);
  });

  it('décocher puis recocher après « Tout est fait » garde le même patrimoine, et supprimer la paie rend les soldes d’avant (AUDIT-FIN-20)', () => {
    const s0 = withCurrent();
    const r = ok(
      recordPay(s0, {
        pay,
        lines: planLines,
        done: all,
        transferDate: '2026-10-28',
        currentAccountId: 'cc',
        ids: { movements: ['m1'] },
      }),
    );
    const s1 = applyPatch(s0, r.next);
    const totalOwn = (st: CommandState) => st.accounts.reduce((t, a) => t + a.ownedAmount, 0);
    // Livret A +500 (8700), CC 630 (était 430) : total = 8700 + 4300 + 1000 + 630 = 14630.
    expect(totalOwn(s1)).toBe(14630);

    // Décocher Livret A (500 €) : Livret A redescend à 8 200 €, le compte courant remonte à 1 130 €.
    const unc = ok(uncheckPayLine(s1, { payId: r.payId, key: 's:la' }));
    const s2 = applyPatch(s1, unc.next);
    expect(acc(s2, 'la').ownedAmount).toBe(8200);
    expect(acc(s2, 'cc').ownedAmount).toBe(1130);
    expect(totalOwn(s2)).toBe(14630);

    // Recocher Livret A (500 €) : retour exact à 8 700 € et 630 €, même total.
    const rec = ok(
      recordPay(s2, {
        pay: { id: r.payId },
        lines: planLines,
        done: [{ key: 's:la', amount: 500 }],
        transferDate: '2026-10-28',
        ids: { movements: ['m2'] },
      }),
    );
    const s3 = applyPatch(s2, rec.next);
    expect(acc(s3, 'la').ownedAmount).toBe(8700);
    expect(acc(s3, 'cc').ownedAmount).toBe(630);
    expect(totalOwn(s3)).toBe(14630);

    // Supprimer la paie avec ses versements : soldes d'avant la paie sur TOUS les comptes (CC compris).
    const del = ok(deletePay(s3, { payId: r.payId, withMovements: true }));
    const s4 = applyPatch(s3, del.next);
    expect(s4.accounts).toEqual(s0.accounts);

    // Compte courant actualisé entre-temps : aucun recalcul, le message invite à le vérifier (décocher puis recocher).
    const updated = applyPatch(
      s1,
      ok(updateBalances(s1, { updates: [{ accountId: 'cc', date: '2026-10-30', owned: 500, parental: 0 }] })).next,
    );
    const uncAfterReading = ok(uncheckPayLine(updated, { payId: r.payId, key: 's:la' }));
    expect(uncAfterReading.message).toContain('Vérifiez le solde du compte courant.');
    const sAfterUnc = applyPatch(updated, uncAfterReading.next);
    expect(acc(sAfterUnc, 'cc').ownedAmount).toBe(500);
    // Recocher sur un état où currentReading était encore présent mais que le CC a été relu entre-temps :
    const s1WithReadingAndNewCc = applyPatch(
      s2,
      ok(updateBalances(s2, { updates: [{ accountId: 'cc', date: '2026-10-30', owned: 700, parental: 0 }] })).next,
    );
    const recAfterReading = ok(
      recordPay(s1WithReadingAndNewCc, {
        pay: { id: r.payId },
        lines: planLines,
        done: [{ key: 's:la', amount: 500 }],
        transferDate: '2026-10-28',
      }),
    );
    expect(recAfterReading.message).toContain('Vérifiez le solde du compte courant.');

    // Relancer « Tout est fait » sur une paie ayant déjà un currentReading, ou quand le solde CC était déjà exact (sans movementId).
    const rAgain = ok(
      recordPay(s2, {
        pay: { id: r.payId },
        lines: planLines,
        done: all,
        transferDate: '2026-10-28',
        currentAccountId: 'cc',
      }),
    );
    expect(acc(applyPatch(s2, rAgain.next), 'cc').ownedAmount).toBe(630);
    const sNoMov0 = withCurrent({ totalAmount: 630, ownedAmount: 630 });
    const rNoMov = ok(
      recordPay(sNoMov0, { pay, lines: planLines, done: all, transferDate: '2026-10-28', currentAccountId: 'cc' }),
    );
    const sNoMov1 = applyPatch(sNoMov0, rNoMov.next);
    const sNoMov2 = applyPatch(sNoMov1, ok(uncheckPayLine(sNoMov1, { payId: rNoMov.payId, key: 's:la' })).next);
    expect(acc(sNoMov2, 'cc').ownedAmount).toBe(1130);
    const sNoMovDel = applyPatch(sNoMov1, ok(deletePay(sNoMov1, { payId: rNoMov.payId, withMovements: true })).next);
    expect(acc(sNoMovDel, 'cc')).toEqual(acc(sNoMov0, 'cc'));

    // Annulation de rec (second recordPay sur paie existante), en LIFO puis hors ordre.
    expect(applyPatch(s3, rec.undo(s3))).toEqual(s2);
    const withExtraMove = applyPatch(
      s3,
      ok(updateBalances(s3, { updates: [{ accountId: 'av', date: '2026-10-29', owned: 4400, parental: 0 }] })).next,
    );
    const s3UndoneOutOfOrder = applyPatch(withExtraMove, rec.undo(withExtraMove));
    expect(acc(s3UndoneOutOfOrder, 'la').ownedAmount).toBe(8200);
    expect(acc(s3UndoneOutOfOrder, 'cc').ownedAmount).toBe(1130);
    expect(acc(s3UndoneOutOfOrder, 'av').ownedAmount).toBe(4400);

    // Décocher ramène exactement le compte courant à son solde initial (écart nul → mouvement de constat retiré).
    const sExact0 = withCurrent({ totalAmount: 1130, ownedAmount: 1130 });
    const rExact = ok(
      recordPay(sExact0, {
        pay,
        lines: planLines,
        done: all,
        transferDate: '2026-10-28',
        currentAccountId: 'cc',
        ids: { movements: ['mx'] },
      }),
    );
    const sExact1 = applyPatch(sExact0, rExact.next);
    expect(acc(sExact1, 'cc').movements).toHaveLength(1);
    const uncExact = ok(uncheckPayLine(sExact1, { payId: rExact.payId, key: 's:la' }));
    const sExact2 = applyPatch(sExact1, uncExact.next);
    expect(acc(sExact2, 'cc')).toMatchObject({ ownedAmount: 1130, movements: [] });
  });

  it('annuler « Tout est fait » après avoir décoché des lignes rend tous les soldes, compte courant compris', () => {
    const s0 = withCurrent();
    const r = ok(
      recordPay(s0, {
        pay,
        lines: planLines,
        done: all,
        transferDate: '2026-10-28',
        currentAccountId: 'cc',
        ids: { movements: ['m1'] },
      }),
    );
    const s1 = applyPatch(s0, r.next);

    // Une ligne d'épargne décochée, puis une charge : le constat du compte courant s'est déplacé deux fois.
    const s2 = applyPatch(s1, ok(uncheckPayLine(s1, { payId: r.payId, key: 's:la' })).next);
    const s3 = applyPatch(s2, ok(uncheckPayLine(s2, { payId: r.payId, key: 't:e:loyer' })).next);
    for (const st of [s2, s3]) {
      const undone = r.undo(st);
      expect(isUndoError(undone)).toBe(false);
      const back = applyPatch(st, undone);
      expect(back.accounts).toEqual(s0.accounts);
      expect(back.pays).toEqual([]);
    }

    // Décocher puis annuler ce décochage, dans le désordre : la ligne revient, l'argent aussi.
    const unc = ok(uncheckPayLine(s1, { payId: r.payId, key: 's:la' }));
    const u1 = applyPatch(s1, unc.next);
    const u2 = applyPatch(u1, ok(uncheckPayLine(u1, { payId: r.payId, key: 't:e:loyer' })).next);
    const u3 = applyPatch(u2, unc.undo(u2));
    expect(acc(u3, 'la').ownedAmount).toBe(8700);
    expect(acc(u3, 'cc').ownedAmount).toBe(round2(acc(u2, 'cc').ownedAmount - 500));
    expect(u3.pays![0].done['s:la']).toBeDefined();
    expect(u3.pays![0].done['t:e:loyer']).toBeUndefined();
    // Et la paie entière s'annule encore après cela.
    expect(applyPatch(u3, r.undo(u3)).accounts).toEqual(s0.accounts);
  });

  it('compte courant relu à la banque depuis : annuler la paie est refusé, rien ne bouge', () => {
    const s0 = withCurrent();
    const r = ok(
      recordPay(s0, { pay, lines: planLines, done: all, transferDate: '2026-10-28', currentAccountId: 'cc' }),
    );
    const s1 = applyPatch(s0, r.next);
    const s2 = applyPatch(s1, ok(uncheckPayLine(s1, { payId: r.payId, key: 's:la' })).next);
    const read = applyPatch(
      s2,
      ok(updateBalances(s2, { updates: [{ accountId: 'cc', date: '2026-10-30', owned: 700, parental: 0 }] })).next,
    );
    const undone = r.undo(read);
    expect(undone).toMatchObject({ ok: false, code: 'forbidden', error: expect.stringContaining('Compte courant') });
    expect(applyPatch(read, undone)).toBe(read);
  });

  it('paie supprimée puis ressaisie le même mois : l’annulation de la première ne touche pas la seconde', () => {
    const s0 = withCurrent();
    const input = { pay, lines: planLines, done: [], transferDate: '2026-10-28', currentAccountId: 'cc' };
    const first = ok(recordPay(s0, input));
    const s1 = applyPatch(s0, first.next);
    const s2 = applyPatch(s1, ok(deletePay(s1, { payId: first.payId, withMovements: true })).next);
    const second = ok(recordPay(s2, input));
    const s3 = applyPatch(s2, second.next);
    expect(second.payId).toBe(first.payId);
    expect(first.undo(s3)).toMatchObject({ ok: false, code: 'forbidden' });
    expect(applyPatch(s3, second.undo(s3)).accounts).toEqual(s0.accounts);
  });

  it('décocher une ligne ne déplace que son montant : un virement marqué « Déjà enregistré » n’est pas compté deux fois', () => {
    const s0 = withCurrent();
    const r = ok(
      recordPay(s0, { pay, lines: planLines, done: all, transferDate: '2026-10-28', currentAccountId: 'cc' }),
    );
    const s1 = applyPatch(s0, r.next);
    const s2 = applyPatch(s1, ok(uncheckPayLine(s1, { payId: r.payId, key: 's:la' })).next);
    const before = acc(s2, 'cc').ownedAmount;
    // Recochée « Déjà enregistré » : le virement a sa propre écriture, le compte courant ne bouge pas.
    const already = ok(
      recordPay(s2, {
        pay: { id: r.payId },
        lines: planLines,
        done: [{ key: 's:la', amount: 500, alreadyRecorded: true }],
        transferDate: '2026-10-28',
      }),
    );
    const s3 = applyPatch(s2, already.next);
    expect(acc(s3, 'cc').ownedAmount).toBe(before);
    // Une autre ligne décochée ensuite : seul son montant revient.
    const s4 = applyPatch(s3, ok(uncheckPayLine(s3, { payId: r.payId, key: 't:e:loyer' })).next);
    const rent = planLines.find(l => l.key === 't:e:loyer')!.amount;
    expect(acc(s4, 'cc').ownedAmount).toBe(round2(before + rent));
    // La ligne « Déjà enregistré » décochée : rien n'est sorti par elle, rien ne revient.
    const s5 = applyPatch(s4, ok(uncheckPayLine(s4, { payId: r.payId, key: 's:la' })).next);
    expect(acc(s5, 'cc').ownedAmount).toBe(acc(s4, 'cc').ownedAmount);
  });

  it('modifier le montant d’une paie déjà constatée invite à vérifier le compte courant', () => {
    const s0 = withCurrent();
    const r = ok(
      recordPay(s0, { pay, lines: planLines, done: all, transferDate: '2026-10-28', currentAccountId: 'cc' }),
    );
    const s1 = applyPatch(s0, r.next);
    expect(
      ok(updatePay(s1, { payId: r.payId, balance: { seen: 2130, before: 130, source: 'typed' } })).message,
    ).toContain('Vérifiez le solde du compte courant.');
    expect(ok(updatePay(s1, { payId: r.payId, receivedOn: '2026-10-26' })).message).toBe('Paie modifiée');
  });

  it('annuler « Modifier la paie » après avoir coché une ligne conserve la coche et son versement (AUDIT-DATA-01)', () => {
    const s0 = state([]);
    const created = ok(
      recordPay(s0, { pay: { receivedOn: '2026-10-27', amount: 2400 }, lines, done: [], transferDate: '2026-10-28' }),
    );
    const s1 = applyPatch(s0, created.next);
    const edited = ok(updatePay(s1, { payId: created.payId, amount: 2500 }));
    const s2 = applyPatch(s1, edited.next);
    const checked = ok(
      recordPay(s2, {
        pay: { id: created.payId },
        lines,
        done: [{ key: 's:la', amount: 200 }],
        transferDate: '2026-10-28',
        ids: { movements: ['m1'] },
      }),
    );
    const s3 = applyPatch(s2, checked.next);

    const undone = edited.undo(s3);
    expect(isUndoError(undone)).toBe(false);
    const s4 = applyPatch(s3, undone);
    expect(s4.pays![0].amount).toBe(2400);
    expect(s4.pays![0].done['s:la']).toEqual({ amount: 200, movementId: 'm1' });
    expect(acc(s4, 'la').ownedAmount).toBe(8400);
  });

  it('annulation refusée : état strictement intact (ni paie, ni restitution, ni taux modifiés) et raison explicite (AUDIT-DATA-03)', () => {
    // 1. Paie : Livret A vide, versement de paie 200 €, retrait de 150 € → annulation refusée.
    const emptyLa: CommandState = {
      accounts: [
        {
          id: 'la',
          name: 'Livret A',
          institution: 'B',
          type: AccountType.LIVRET_A,
          totalAmount: 0,
          ownedAmount: 0,
          parentalCapital: 0,
          movements: [],
        },
      ],
      pays: [],
    };
    const p = ok(
      recordPay(emptyLa, {
        pay: newPay,
        lines: [lines[2]],
        done: [{ key: 's:la', amount: 200 }],
        transferDate: '2026-10-28',
        ids: { movements: ['m1'] },
      }),
    );
    const afterPay = applyPatch(emptyLa, p.next);
    const afterWithdraw = applyPatch(
      afterPay,
      ok(quickAdd(afterPay, { accountId: 'la', amount: 150, type: 'OUT', label: 'Achat', date: '2026-10-29' })).next,
    );
    const refusedPay = p.undo(afterWithdraw);
    expect(isUndoError(refusedPay)).toBe(true);
    if (isUndoError(refusedPay)) expect(refusedPay.error).toMatch(/Annulation impossible/);
    expect(applyPatch(afterWithdraw, refusedPay)).toEqual(afterWithdraw);

    // 2. Clôture : hausse + taux d'assurance vie changés, puis tout retiré → annulation refusée en bloc (taux compris).
    const s0 = state([]);
    const closed = ok(
      recordYearClosing(s0, {
        date: '2027-01-04',
        updates: [
          {
            accountId: 'av',
            date: '2026-12-31',
            owned: 4500,
            parental: 0,
            deposits: 4000,
            interest: 200,
            interestLabel: 'Intérêts 2026',
          },
        ],
        rates: [{ accountId: 'av', rate: 3.1 }],
      }),
    );
    const afterClose = applyPatch(s0, closed.next);
    const emptiedAv = applyPatch(
      afterClose,
      ok(quickAdd(afterClose, { accountId: 'av', amount: 4450, type: 'OUT', label: 'Rachat', date: '2027-01-06' }))
        .next,
    );
    const refusedClose = closed.undo(emptiedAv);
    expect(isUndoError(refusedClose)).toBe(true);
    expect(applyPatch(emptiedAv, refusedClose)).toEqual(emptiedAv);
    expect(acc(emptiedAv, 'av').interestRate).toBe(3.1);

    // 3. Restitution : déjà annulée depuis → le premier undo refuse sans toucher à parentalRestitution.
    const rest = ok(recordRestitution(s0, { date: '2027-01-01', today: '2027-01-02', fiscal: DEFAULT_FISCAL_CONFIG }));
    const afterRest = applyPatch(s0, rest.next);
    const manuallyCleared: CommandState = { ...afterRest, parentalRestitution: { plannedDate: '2027-01-01' } };
    const refusedRest = rest.undo(manuallyCleared);
    expect(isUndoError(refusedRest)).toBe(true);
    expect(applyPatch(manuallyCleared, refusedRest)).toEqual(manuallyCleared);
  });
});
