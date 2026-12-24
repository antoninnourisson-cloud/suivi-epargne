import { afterEach, describe, it, expect, vi } from 'vitest';
import { AccountType, type SavingsAccount } from '../../types';
import { breakdownDraft, clearStoredDrafts, isUnlikelyBalance, loadStoredDrafts, saveStoredDrafts, storeCapturedBalances, UPDATE_DRAFTS_KEY, type Draft } from './draft';

const fakeStorage = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
    has: (k: string) => m.has(k),
  };
};
const d = (over: Partial<Draft> = {}): Draft => ({ owned: '8200', parental: '7000', date: '2026-10-14', deposits: '', cashFlow: 0, ...over });

afterEach(() => { vi.unstubAllGlobals(); });

describe('conservation de la saisie « Actualiser »', () => {
  it('garde seulement les comptes modifiés, les restitue, puis les efface', () => {
    const s = fakeStorage();
    vi.stubGlobal('sessionStorage', s);
    saveStoredDrafts({ la: d({ owned: '12345', touched: ['owned'] }), lep: d() }, 1000);
    expect(Object.keys(loadStoredDrafts(2000))).toEqual(['la']);
    expect(loadStoredDrafts(2000).la).toMatchObject({ owned: '12345', touched: ['owned'], cashFlow: 0 });
    clearStoredDrafts();
    expect(s.has(UPDATE_DRAFTS_KEY)).toBe(false);
    // Plus rien de modifié : la clé disparaît.
    saveStoredDrafts({ la: d({ touched: ['owned'] }) }, 1000);
    saveStoredDrafts({ la: d({ touched: [] }) }, 1000);
    expect(s.has(UPDATE_DRAFTS_KEY)).toBe(false);
  });

  it('ignore une saisie périmée ou abîmée, et survit à un stockage indisponible', () => {
    const s = fakeStorage();
    vi.stubGlobal('sessionStorage', s);
    saveStoredDrafts({ la: d({ touched: ['owned'] }) }, 0);
    expect(loadStoredDrafts(13 * 3600 * 1000)).toEqual({});
    s.setItem(UPDATE_DRAFTS_KEY, '{pas du json');
    expect(loadStoredDrafts()).toEqual({});
    s.setItem(UPDATE_DRAFTS_KEY, JSON.stringify({ at: Date.now(), drafts: { la: { owned: 1 }, lep: { ...d(), touched: ['owned'], cashFlow: 'x' } } }));
    expect(loadStoredDrafts()).toEqual({ lep: { ...d(), touched: ['owned'] } });
    vi.stubGlobal('sessionStorage', { getItem: () => { throw new Error('bloqué'); }, setItem: () => { throw new Error('bloqué'); }, removeItem: () => { throw new Error('bloqué'); } });
    expect(() => saveStoredDrafts({ la: d({ touched: ['owned'] }) })).not.toThrow();
    expect(loadStoredDrafts()).toEqual({});
    expect(() => clearStoredDrafts()).not.toThrow();
  });
});

describe('isUnlikelyBalance : un chiffre en trop ou en moins', () => {
  const L = AccountType.LIVRET_A, CC = AccountType.COMPTE_COURANT;
  it('demande confirmation pour un zéro de trop, un de moins, une virgule oubliée', () => {
    expect(isUnlikelyBalance(L, 1250, 12_500)).toBe(true);
    expect(isUnlikelyBalance(L, 12_500, 1250)).toBe(true);
    expect(isUnlikelyBalance(L, 1250.3, 125_030)).toBe(true);
  });
  it('se tait pour un gros versement, un petit compte, un compte neuf ou vidé, et la paie sur le compte courant', () => {
    expect(isUnlikelyBalance(L, 3000, 9000)).toBe(false);
    expect(isUnlikelyBalance(L, 50, 500)).toBe(false);
    expect(isUnlikelyBalance(L, 0, 8000)).toBe(false);
    expect(isUnlikelyBalance(L, 8000, 0)).toBe(false);
    expect(isUnlikelyBalance(CC, 180, 2600)).toBe(false);
  });
});

describe('soldes lus sur une capture', () => {
  const la: SavingsAccount = { id: 'la', name: 'Livret A', institution: 'B', type: AccountType.LIVRET_A, totalAmount: 15200, ownedAmount: 8200, parentalCapital: 7000, movements: [] };
  it('le total de la banque moins la part des parents, qui ne bouge pas ; la saisie en cours des autres comptes reste', () => {
    vi.stubGlobal('sessionStorage', fakeStorage());
    saveStoredDrafts({ lep: d({ owned: '55', touched: ['owned'] }) });
    expect(storeCapturedBalances([la], [{ accountId: 'la', total: 15350.5 }, { accountId: 'inconnu', total: 3 }], '2026-12-24')).toEqual(['Livret A']);
    const drafts = loadStoredDrafts();
    expect(drafts.la).toMatchObject({ owned: '8350,50', parental: '7000', bankTotal: '15350,50', date: '2026-12-24', touched: ['owned', 'bankTotal'] });
    expect(breakdownDraft(la, drafts.la)).toMatchObject({ ownDiff: 150.5, parentalDiff: 0, changed: true });
    expect(drafts.lep.owned).toBe('55');
  });
  it('total plus petit que la part des parents : lecture douteuse, pas reprise', () => {
    vi.stubGlobal('sessionStorage', fakeStorage());
    expect(storeCapturedBalances([la], [{ accountId: 'la', total: 300 }], '2026-12-24')).toEqual([]);
    expect(loadStoredDrafts()).toEqual({});
  });
});
