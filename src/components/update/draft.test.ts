import { afterEach, describe, it, expect, vi } from 'vitest';
import { AccountType, type SavingsAccount } from '../../types';
import { DEFAULT_FISCAL_CONFIG } from '../../constants';
import type { YearClosings } from '../../lib/closingChecks';
import {
  adjustDraft,
  breakdownDraft,
  clearStoredDrafts,
  loadStoredDrafts,
  saveStoredDrafts,
  storeCapturedBalances,
  UPDATE_DRAFTS_KEY,
  type Draft,
} from './draft';

const fakeStorage = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      m.set(k, v);
    },
    removeItem: (k: string) => {
      m.delete(k);
    },
    has: (k: string) => m.has(k),
  };
};
const d = (over: Partial<Draft> = {}): Draft => ({
  owned: '8200',
  parental: '7000',
  date: '2026-10-14',
  deposits: '',
  cashFlow: 0,
  ...over,
});

afterEach(() => {
  vi.unstubAllGlobals();
});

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
    s.setItem(
      UPDATE_DRAFTS_KEY,
      JSON.stringify({
        at: Date.now(),
        drafts: { la: { owned: 1 }, lep: { ...d(), touched: ['owned'], cashFlow: 'x' } },
      }),
    );
    expect(loadStoredDrafts()).toEqual({ lep: { ...d(), touched: ['owned'] } });
    vi.stubGlobal('sessionStorage', {
      getItem: () => {
        throw new Error('bloqué');
      },
      setItem: () => {
        throw new Error('bloqué');
      },
      removeItem: () => {
        throw new Error('bloqué');
      },
    });
    expect(() => saveStoredDrafts({ la: d({ touched: ['owned'] }) })).not.toThrow();
    expect(loadStoredDrafts()).toEqual({});
    expect(() => clearStoredDrafts()).not.toThrow();
  });
});

describe("intérêts proposés dans « Actualiser » et clôture de l'année", () => {
  const la: SavingsAccount = {
    id: 'la',
    name: 'Livret A',
    institution: 'B',
    type: AccountType.LIVRET_A,
    totalAmount: 10000,
    ownedAmount: 10000,
    parentalCapital: 0,
    interestRate: 1.5,
    openingDate: '2020-01-01',
    movements: [{ id: 'i', date: '2020-01-01', amount: 10000, label: 'Solde initial', type: 'IN', tag: 'initial' }],
  };
  const typed = d({ owned: '10150', parental: '0', date: '2027-01-05', touched: ['owned'] });
  const breakdown = (over: Partial<Draft>, options: Parameters<typeof breakdownDraft>[3]) =>
    breakdownDraft(la, { ...typed, ...over }, DEFAULT_FISCAL_CONFIG, options);

  it("relevé daté du 31 décembre, saisi en janvier : 150 € d'intérêts, rien en épargne", () => {
    expect(breakdown({ date: '2026-12-31' }, { today: '2027-01-05' })).toMatchObject({ interest: 150, rest: 0 });
    expect(breakdown({ date: '2026-12-31' }, { today: '2026-12-31' })).toMatchObject({ interest: 0, rest: 150 });
  });

  it("petite hausse en janvier : un versement, jamais des intérêts d'office ; l'attendu reste proposé", () => {
    expect(breakdown({ owned: '10020' }, { today: '2027-01-05' })).toMatchObject({
      suggestion: { year: 2026, amount: 150 },
      interest: 0,
      rest: 20,
    });
    expect(breakdown({ owned: '10020', interest: '20' }, { today: '2027-01-05' })).toMatchObject({
      interest: 20,
      rest: 0,
    });
    // À la marge du calcul près, ce sont bien eux.
    expect(breakdown({ owned: '10148.2' }, { today: '2027-01-05' })).toMatchObject({ interest: 148.2, rest: 0 });
  });

  it('intérêts réglés dans la clôture (« Déjà enregistrés », 0 € crédité) : plus proposés, pour cette année et ce compte', () => {
    expect(breakdown({}, { today: '2027-01-05' })).toMatchObject({ interest: 150 });
    for (const check of ['interest', 'no-interest:la'])
      expect(breakdown({}, { today: '2027-01-05', yearClosings: { 2026: { checked: [check] } } })).toMatchObject({
        suggestion: null,
        interest: 0,
      });
    const others: YearClosings[] = [{ 2025: { checked: ['interest'] } }, { 2026: { checked: ['no-interest:autre'] } }];
    for (const closings of others)
      expect(breakdown({}, { today: '2027-01-05', yearClosings: closings })).toMatchObject({ interest: 150 });
  });
});

describe('date du relevé plus ancienne que le compte', () => {
  // Livret A à 10 000 € au 31 décembre ; 300 € versés le 4 janvier, déjà notés.
  const la: SavingsAccount = {
    id: 'la',
    name: 'Livret A',
    institution: 'B',
    type: AccountType.LIVRET_A,
    totalAmount: 10300,
    ownedAmount: 10300,
    parentalCapital: 0,
    interestRate: 1.5,
    movements: [
      { id: 'i', date: '2020-01-01', amount: 10000, label: 'Solde initial', type: 'IN', tag: 'initial' },
      { id: 'v', date: '2027-01-04', amount: 300, label: 'Virement', type: 'IN' },
    ],
  };
  const at = (date: string, owned = '10150', account = la) =>
    breakdownDraft(account, d({ owned, parental: '0', date, touched: ['owned', 'date'] }), DEFAULT_FISCAL_CONFIG, {
      today: '2027-01-05',
    });

  it("un solde du 31 décembre n'efface pas le versement noté en janvier : refusé, avec le bon chemin", () => {
    const b = at('2026-12-31');
    expect(b.changed).toBe(true);
    expect(b.errors.date).toMatch(/Un mouvement est déjà noté le 04\/01\/2027.*Clôture de l'année/);
  });

  it('à la date du jour, ou après le dernier mouvement : accepté', () => {
    expect(at('2027-01-05').errors.date).toBeUndefined();
    expect(at('2027-01-04').errors.date).toBeUndefined();
  });

  it('solde déjà vérifié après cette date, jour à venir, date vide : une phrase chacun', () => {
    const checked: SavingsAccount = { ...la, balanceCheckedAt: '2027-01-05', movements: [la.movements[0]] };
    expect(at('2027-01-03', '10150', checked).errors.date).toContain('Ce solde a déjà été vérifié le 05/01/2027');
    expect(at('2027-01-06').errors.date).toContain("n'est pas encore passé");
    expect(at('').errors.date).toBe('Indiquez la date du relevé.');
  });
});

describe('soldes lus sur une capture', () => {
  const la: SavingsAccount = {
    id: 'la',
    name: 'Livret A',
    institution: 'B',
    type: AccountType.LIVRET_A,
    totalAmount: 15200,
    ownedAmount: 8200,
    parentalCapital: 7000,
    movements: [],
  };
  it('le total de la banque moins la part des parents, qui ne bouge pas ; la saisie en cours des autres comptes reste', () => {
    vi.stubGlobal('sessionStorage', fakeStorage());
    saveStoredDrafts({ lep: d({ owned: '55', touched: ['owned'] }) });
    expect(
      storeCapturedBalances(
        [la],
        [
          { accountId: 'la', total: 15350.5 },
          { accountId: 'inconnu', total: 3 },
        ],
        '2026-12-24',
      ),
    ).toEqual(['Livret A']);
    const drafts = loadStoredDrafts();
    expect(drafts.la).toMatchObject({
      owned: '8350,50',
      parental: '7000',
      bankTotal: '15350,50',
      date: '2026-12-24',
      touched: ['owned', 'bankTotal'],
    });
    expect(breakdownDraft(la, drafts.la, DEFAULT_FISCAL_CONFIG)).toMatchObject({
      ownDiff: 150.5,
      parentalDiff: 0,
      changed: true,
    });
    expect(drafts.lep.owned).toBe('55');
  });
  it('total plus petit que la part des parents : lecture douteuse, pas reprise', () => {
    vi.stubGlobal('sessionStorage', fakeStorage());
    expect(storeCapturedBalances([la], [{ accountId: 'la', total: 300 }], '2026-12-24')).toEqual([]);
    expect(loadStoredDrafts()).toEqual({});
  });

  it('« Total banque » inférieur à la part des parents ou ambigu (« 12.500 ») : erreur dans breakdownDraft (AUDIT-BUG-24)', () => {
    const shared: SavingsAccount = {
      id: 'la',
      name: 'Livret A',
      institution: 'B',
      type: AccountType.LIVRET_A,
      totalAmount: 10000,
      ownedAmount: 7000,
      parentalCapital: 3000,
      movements: [],
    };
    // L'utilisateur avait tapé 10 500 (owned = 7 500) puis se corrige en 2 000 (< 3 000 part des parents).
    const tooLow = breakdownDraft(
      shared,
      d({ owned: '7500', parental: '3000', bankTotal: '2000', touched: ['owned', 'bankTotal'] }),
      DEFAULT_FISCAL_CONFIG,
    );
    expect(tooLow.changed).toBe(true);
    expect(tooLow.errors.bankTotal).toMatch(/inférieur à la part de vos parents/);

    const amb = breakdownDraft(
      shared,
      d({ owned: '7000', parental: '3000', bankTotal: '12.500', touched: ['bankTotal'] }),
      DEFAULT_FISCAL_CONFIG,
    );
    expect(amb.changed).toBe(true);
    expect(amb.errors.bankTotal).toMatch(/« 12\.500 » est ambigu/);
  });
});

describe('ajouter ou retirer un montant sur la feuille', () => {
  const plus = { target: 'owned', sign: 1, amount: '250,10', isCash: false } as const;
  it('ajoute au centime, et compte la différence comme versée', () => {
    expect(adjustDraft(d({ owned: '8200,20', cashFlow: 0 }), plus, false)).toEqual({
      ok: true,
      changes: { owned: '8450,30' },
    });
    expect(
      adjustDraft(d({ parental: '7000' }), { ...plus, target: 'parental', sign: -1, amount: '7000' }, false),
    ).toEqual({
      ok: true,
      changes: { parental: '0' },
    });
  });
  it('refuse un montant vide, nul ou illisible, et une part qui deviendrait négative', () => {
    for (const amount of ['', '0', '-5', 'abc']) expect(adjustDraft(d(), { ...plus, amount }, false).ok).toBe(false);
    expect(adjustDraft(d({ owned: '100' }), { ...plus, sign: -1, amount: '100,01' }, false)).toMatchObject({
      ok: false,
      error: expect.stringContaining('votre part deviendrait négative'),
    });
    expect(adjustDraft(d({ owned: 'abc' }), plus, false).ok).toBe(false);
  });
});
