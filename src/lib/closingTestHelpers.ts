// ================================================
// FILE: src/lib/closingTestHelpers.ts
// Aide pour les tests de la clôture de l'année seulement : jamais importée par l'app. Comptes
// d'exemple, et le trajet complet d'une saisie, de la feuille (yearClosingSheet) aux soldes
// obtenus (commande recordYearClosing).
// ================================================
import { expect } from 'vitest';
import { AccountType, type AccountMovement, type GlobalAppData, type SavingsAccount } from '../types';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { buildClosingSheet, closingQuestion, closingSheetInput, type ClosingDrafts } from './yearClosingSheet';
import { setClosingCheck } from './yearClosing';
import { quickAdd, recordYearClosing, updateBalances } from './commands';
import { applyPatch } from './commands/testHelpers';
import { isSavingsFlow } from './finance';
import { formatISODay } from './dates';
import { must } from './must';

type Config = Partial<GlobalAppData['config']>;

export const initial = (amount: number, date = '2020-01-01'): AccountMovement => ({
  id: 'i',
  date,
  amount,
  label: 'Solde initial',
  type: 'IN',
  tag: 'initial',
});

/** Livret A de 10 000 € à 1,5 % : 150 € d'intérêts calculés. */
export const livret = (over: Partial<SavingsAccount> = {}): SavingsAccount => ({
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

/** Assurance vie : `moves` = versements (+) et retraits (−) datés. */
export const av = (
  start: number,
  moves: [string, number][] = [],
  over: Partial<SavingsAccount> = {},
): SavingsAccount => {
  const total = start + moves.reduce((s, [, n]) => s + n, 0);
  return {
    id: 'av',
    name: 'Assurance vie',
    type: AccountType.ASSURANCE_VIE,
    institution: 'Assureur',
    totalAmount: total,
    ownedAmount: total,
    parentalCapital: 0,
    interestRate: 0,
    openingDate: '2020-01-01',
    totalDeposits: total,
    balanceCheckedAt: '2026-06-01',
    movements: [
      initial(start),
      ...moves.map(([date, n], i): AccountMovement => ({
        id: `v${i}`,
        date,
        amount: Math.abs(n),
        label: n > 0 ? 'Versement' : 'Retrait',
        type: n > 0 ? 'IN' : 'OUT',
      })),
    ],
    ...over,
  };
};

export const data = (accounts: SavingsAccount[], config: Config = {}): GlobalAppData => ({
  accounts,
  expenses: [],
  history: [],
  fiscalConfig: DEFAULT_FISCAL_CONFIG,
  config: { grossAnnual: 0, leisureBudget: 0, projectSavings: 0, taxRateManual: 0, extraMonthlyIncome: 0, ...config },
});
export const drafts = (over: Partial<ClosingDrafts> = {}): ClosingDrafts => ({
  credited: {},
  values: {},
  deposits: {},
  unchanged: [],
  claims: {},
  rates: {},
  ...over,
});
/** Coche générale « Déjà enregistrés ». */
export const NOTED: Config = { yearClosings: setClosingCheck({}, 2026, 'interest') };

type Step = { ok: true; next: { accounts?: SavingsAccount[] } } | { ok: false; error: string };
/** Une commande sur un seul compte ; un refus lève son message. */
export const apply = (a: SavingsAccount, r: Step): SavingsAccount => {
  if (!r.ok) throw new Error(r.error);
  return must(applyPatch({ accounts: [a] }, r.next).accounts[0], 'compte après la commande');
};
/** Ajout rapide (« + »). */
export const deposit = (a: SavingsAccount, amount: number, label: string, date: string, type: 'IN' | 'OUT' = 'IN') =>
  apply(a, quickAdd({ accounts: [a] }, { accountId: a.id, amount, label, date, type }));
/** « Actualiser » : solde total relu à la banque. */
export const reread = (a: SavingsAccount, total: number, date: string) =>
  apply(
    a,
    updateBalances(
      { accounts: [a] },
      {
        updates: [
          {
            accountId: a.id,
            date,
            owned: total - a.parentalCapital,
            parental: a.parentalCapital,
            confirm: true,
            ...(a.totalDeposits !== undefined ? { deposits: a.totalDeposits, cashFlow: 0 } : {}),
          },
        ],
      },
    ),
  );
/** Fiche du compte corrigée (mouvement d'avant les marques). */
export const corrected = (a: SavingsAccount, amount: number, date: string): SavingsAccount => ({
  ...a,
  totalAmount: a.totalAmount + amount,
  ownedAmount: a.ownedAmount + amount,
  balanceCheckedAt: date,
  movements: [
    ...a.movements,
    {
      id: `c${a.movements.length}`,
      date,
      amount: Math.abs(amount),
      label: `Correction de solde (${amount > 0 ? '+' : '-'})`,
      type: amount > 0 ? 'IN' : 'OUT',
      kind: 'adjustment',
    },
  ],
});

export const sum = (a: SavingsAccount, test: (m: AccountMovement) => boolean) =>
  Math.round(a.movements.filter(test).reduce((s, m) => s + (m.type === 'IN' ? m.amount : -m.amount), 0) * 100) / 100;
/** Épargne notée depuis `from`. */
export const savedIn = (a: SavingsAccount, from: string, to = '9999') =>
  sum(a, m => isSavingsFlow(m) && m.date >= from && m.date <= to);
export const interestIn = (a: SavingsAccount) => sum(a, m => m.tag === 'interest');
/** Les mouvements totalisent toujours le solde. */
export const balanced = (a: SavingsAccount) => expect(sum(a, () => true)).toBe(a.totalAmount);

/** Feuille, question et enregistrement à la date `now` (lue à chaque appel : un test peut la changer). */
export const closingAt = (now: () => Date) => {
  const today = () => formatISODay(now());
  const sheet = (a: SavingsAccount, config: Config = {}) => buildClosingSheet(data([a], config), 2026, now());
  return {
    today,
    sheet,
    question: (a: SavingsAccount, d: ClosingDrafts, config: Config = {}) => closingQuestion(sheet(a, config), [a], d),
    /** Refus de la feuille, ou `null`. */
    refusal: (a: SavingsAccount, d: ClosingDrafts, config: Config = {}) => {
      const r = closingSheetInput(sheet(a, config), [a], d, today());
      return 'error' in r ? r.error : null;
    },
    /** De la saisie au compte enregistré ; un refus lève son message. */
    save: (a: SavingsAccount, d: ClosingDrafts, config: Config = {}): SavingsAccount => {
      const r = closingSheetInput(sheet(a, config), [a], d, today());
      if ('error' in r) throw new Error(r.error);
      if (r.input.updates.length === 0) return a;
      const done = recordYearClosing({ accounts: [a] }, r.input);
      if (!done.ok) throw new Error(done.error);
      const after = applyPatch({ accounts: [a] }, done.next).accounts;
      // Annuler rend le compte d'avant, au centime.
      expect(applyPatch({ accounts: after }, done.undo({ accounts: after })).accounts[0]).toMatchObject({
        totalAmount: a.totalAmount,
        ownedAmount: a.ownedAmount,
        movements: a.movements,
      });
      return must(after[0], 'compte après la clôture');
    },
  };
};
