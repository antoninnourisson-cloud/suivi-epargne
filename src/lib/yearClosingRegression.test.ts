// Clôture de l'année juste (lot 1.1) : ce qui n'a pas été saisi ou confirmé n'est jamais
// enregistré, un intérêt n'est compté qu'une fois, après impôt. Un bloc par constat de l'audit,
// de la feuille (lib/yearClosingSheet) jusqu'aux soldes obtenus (commande recordYearClosing).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AccountType, type AccountMovement, type GlobalAppData, type SavingsAccount } from '../types';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import {
  buildClosingSheet,
  closingOddAmounts,
  closingSheetInput,
  creditedText,
  interestGap,
  stepFilledOnScreen,
  type ClosingDrafts,
} from './yearClosingSheet';
import { buildYearClosing, closingInterestRows, setClosingCheck } from './yearClosing';
import { quickAdd, recordYearClosing } from './commands';
import { applyPatch } from './commands/testHelpers';
import { computeMonthSavedAmount, isSavingsFlow, suggestCreditedInterest } from './finance';
import { lastBalanceCheck } from './freshness';

const JAN = new Date(2027, 0, 10, 12);
const TODAY = '2027-01-10';
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(JAN);
});
afterEach(() => {
  vi.useRealTimers();
});

const initial = (amount: number): AccountMovement => ({
  id: 'i',
  date: '2020-01-01',
  amount,
  label: 'Solde initial',
  type: 'IN',
  tag: 'initial',
});
/** Livret A de 10 000 € à 1,5 % : 150 € d'intérêts attendus. */
const livret = (over: Partial<SavingsAccount> = {}): SavingsAccount => ({
  id: 'la',
  name: 'Livret A',
  type: AccountType.LIVRET_A,
  institution: 'Banque',
  totalAmount: 10000,
  ownedAmount: 10000,
  parentalCapital: 0,
  interestRate: 1.5,
  openingDate: '2020-01-01',
  balanceCheckedAt: '2026-12-10',
  movements: [initial(10000)],
  ...over,
});
/** Le même livret après un mouvement de janvier. */
const livretWith = (m: Omit<AccountMovement, 'id' | 'type'> & { type?: 'IN' | 'OUT' }): SavingsAccount => {
  const total = 10000 + (m.type === 'OUT' ? -m.amount : m.amount);
  return livret({ totalAmount: total, ownedAmount: total, movements: [initial(10000), { id: 'm', type: 'IN', ...m }] });
};
const data = (accounts: SavingsAccount[], config: Partial<GlobalAppData['config']> = {}): GlobalAppData => ({
  accounts,
  expenses: [],
  history: [],
  fiscalConfig: DEFAULT_FISCAL_CONFIG,
  config: { grossAnnual: 0, leisureBudget: 0, projectSavings: 0, taxRateManual: 0, extraMonthlyIncome: 0, ...config },
});
const drafts = (over: Partial<ClosingDrafts> = {}): ClosingDrafts => ({
  credited: {},
  values: {},
  deposits: {},
  unchanged: [],
  claims: {},
  rates: {},
  ...over,
});
const NOTED = { yearClosings: setClosingCheck({}, 2026, 'interest') };

/** De la saisie aux comptes enregistrés ; `updates` : ce qui est parti. Rien à enregistrer : les comptes tels quels. */
const save = (accounts: SavingsAccount[], d: ClosingDrafts, config: Partial<GlobalAppData['config']> = {}) => {
  const model = buildClosingSheet(data(accounts, config), 2026, JAN);
  const r = closingSheetInput(model, accounts, d, TODAY);
  if ('error' in r) throw new Error(r.error);
  if (r.input.updates.length === 0) return { model, updates: r.input.updates, accounts, message: null };
  const done = recordYearClosing({ accounts }, r.input);
  if (!done.ok && done.code !== 'nothing-to-do') throw new Error(done.error);
  return {
    model,
    updates: r.input.updates,
    accounts: done.ok ? applyPatch({ accounts }, done.next).accounts! : accounts,
    message: done.ok ? done.message : null,
  };
};
const added = (before: SavingsAccount, after: SavingsAccount) =>
  after.movements
    .slice(before.movements.length)
    .map(m => [m.date, m.label, m.type === 'IN' ? m.amount : -m.amount, isSavingsFlow(m)]);

describe('AUDIT-FIN-01 : seul ce qui a été saisi est enregistré', () => {
  const ldds = () =>
    livret({
      id: 'ldds',
      name: 'LDDS',
      type: AccountType.LDDS,
      totalAmount: 12000,
      ownedAmount: 12000,
      movements: [initial(12000)],
    });

  it('feuille ouverte sans rien toucher : aucune mise à jour', () => {
    expect(save([livret(), ldds()], drafts()).updates).toEqual([]);
  });

  it("deux livrets, un seul rempli : l'autre garde son solde, ses mouvements et sa date de vérification", () => {
    const before = [livret(), ldds()];
    const r = save(before, drafts({ credited: { la: '148,20' }, unchanged: ['la'] }));
    expect(r.updates.map(u => u.accountId)).toEqual(['la']);
    expect(r.accounts[0]).toMatchObject({ totalAmount: 10148.2, balanceCheckedAt: '2026-12-31' });
    expect(r.accounts[1]).toBe(before[1]);
    expect(r.message).toBe('Solde de 1 compte et intérêt de 1 compte enregistrés');
  });

  it("intérêt saisi seul : le solde n'est pas noté comme vérifié, et le message ne parle pas de solde", () => {
    const r = save([livret()], drafts({ credited: { la: '148,20' } }));
    expect(r.accounts[0]).toMatchObject({ totalAmount: 10148.2, balanceCheckedAt: '2026-12-10' });
    expect(lastBalanceCheck(r.accounts[0], TODAY)).toBe('2026-12-10');
    expect(r.message).toBe('Intérêt de 1 compte enregistré');
    const steps = buildYearClosing(data(r.accounts), 2026, JAN).steps;
    expect(steps.find(s => s.id === 'interest')!.done).toBe(true);
    expect(steps.find(s => s.id === 'balances')!.done).toBe(false);
  });

  it("une seule définition de « saisi » : ce que l'écran compte comme rempli est ce qui est enregistré", () => {
    const accounts = [livret()];
    const model = buildClosingSheet(data(accounts), 2026, JAN);
    for (const d of [
      drafts(),
      drafts({ credited: { la: '150' } }),
      drafts({ unchanged: ['la'] }),
      drafts({ values: { la: '10 150' } }),
    ]) {
      const r = closingSheetInput(model, accounts, d, TODAY);
      if ('error' in r) throw new Error(r.error);
      expect(stepFilledOnScreen(model, 'interest', d)).toBe(r.input.updates.some(u => (u.interest ?? 0) > 0));
    }
  });
});

describe('AUDIT-FIN-02 : « Déjà enregistrés » coché', () => {
  it("aucun mouvement d'intérêts, quel que soit le reste de la saisie", () => {
    const accounts = [livret()];
    expect(save(accounts, drafts(), NOTED).updates).toEqual([]);
    expect(save(accounts, drafts({ credited: { la: '150' } }), NOTED).updates).toEqual([]);
    expect(added(accounts[0], save(accounts, drafts({ unchanged: ['la'] }), NOTED).accounts[0])).toEqual([]);
    expect(added(accounts[0], save(accounts, drafts({ values: { la: '10 200' } }), NOTED).accounts[0])).toEqual([
      ['2026-12-31', 'Actualisation (+)', 200, true],
    ]);
  });

  it('intérêts notés en janvier sous un autre nom, puis solde de la banque saisi : rien ne s’ajoute', () => {
    const account = livretWith({ date: '2027-01-04', amount: 150, label: 'Virement banque' });
    const r = save([account], drafts({ values: { la: '10 150' } }), NOTED);
    expect(added(account, r.accounts[0])).toEqual([]);
    expect(r.accounts[0]).toMatchObject({ totalAmount: 10150, balanceCheckedAt: '2026-12-31' });
  });
});

describe('AUDIT-FIN-03 : intérêts notés en janvier, puis solde du 31 décembre saisi', () => {
  it("dépôt « Intérêts 2026 » de l'ajout rapide : solde proposé 10 150 €, et rien de plus une fois saisi", () => {
    const start = [livret()];
    const noted = quickAdd(
      { accounts: start },
      { accountId: 'la', amount: 150, type: 'IN', label: 'Intérêts 2026', date: '2027-01-05' },
    );
    if (!noted.ok) throw new Error(noted.error);
    const [account] = applyPatch({ accounts: start }, noted.next).accounts!;
    // L'écart était compté en décembre, à la date du relevé : c'est ce mois-là qu'on regarde.
    const DEC = new Date(2026, 11, 31, 12);
    const saved = computeMonthSavedAmount([account], DEC);
    const r = save([account], drafts({ values: { la: '10 150' } }));
    expect(r.model.balances[0].atYearEnd).toBe(10150);
    expect(added(account, r.accounts[0])).toEqual([]);
    expect(r.accounts[0]).toMatchObject({ totalAmount: 10150, balanceCheckedAt: '2026-12-31' });
    expect(computeMonthSavedAmount(r.accounts, DEC)).toBe(saved);
  });

  it('correction de +150 € du 5 janvier : même résultat', () => {
    const account = livretWith({
      date: '2027-01-05',
      amount: 150,
      label: 'Correction de solde (+)',
      kind: 'adjustment',
    });
    const r = save([account], drafts({ values: { la: '10 150' } }));
    expect(added(account, r.accounts[0])).toEqual([
      ['2026-12-31', 'Intérêts 2026', 150, false],
      ['2027-01-05', 'Reprise sur le solde relu (-)', -150, false],
    ]);
    expect(r.accounts[0].totalAmount).toBe(10150);
  });

  it("le relevé de la banque dit 10 148 € : l'écart de 2 € est retiré, l'intérêt noté reste", () => {
    const account = livretWith({ date: '2027-01-05', amount: 150, label: 'Intérêts 2026', kind: 'adjustment' });
    const r = save([account], drafts({ values: { la: '10 148' } }));
    expect(r.accounts[0].totalAmount).toBe(10148);
  });

  it("solde déjà recalé en janvier d'un montant quelconque : le retaper ne change pas le solde du jour", () => {
    const up = livretWith({ date: '2027-01-04', amount: 1000, label: 'Correction de solde (+)', kind: 'adjustment' });
    expect(save([up], drafts({ values: { la: '11 000' } })).accounts[0].totalAmount).toBe(11000);
    const down = livretWith({
      date: '2027-01-04',
      amount: 30,
      type: 'OUT',
      label: 'Correction de solde (-)',
      kind: 'adjustment',
    });
    // Aucune hausse : la feuille demande d'abord ce que la banque a crédité.
    expect(() => save([down], drafts({ values: { la: '9 970' } }))).toThrow(
      /ne comprend pas les 150,00\s€ d'intérêts calculés/,
    );
    expect(save([down], drafts({ credited: { la: '0' }, values: { la: '9 970' } })).accounts[0].totalAmount).toBe(9970);
    // Placement actualisé le 2 janvier avec la valeur du relevé.
    const pea = livret({
      id: 'pea',
      name: 'PEA',
      type: AccountType.PEA,
      interestRate: 0,
      totalAmount: 6600,
      ownedAmount: 6600,
      totalDeposits: 6000,
      movements: [
        initial(6500),
        { id: 'v', date: '2027-01-02', amount: 100, label: 'Valorisation (+)', type: 'IN', kind: 'valuation' },
      ],
    });
    const r = save([pea], drafts({ values: { pea: '6 600' } }));
    expect(r.model.statements[0].atYearEnd).toBe(6500);
    expect(r.accounts[0].totalAmount).toBe(6600);
  });

  it('un vrai versement de janvier ne change pas le solde du 31 décembre', () => {
    const account = livretWith({ date: '2027-01-05', amount: 300, label: 'Virement de paie' });
    const r = save([account], drafts({ values: { la: '10 150' } }));
    expect(r.model.balances[0].atYearEnd).toBe(10000);
    expect(r.accounts[0].totalAmount).toBe(10450);
    expect(added(account, r.accounts[0])).toEqual([['2026-12-31', 'Intérêts 2026', 150, false]]);
  });
});

describe('AUDIT-FIN-04 : intérêts imposés proposés après impôt', () => {
  const taxed = (type: AccountType, interestRate: number, openingDate?: string) =>
    livret({ type, interestRate, openingDate });
  const proposal = (a: SavingsAccount) => suggestCreditedInterest(a, '2027-01-05', DEFAULT_FISCAL_CONFIG)?.amount;

  it.each([
    ['Livret bancaire à 2 %', taxed(AccountType.LIVRET_BANCAIRE, 2, '2021-01-01'), 137.2],
    ['CEL ouvert depuis 2018', taxed(AccountType.CEL, 1.5, '2019-01-01'), 102.9],
    ['CEL ouvert avant 2018 (prélèvements sociaux seulement)', taxed(AccountType.CEL, 1.5, '2015-01-01'), 124.2],
    ['PEL ouvert depuis 2018', taxed(AccountType.PEL, 1.75, '2020-01-01'), 120.05],
    ['PEL ouvert avant 2018, moins de 12 ans', taxed(AccountType.PEL, 2, '2016-06-01'), 165.6],
    ['PEL ouvert avant 2018, plus de 12 ans', taxed(AccountType.PEL, 2, '2013-06-01'), 137.2],
    ['Livret A, sans impôt', livret(), 150],
  ])('%s', (_name, account, expected) => {
    expect(proposal(account)).toBe(expected);
    // Même montant dans la liste et dans la feuille de clôture.
    expect(closingInterestRows(data([account]), 2026, JAN)[0].pending?.amount).toBe(expected);
    expect(buildClosingSheet(data([account]), 2026, JAN).interest[0].computed).toBe(expected);
  });

  it("l'écart d'un compte imposé cite l'impôt ; celui d'un Livret A, non", () => {
    expect(interestGap(137.2, 174.4, true).causes).toMatch(/dispense d'acompte/);
    expect(interestGap(150, 100, false).causes).toMatch(/quinzaine/);
    expect(interestGap(150, 100, false).causes).not.toMatch(/acompte/);
  });

  it('la feuille dit que le montant est net', () => {
    const note = (a: SavingsAccount) => buildClosingSheet(data([a]), 2026, JAN).interest[0].taxNote;
    expect(note(taxed(AccountType.LIVRET_BANCAIRE, 2))).toBe('après impôt et prélèvements sociaux');
    expect(note(taxed(AccountType.CEL, 1.5, '2015-01-01'))).toBe('après prélèvements sociaux');
    expect(note(livret())).toBeNull();
  });
});

describe('AUDIT-FIN-05 : une correction n’est pas un intérêt enregistré', () => {
  it('correction de 0,50 € le 31 décembre, avant le crédit : les 150 € restent à enregistrer, comme dans « Actualiser »', () => {
    const account = livretWith({
      date: '2026-12-31',
      amount: 0.5,
      label: 'Correction de solde (+)',
      kind: 'adjustment',
    });
    expect(closingInterestRows(data([account]), 2026, JAN)[0]).toMatchObject({
      recorded: 0,
      pending: { year: 2026, amount: 150 },
    });
    expect(suggestCreditedInterest(account, TODAY, DEFAULT_FISCAL_CONFIG)).toMatchObject({ amount: 150 });
    // Le solde a été corrigé le 31 décembre : il est déjà vérifié, seuls les intérêts restent à noter.
    const r = save([account], drafts({ credited: { la: '150' } }));
    expect(r.accounts[0].totalAmount).toBe(10150.5);
  });

  it('correction de +1 000 € : jamais annoncée comme 1 000 € d’intérêts', () => {
    const account = livretWith({
      date: '2027-01-04',
      amount: 1000,
      label: 'Correction de solde (+)',
      kind: 'adjustment',
    });
    expect(closingInterestRows(data([account]), 2026, JAN)[0]).toMatchObject({ recorded: 0, pending: { amount: 150 } });
    const item = buildYearClosing(data([account]), 2026, JAN).steps.find(s => s.id === 'interest')!.items[0];
    expect(item).toMatchObject({ done: false, detail: expect.stringMatching(/^150,00\s€ attendus : à enregistrer$/) });
  });

  it('« Intérêts 2026 » de 148 € : la ligne est faite, aucun écart reproposé', () => {
    const account = livretWith({ date: '2027-01-05', amount: 148, label: 'Intérêts 2026', kind: 'adjustment' });
    expect(closingInterestRows(data([account]), 2026, JAN)[0]).toMatchObject({ recorded: 148, pending: null });
  });

  it('un mouvement marqué « intérêts » reste reconnu une fois renommé ; les intérêts d’une autre année ne comptent pas', () => {
    const renamed = livretWith({
      date: '2027-01-05',
      amount: 148,
      label: 'Banque',
      kind: 'adjustment',
      tag: 'interest',
    });
    expect(closingInterestRows(data([renamed]), 2026, JAN)[0]).toMatchObject({ recorded: 148, pending: null });
    const older = livretWith({ date: '2027-01-05', amount: 90, label: 'Intérêts 2025', kind: 'adjustment' });
    expect(closingInterestRows(data([older]), 2026, JAN)[0]).toMatchObject({ recorded: 0, pending: { amount: 150 } });
  });
});

describe('AUDIT-FIN-06 : « Versements 2026 » ne déduit pas les retraits', () => {
  const av = (moves: [string, number][]): SavingsAccount =>
    livret({
      id: 'av',
      name: 'Assurance vie',
      type: AccountType.ASSURANCE_VIE,
      interestRate: 0,
      totalAmount: 5700,
      ownedAmount: 5700,
      totalDeposits: 5500,
      movements: [
        initial(5000),
        ...moves.map(([date, n], i): AccountMovement => ({
          id: `v${i}`,
          date,
          amount: Math.abs(n),
          label: n > 0 ? 'Versement' : 'Retrait',
          type: n > 0 ? 'IN' : 'OUT',
        })),
      ],
    });

  it('1 200 € versés, 500 € retirés : champ à 1 200 €, retraits à part ; saisir 1 200 € ne crée aucun versement', () => {
    const account = av([
      ['2026-03-01', 1200],
      ['2026-08-01', -500],
    ]);
    const r = save([account], drafts({ values: { av: '5 850' }, deposits: { av: '1 200' } }));
    expect(r.model.statements[0]).toMatchObject({ depositsOfYear: 1200, withdrawalsOfYear: 500 });
    expect(added(account, r.accounts[0])).toEqual([['2026-12-31', 'Valorisation (+)', 150, false]]);
    expect(r.accounts[0]).toMatchObject({ totalAmount: 5850, totalDeposits: 5500 });
  });

  it('retraits supérieurs aux versements : le champ n’est jamais négatif', () => {
    const line = buildClosingSheet(
      data([
        av([
          ['2026-03-01', 200],
          ['2026-08-01', -500],
        ]),
      ]),
      2026,
      JAN,
    ).statements[0];
    expect(line).toMatchObject({ depositsOfYear: 200, withdrawalsOfYear: 500 });
  });

  it('versement oublié, seul : compté comme versement, sans noter la valeur comme vérifiée', () => {
    const account = av([['2026-03-01', 1200]]);
    const r = save([account], drafts({ deposits: { av: '1 500' } }));
    expect(added(account, r.accounts[0])).toEqual([['2026-12-31', 'Versement (+)', 300, true]]);
    expect(r.accounts[0]).toMatchObject({ totalDeposits: 5800, balanceCheckedAt: '2026-12-10' });
    expect(r.message).toBe('Versements de 1 compte enregistrés');
  });

  it("versement noté en trop : les versements cumulés baissent d'autant", () => {
    const account = av([['2026-03-01', 1200]]);
    const r = save([account], drafts({ values: { av: '5 700' }, deposits: { av: '1 000' } }));
    expect(r.accounts[0]).toMatchObject({ totalAmount: 5700, totalDeposits: 5300 });
  });
});

describe('AUDIT-DATA-06 : montants invraisemblables', () => {
  const odd = (accounts: SavingsAccount[], d: ClosingDrafts) =>
    closingOddAmounts(buildClosingSheet(data(accounts), 2026, JAN), accounts, d).map(o => [o.name, o.amount]);

  it('solde à zéro ou dix fois trop grand, intérêts dix fois trop grands : à confirmer', () => {
    const big = [livret({ totalAmount: 20000, ownedAmount: 20000, movements: [initial(20000)] })];
    expect(odd(big, drafts({ values: { la: '0' } }))).toEqual([['Livret A, au 31 décembre', 0]]);
    expect(odd(big, drafts({ values: { la: '203 000' } }))).toEqual([['Livret A, au 31 décembre', 203000]]);
    expect(odd(big, drafts({ credited: { la: '3 000' } }))).toEqual([['Livret A, intérêts 2026', 3000]]);
  });

  it("0 € d'intérêts, un solde proche ou rien du tout : aucune question", () => {
    expect(odd([livret()], drafts({ credited: { la: '0' } }))).toEqual([]);
    expect(odd([livret()], drafts({ values: { la: '10 150' } }))).toEqual([]);
    expect(odd([livret()], drafts())).toEqual([]);
  });
});

describe('solde saisi et intérêts calculés qui ne collent pas', () => {
  it('hausse plus petite que le calcul : les intérêts non touchés s’y limitent, comme dans « Actualiser »', () => {
    const r = save([livret()], drafts({ values: { la: '10 148' } }));
    expect(added(livret(), r.accounts[0])).toEqual([['2026-12-31', 'Intérêts 2026', 148, false]]);
  });

  it('solde sans aucune hausse : refus qui dit quoi faire ; 0 € d’intérêts saisi passe', () => {
    const accounts = [livret()];
    const model = buildClosingSheet(data(accounts), 2026, JAN);
    expect(closingSheetInput(model, accounts, drafts({ values: { la: '10 000' } }), TODAY)).toEqual({
      error: expect.stringMatching(
        /^Livret A : le solde saisi \(10\s000,00\s€\) ne comprend pas les 150,00\s€ d'intérêts calculés\./,
      ),
    });
    expect(save(accounts, drafts({ values: { la: '10 000' }, credited: { la: '0' } })).accounts[0].totalAmount).toBe(
      10000,
    );
  });

  it('au centime près : 0,01 € et centimes impairs', () => {
    const r = save([livret()], drafts({ values: { la: '10 150,01' }, credited: { la: creditedText(150) } }));
    expect(added(livret(), r.accounts[0])).toEqual([
      ['2026-12-31', 'Intérêts 2026', 150, false],
      ['2026-12-31', 'Actualisation (+)', 0.01, true],
    ]);
    expect(r.accounts[0].totalAmount).toBe(10150.01);
  });
});
