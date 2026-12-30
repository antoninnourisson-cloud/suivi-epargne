import { describe, it, expect } from 'vitest';
import { applyMovement, canWithdrawOwn, balanceChangeMovements, snapshotBalances, restoreBalances, isRestitutionMovement, findCancellingGroups, prepareAccountsUndo } from './accountOps';
import { quickAdd, linkedTransfer, deleteMovement, removeCancellingMovements, renameMovement, toggleMovementAdjustment, updateBalances, isUndoError, type CommandState } from './commands';
import { applyPatch } from './commands/testHelpers';
import { AccountType, SavingsAccount, AccountMovement } from '../types';

const acc = (over: Partial<SavingsAccount> = {}): SavingsAccount => ({
  id: 'a', name: 'A', type: AccountType.LIVRET_A, institution: 'B',
  totalAmount: 1500, ownedAmount: 1000, parentalCapital: 500, movements: [], ...over,
});
const mv = (over: Partial<AccountMovement>): AccountMovement => ({ id: 'm', date: '2026-09-01', amount: 100, label: 'x', type: 'IN', ...over });

describe('applyMovement', () => {
  it('part propre, part des parents et total restent cohérents au centime', () => {
    let a = applyMovement(acc(), mv({ id: '1', amount: 0.1 }), 1);
    a = applyMovement(a, mv({ id: '2', amount: 0.2 }), 1);
    expect(a.ownedAmount).toBe(1000.3);
    a = applyMovement(a, mv({ id: '3', amount: 200, kind: 'parental', type: 'OUT' }), 1);
    expect(a.parentalCapital).toBe(300);
    expect(a.totalAmount).toBe(1300.3);
    expect(a.movements?.map(m => m.id)).toEqual(['1', '2', '3']);
  });
  it('retire un mouvement en annulant exactement son effet, versements cumulés compris', () => {
    const av = acc({ type: AccountType.ASSURANCE_VIE, totalDeposits: 800, parentalCapital: 0, totalAmount: 1000 });
    const m = mv({ amount: 200 });
    const after = applyMovement(av, m, 1, { trackDeposits: true });
    expect(after.totalDeposits).toBe(1000);
    const back = applyMovement(after, m, -1, { trackDeposits: true });
    expect(back).toMatchObject({ ownedAmount: 1000, totalAmount: 1000, totalDeposits: 800 });
    expect(back.movements).toEqual([]);
  });
});

describe('versement noté en trop (deposit-correction)', () => {
  // 5 000 € versés, 6 000 € de valeur : un vrai retrait emporterait une part de gains.
  const av = acc({ type: AccountType.ASSURANCE_VIE, totalDeposits: 5000, parentalCapital: 0, ownedAmount: 6000, totalAmount: 6000 });
  const correction = mv({ amount: 200, type: 'OUT', tag: 'deposit-correction' });

  it('les versements cumulés baissent de ce montant exactement, et le reprennent à l’annulation', () => {
    const after = applyMovement(av, correction, 1, { trackDeposits: true });
    expect(after).toMatchObject({ totalAmount: 5800, totalDeposits: 4800 });
    expect(applyMovement(after, correction, -1, { trackDeposits: true })).toMatchObject({ totalAmount: 6000, totalDeposits: 5000 });
    expect(applyMovement(av, mv({ amount: 200, type: 'OUT' }), 1, { trackDeposits: true }).totalDeposits).toBeCloseTo(4833.33, 2);
  });
});

describe('annulation exacte', () => {
  it("rétablit l'état d'avant même si la part des parents avait été plafonnée à 0", () => {
    const a = acc({ parentalCapital: 500, movements: [mv({ id: 'p1', amount: 1500, kind: 'parental' }), mv({ id: 'p2', amount: 1000, kind: 'parental', type: 'OUT' })] });
    const snap = snapshotBalances([a], ['a']);
    const deleted = applyMovement(a, a.movements![0], -1); // 500 − 1500 → 0
    expect(deleted.parentalCapital).toBe(0);
    const [restored] = restoreBalances([deleted], snap);
    expect(restored.parentalCapital).toBe(500);
    expect(restored.movements?.length).toBe(2);
  });
  it('conserve les mouvements ajoutés entre-temps, mais jette ceux de l’opération annulée', () => {
    const a = acc();
    const snap = snapshotBalances([a], ['a']);
    let cur = applyMovement(a, mv({ id: 'op', amount: 500, kind: 'parental', type: 'OUT', tag: 'restitution' }), 1);
    cur = applyMovement(cur, mv({ id: 'later', amount: 50 }), 1);
    const [restored] = restoreBalances([cur], snap, ['op']);
    expect(restored).toMatchObject({ ownedAmount: 1050, parentalCapital: 500, totalAmount: 1550 });
    expect(restored.movements?.map(m => m.id)).toEqual(['later']);
    expect(isRestitutionMovement(mv({ tag: 'restitution', label: 'renommé' }))).toBe(true);
  });
});

describe('findCancellingGroups', () => {
  it('repère les mouvements du même jour qui s’annulent, pas les autres ni ceux d’une paie', () => {
    const a = acc({ movements: [
      mv({ id: '1', date: '2026-08-26', amount: 2, label: 'Test final A' }),
      mv({ id: '2', date: '2026-08-26', amount: 2, type: 'OUT', label: 'Test final B' }),
      mv({ id: '3', date: '2026-08-26', amount: 1 }), mv({ id: '4', date: '2026-08-26', amount: 1, type: 'OUT' }),
      mv({ id: '5', date: '2026-09-01', amount: 500 }), mv({ id: '6', date: '2026-09-01', amount: 200, type: 'OUT' }),
      mv({ id: '7', date: '2026-09-02', amount: 100, linkId: 'l' }), mv({ id: '8', date: '2026-09-02', amount: 100, type: 'OUT', linkId: 'l' }),
      mv({ id: '9', date: '2026-09-03', amount: 1000, payId: 'pay-2026-09' }), mv({ id: '10', date: '2026-09-03', amount: 1000, type: 'OUT' }),
    ] });
    const g = findCancellingGroups([a]);
    expect(g.map(x => x.date)).toEqual(['2026-08-26']);
    expect(g[0].movements.map(m => m.id)).toEqual(['1', '2', '3', '4']);
    expect(removeCancellingMovements({ accounts: [a] }, [{ accountId: 'a', accountName: 'A', date: '2026-09-03', movements: a.movements.slice(-2) }]).ok).toBe(false);
  });

  it('placement suivi : nettoyer un aller-retour rend exactement les versements cumulés d’avant (AUDIT-BUG-06)', () => {
    const pea = acc({ id: 'pea', name: 'PEA', type: AccountType.PEA, parentalCapital: 0, ownedAmount: 10000, totalAmount: 10000, totalDeposits: 8000 });
    const s0: CommandState = { accounts: [pea] };
    const r1 = quickAdd(s0, { accountId: 'pea', amount: 1000, type: 'IN', label: 'Essai +', date: '2026-10-05', id: 'c1' });
    if (!r1.ok) throw new Error(r1.error);
    const s1 = applyPatch(s0, r1.next);
    const r2 = quickAdd(s1, { accountId: 'pea', amount: 1000, type: 'OUT', label: 'Essai -', date: '2026-10-05', id: 'c2' });
    if (!r2.ok) throw new Error(r2.error);
    const s2 = applyPatch(s1, r2.next);
    expect(s2.accounts[0].totalDeposits).toBe(8181.82);

    const groups = findCancellingGroups(s2.accounts);
    expect(groups).toHaveLength(1);
    const cleaned = removeCancellingMovements(s2, groups);
    if (!cleaned.ok) throw new Error(cleaned.error);
    const s3 = applyPatch(s2, cleaned.next);
    expect(s3.accounts[0]).toMatchObject({ ownedAmount: 10000, totalAmount: 10000, totalDeposits: 8000, movements: [] });
    // Et l'annulation du nettoyage rend exactement l'état intermédiaire.
    expect(applyPatch(s3, cleaned.undo(s3))).toEqual(s2);
  });
});

describe('annulations dans n’importe quel ordre (AUDIT-DATA-01)', () => {
  it('deux dépôts annulés dans les deux ordres ramènent exactement au solde de départ', () => {
    const s0: CommandState = { accounts: [acc({ parentalCapital: 0, ownedAmount: 1000, totalAmount: 1000 })] };
    const add100 = quickAdd(s0, { accountId: 'a', amount: 100, type: 'IN', label: 'A', date: '2026-10-01', id: 'm100' });
    if (!add100.ok) throw new Error(add100.error);
    const s1 = applyPatch(s0, add100.next);
    const add50 = quickAdd(s1, { accountId: 'a', amount: 50, type: 'IN', label: 'B', date: '2026-10-01', id: 'm50' });
    if (!add50.ok) throw new Error(add50.error);
    const s2 = applyPatch(s1, add50.next);
    expect(s2.accounts[0].ownedAmount).toBe(1150);

    // Ordre inverse (LIFO) : 50 puis 100.
    const lifo1 = applyPatch(s2, add50.undo(s2));
    expect(lifo1.accounts[0].ownedAmount).toBe(1100);
    expect(applyPatch(lifo1, add100.undo(lifo1))).toEqual(s0);

    // Ordre d'arrivée (FIFO, celui qui ressuscitait le 100 €) : 100 d'abord, puis 50.
    const fifo1 = applyPatch(s2, add100.undo(s2));
    expect(fifo1.accounts[0].ownedAmount).toBe(1050);
    expect(fifo1.accounts[0].movements.map(m => m.id)).toEqual(['m50']);
    const fifo2 = applyPatch(fifo1, add50.undo(fifo1));
    expect(fifo2).toEqual(s0);
  });

  it('suppression, puis suppression d’un virement, puis annulation de la première : jamais de virement à moitié', () => {
    let s: CommandState = {
      accounts: [
        acc({ id: 'la', name: 'Livret A', parentalCapital: 0, ownedAmount: 5000, totalAmount: 5000 }),
        acc({ id: 'lep', name: 'LEP', parentalCapital: 0, ownedAmount: 1000, totalAmount: 1000 }),
      ],
    };
    const dep = quickAdd(s, { accountId: 'la', amount: 20, type: 'IN', label: 'Petit', date: '2026-10-01', id: 'm20' });
    if (!dep.ok) throw new Error(dep.error);
    s = applyPatch(s, dep.next);
    const tr = linkedTransfer(s, { sourceId: 'la', destId: 'lep', amount: 2000, date: '2026-10-02', ids: { linkId: 'l1', out: 'tOut', in: 'tIn' } });
    if (!tr.ok) throw new Error(tr.error);
    s = applyPatch(s, tr.next); // Livret A = 3020, LEP = 3000, total = 6020

    const del20 = deleteMovement(s, { accountId: 'la', movementId: 'm20' });
    if (!del20.ok) throw new Error(del20.error);
    const afterDel20 = applyPatch(s, del20.next);
    const delTr = deleteMovement(afterDel20, { accountId: 'la', movementId: 'tOut' });
    if (!delTr.ok) throw new Error(delTr.error);
    const afterDelTr = applyPatch(afterDel20, delTr.next); // Livret A = 5000, LEP = 1000

    // Annuler la suppression du 20 € : le 20 € revient, le virement reste absent des deux côtés.
    const undone = del20.undo(afterDelTr);
    expect(isUndoError(undone)).toBe(false);
    const final = applyPatch(afterDelTr, undone);
    expect(final.accounts.map(a => [a.id, a.ownedAmount, a.movements.map(m => m.id)])).toEqual([
      ['la', 5020, ['m20']],
      ['lep', 1000, []],
    ]);
  });

  it('renommage ou « Pas de l’épargne » fait entre-temps : conservé quand on annule une opération plus ancienne', () => {
    const s0: CommandState = { accounts: [acc({ parentalCapital: 0, ownedAmount: 1000, totalAmount: 1000 })] };
    const first = quickAdd(s0, { accountId: 'a', amount: 100, type: 'IN', label: 'Ancien', date: '2026-10-01', id: 'm1' });
    if (!first.ok) throw new Error(first.error);
    const s1 = applyPatch(s0, first.next);
    const second = quickAdd(s1, { accountId: 'a', amount: 40, type: 'IN', label: 'Brut', date: '2026-10-02', id: 'm2' });
    if (!second.ok) throw new Error(second.error);
    let s2 = applyPatch(s1, second.next);
    s2 = { accounts: toggleMovementAdjustment(renameMovement(s2.accounts, 'a', 'm2', 'Renommé'), 'a', 'm2') };

    const s3 = applyPatch(s2, first.undo(s2));
    expect(s3.accounts[0].ownedAmount).toBe(1040);
    expect(s3.accounts[0].movements).toEqual([
      expect.objectContaining({ id: 'm2', label: 'Renommé', kind: 'adjustment', amount: 40 }),
    ]);
  });
});

describe('balanceChangeMovements', () => {
  const base = { id: 'a', name: 'A', institution: 'B', type: 'Livret A', totalAmount: 150, ownedAmount: 100, parentalCapital: 50, movements: [] } as any;
  it('trace votre part et celle des parents séparément', () => {
    const m = balanceChangeMovements(base, { ...base, ownedAmount: 120, parentalCapital: 40, totalAmount: 160 }, '2026-10-02', { ownLabel: 'Correction de solde' });
    expect(m.map(x => [x.label, x.type, x.amount, x.kind])).toEqual([
      ['Correction de solde (+)', 'IN', 20, undefined],
      ['Part des parents (-)', 'OUT', 10, 'parental'],
    ]);
  });
  it('sépare versement et variation de valeur sur un placement', () => {
    const av = { ...base, type: 'Assurance Vie', parentalCapital: 0, totalAmount: 100, totalDeposits: 90 };
    const m = balanceChangeMovements(av, { ...av, ownedAmount: 160, totalAmount: 160 }, '2026-10-02', { ownLabel: 'Actualisation', cashFlow: 50, splitValuation: true });
    expect(m.map(x => [x.label, x.amount, x.kind])).toEqual([['Versement (+)', 50, undefined], ['Valorisation (+)', 10, 'valuation']]);
  });
  it('ne crée rien sans changement', () => {
    expect(balanceChangeMovements(base, { ...base }, '2026-10-02', { ownLabel: 'X' })).toEqual([]);
  });
  it('correction hors épargne : nature `adjustment`', () => {
    const m = balanceChangeMovements(base, { ...base, ownedAmount: 130, totalAmount: 180 }, '2026-10-02', { ownLabel: 'Correction de solde', ownKind: 'adjustment' });
    expect(m.map(x => [x.label, x.amount, x.kind])).toEqual([['Correction de solde (+)', 30, 'adjustment']]);
  });
});

describe('versements cumulés et garde-fous', () => {
  it('un solde initial n’est pas un versement suivi', () => {
    const av = acc({ type: AccountType.ASSURANCE_VIE, totalDeposits: 800, parentalCapital: 0, totalAmount: 1000 });
    const initial = mv({ amount: 1000, label: 'Solde initial', tag: 'initial' });
    expect(applyMovement(av, initial, -1, { trackDeposits: true }).totalDeposits).toBe(800);
  });
  it('rejoue les mouvements postérieurs avec leurs versements cumulés, et refuse une part propre négative', () => {
    const av = acc({ type: AccountType.ASSURANCE_VIE, totalDeposits: 800, parentalCapital: 0, totalAmount: 1000 });
    const snap = snapshotBalances([av], ['a']);
    let cur = applyMovement(av, mv({ id: 'op', amount: 100 }), 1, { trackDeposits: true });
    cur = applyMovement(cur, mv({ id: 'later', amount: 50 }), 1, { trackDeposits: true });
    expect(restoreBalances([cur], snap, ['op'])[0]).toMatchObject({ ownedAmount: 1050, totalDeposits: 850 });
    const spent = applyMovement(applyMovement(av, mv({ id: 'op', amount: 100 }), 1), mv({ id: 'out', amount: 1100, type: 'OUT' }), 1);
    expect(restoreBalances([spent], snap, ['op'])[0]).toBe(spent);
  });
});

describe('canWithdrawOwn (capital des parents intouchable)', () => {
  const acc = { ownedAmount: 8200 };
  it("autorise un retrait jusqu'à la part propre, au demi-centime près", () => {
    expect(canWithdrawOwn(acc, 8200)).toBe(true);
    expect(canWithdrawOwn(acc, 8200.004)).toBe(true);
    expect(canWithdrawOwn(acc, 100)).toBe(true);
  });
  it('refuse ce qui entamerait la part des parents', () => {
    expect(canWithdrawOwn(acc, 8200.01)).toBe(false);
    expect(canWithdrawOwn(acc, 9000)).toBe(false);
  });
  it('refuse les montants nuls, négatifs ou invalides', () => {
    expect(canWithdrawOwn(acc, 0)).toBe(false);
    expect(canWithdrawOwn(acc, -5)).toBe(false);
    expect(canWithdrawOwn(acc, Number.NaN)).toBe(false);
    expect(canWithdrawOwn(acc, Number.POSITIVE_INFINITY)).toBe(false);
  });
});

describe('prepareAccountsUndo : cas limites hors ordre', () => {
  it('rétablit un renommage ou un basculement `adjustment` hors ordre sans perdre les opérations ultérieures', () => {
    const a0 = acc({
      id: 'la', name: 'Livret A', movements: [mv({ id: 'm1', amount: 100, label: 'Dépôt', date: '2026-10-01' })],
    });
    const renamed = { ...a0, name: 'Livret A principal', interestRate: 2.5 };
    const undoRename = prepareAccountsUndo([a0], [renamed]);

    const modified = {
      ...renamed,
      movements: [{ ...renamed.movements[0], date: '2026-10-03', kind: 'adjustment' as const, tag: 'interest' as const }],
    };
    const undoMod = prepareAccountsUndo([renamed], [modified]);

    const withDeposit = applyMovement(modified, mv({ id: 'm2', amount: 50, date: '2026-10-04' }), 1);

    const afterUndoRename = undoRename([withDeposit]);
    expect(afterUndoRename.ok).toBe(true);
    if (!afterUndoRename.ok) return;
    expect(afterUndoRename.accounts[0]).toMatchObject({ name: 'Livret A', ownedAmount: 1050 });
    expect('interestRate' in afterUndoRename.accounts[0]).toBe(false);

    const afterUndoMod = undoMod(afterUndoRename.accounts);
    expect(afterUndoMod.ok).toBe(true);
    if (!afterUndoMod.ok) return;
    expect(afterUndoMod.accounts[0].movements[0]).toMatchObject({ id: 'm1', date: '2026-10-01' });
    expect(afterUndoMod.accounts[0].movements[0].kind).toBeUndefined();
    expect(afterUndoMod.accounts[0].movements[0].tag).toBeUndefined();
  });

  it("refuse d'annuler si une clôture ou relecture s'appuie sur le mouvement, ou si le virement lié d'un compte supprimé a changé", () => {
    const a0 = acc({ id: 'la', name: 'Livret A' });
    const a1 = applyMovement(a0, mv({ id: 'm1', amount: 200 }), 1);
    const undoAdd = prepareAccountsUndo([a0], [a1]);

    const withClosing = applyMovement(a1, { ...mv({ id: 'c1', amount: 10 }), correctionOf: 'm1' }, 1);
    expect(undoAdd([withClosing])).toMatchObject({ ok: false, code: 'forbidden' });

    const withReread = applyMovement(a1, { ...mv({ id: 'r1', amount: 10 }), rereadOf: ['m1'] }, 1);
    expect(undoAdd([withReread])).toMatchObject({ ok: false, code: 'forbidden' });

    // Compte supprimé ayant un virement lié dont l'autre moitié a été supprimée entre-temps.
    const src = applyMovement(acc({ id: 'src', name: 'Source' }), { ...mv({ id: 'o1', amount: 100, type: 'OUT' }), linkId: 'lnk' }, 1);
    const dst = applyMovement(acc({ id: 'dst', name: 'Dest' }), { ...mv({ id: 'i1', amount: 100, type: 'IN' }), linkId: 'lnk' }, 1);
    const undoDeleteSrc = prepareAccountsUndo([src, dst], [dst]);
    expect(undoDeleteSrc([src, dst])).toMatchObject({ ok: false, code: 'already-done' });
    const dstWithoutLeg = { ...dst, movements: [] };
    expect(undoDeleteSrc([dstWithoutLeg])).toMatchObject({ ok: false, code: 'forbidden' });
  });
});

describe('prepareAccountsUndo : ce qui a bougé depuis fait foi', () => {
  const state = (a: SavingsAccount): CommandState => ({ accounts: [a] });
  const la = acc({ movements: [mv({ id: 'i', date: '2026-01-01', amount: 1000, tag: 'initial' })] });

  it('solde relu à la banque depuis : annuler un versement est refusé, le solde lu ne bouge pas', () => {
    const add = quickAdd(state(la), { accountId: 'a', amount: 200, type: 'IN', label: 'Virement', date: '2026-10-01', id: 'v' });
    if (!add.ok) throw new Error(add.error);
    const s1 = applyPatch(state(la), add.next);
    const read = updateBalances(s1, { updates: [{ accountId: 'a', date: '2026-10-05', owned: 1150, parental: 500 }] });
    if (!read.ok) throw new Error(read.error);
    const s2 = applyPatch(s1, read.next);
    expect(add.undo(s2)).toMatchObject({ ok: false, error: expect.stringContaining('a été relu depuis') });
    // Le relevé annulé d'abord, le versement s'annule de nouveau.
    const s3 = applyPatch(s2, read.undo(s2));
    expect(applyPatch(s3, add.undo(s3)).accounts[0]).toMatchObject({ ownedAmount: 1000, totalAmount: 1500 });
  });

  it('champs de la fiche : étiquettes, frais et compte à l’étranger rendus, même relus entre-temps depuis le fichier', () => {
    const before = acc({ type: AccountType.ASSURANCE_VIE, parentalCapital: 0, totalAmount: 1000, totalDeposits: 900, tags: ['Voyage'], managementFee: 0.6 });
    const after: SavingsAccount = { ...before, tags: ['Voyage', 'Apport'], managementFee: 0.8, heldAbroad: true, euroFundPct: 40 };
    const undo = prepareAccountsUndo([before], [after]);
    // Copie relue (mêmes valeurs, autres objets) puis un versement fait depuis.
    const reread = applyMovement(structuredClone(after), mv({ id: 'v', amount: 50 }), 1, { trackDeposits: true });
    const r = undo([reread]);
    if (!r.ok) throw new Error(r.error);
    expect(r.accounts[0]).toMatchObject({ tags: ['Voyage'], managementFee: 0.6, ownedAmount: 1050, totalDeposits: 950 });
    expect(r.accounts[0].heldAbroad).toBeUndefined();
    expect(r.accounts[0].euroFundPct).toBeUndefined();
  });

  it('type changé par erreur : les versements cumulés d’avant reviennent, avec le versement fait depuis', () => {
    const before = acc({ type: AccountType.PEA, parentalCapital: 0, totalAmount: 1000, totalDeposits: 800 });
    const { totalDeposits: _d, ...bare } = before;
    const after: SavingsAccount = { ...bare, type: AccountType.LIVRET_A };
    const r = prepareAccountsUndo([before], [after])([applyMovement(after, mv({ id: 'v', amount: 100 }), 1, { trackDeposits: true })]);
    if (!r.ok) throw new Error(r.error);
    expect(r.accounts[0]).toMatchObject({ type: AccountType.PEA, ownedAmount: 1100, totalDeposits: 900 });
  });
});
