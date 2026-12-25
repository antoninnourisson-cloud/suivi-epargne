import { describe, it, expect } from 'vitest';
import { applyMovement, canWithdrawOwn, balanceChangeMovements, snapshotBalances, restoreBalances, isRestitutionMovement, findCancellingGroups } from './accountOps';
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
  it('repère les mouvements du même jour qui s’annulent, pas les autres', () => {
    const a = acc({ movements: [
      mv({ id: '1', date: '2026-08-26', amount: 2, label: 'Test final A' }),
      mv({ id: '2', date: '2026-08-26', amount: 2, type: 'OUT', label: 'Test final B' }),
      mv({ id: '3', date: '2026-08-26', amount: 1 }), mv({ id: '4', date: '2026-08-26', amount: 1, type: 'OUT' }),
      mv({ id: '5', date: '2026-09-01', amount: 500 }), mv({ id: '6', date: '2026-09-01', amount: 200, type: 'OUT' }),
      mv({ id: '7', date: '2026-09-02', amount: 100, linkId: 'l' }), mv({ id: '8', date: '2026-09-02', amount: 100, type: 'OUT', linkId: 'l' }),
    ] });
    const g = findCancellingGroups([a]);
    expect(g.map(x => x.date)).toEqual(['2026-08-26']);
    expect(g[0].movements.map(m => m.id)).toEqual(['1', '2', '3', '4']);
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
