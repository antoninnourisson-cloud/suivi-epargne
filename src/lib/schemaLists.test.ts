// Fichier abîmé (AUDIT-DATA-11) : abonnements, charges, versements automatiques, dons, fiches de paie
// et avis illisibles. migrate() les neutralise, les nomme, et tous les calculs finissent, vite.
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { AccountType, type GlobalAppData, type Subscription } from '../types';
import { buildAgenda, computeYearReview } from './agenda';
import { buildAskSnapshot } from './askSnapshot';
import { auditDocument } from './audit/auditDocument';
import { formatISODay } from './dates';
import {
  cancelDeadline,
  computeMonthlyPay,
  findDueRecurring,
  findDueSubscriptions,
  isSubscriptionRunning,
  nextSubscriptionDate,
  subscriptionYearCost,
  subscriptionsAsExpenses,
} from './finance';
import { upcomingDebits } from './homeAgenda';
import { knownDebits } from './knownDebits';
import { computeLowPoint } from './lowPoint';
import { reviewSubscriptions } from './subscriptionReview';
import { migrate, validateImport } from './schema';
import { UNREADABLE_DAY, unreadableEntries } from './schemaLists';
import { buildTaxReturnChecklist } from './taxReturn';
import { withholdingCheck } from './withholding';
import { buildYearInReview, yearsWithData } from './yearReview';

const NOW = new Date(2026, 9, 14, 9);

describe('migrate() : listes au champ illisible', () => {
  it('abonnement : date vide, fréquence inconnue en pause, montant en texte lu, le reste gardé', () => {
    const { subscriptions } = migrate({
      subscriptions: [
        {
          id: 'a',
          name: 'Salle',
          amount: '29,90',
          debitAccount: 'BP',
          frequency: 'monthly',
          anchorDate: '05/01/2026',
          active: true,
          futur: 1,
        },
        {
          id: 'b',
          name: 'Presse',
          amount: '12.5',
          debitAccount: 'BP',
          frequency: 'mensuel',
          anchorDate: '2026-02-30',
          active: true,
          payments: 1e9,
          noticeDays: -3,
          share: 'x',
          reviewedAt: 'hier',
          priceHistory: [{ date: '2026-01-01', amount: '10' }, null, { date: 'hier', amount: 9 }],
        },
        { name: null, amount: 5, frequency: 'yearly', anchorDate: '1998-05-01', active: true },
        {
          id: 'd',
          name: 'Box',
          amount: 'trente',
          debitAccount: 'BP',
          frequency: 'monthly',
          anchorDate: '2026-01-05',
          active: true,
        },
        null,
        'abîmé',
      ],
    });
    expect(subscriptions).toEqual([
      {
        id: 'a',
        name: 'Salle',
        amount: 29.9,
        debitAccount: 'BP',
        frequency: 'monthly',
        anchorDate: '',
        active: true,
        futur: 1,
      },
      {
        id: 'b',
        name: 'Presse',
        amount: 12.5,
        debitAccount: 'BP',
        frequency: 'monthly',
        anchorDate: '',
        active: false,
        priceHistory: [{ date: '2026-01-01', amount: 10 }],
      },
      {
        id: 'abonnement-3',
        name: 'Abonnement',
        amount: 5,
        debitAccount: '',
        frequency: 'yearly',
        anchorDate: '1998-05-01',
        active: true,
      },
      {
        id: 'd',
        name: 'Box',
        amount: 0,
        debitAccount: 'BP',
        frequency: 'monthly',
        anchorDate: '2026-01-05',
        active: false,
      },
    ]);
  });

  it('charge, versement automatique, don, fiche de paie, avis', () => {
    const m = migrate({
      expenses: [
        { id: 'e', name: 'Loyer', amount: '800' },
        { id: 'f', name: 'Gaz', amount: {} },
      ],
      recurringMovements: [
        { id: 'r', accountId: 'la', label: 'Épargne', amount: 100, type: 'IN', dayOfMonth: 42, active: true },
        { id: 's', accountId: 'la', label: 'Perdu', amount: 100, type: 'IN', dayOfMonth: 'cinq', active: true },
      ],
      donations: [
        { id: 'd', date: 12, amount: '40', organization: 'Asso', rate: '75' },
        { id: 'g', date: '2026-02-30', amount: 10, organization: 'Autre', rate: 66, receiptReceived: true, note: 3 },
      ],
      payslips: [
        {
          id: 'p',
          fileName: 'Août.pdf',
          reviewed: true,
          extracted: { netPaid: '2000', grossAmount: 'abc', period: 8 },
        },
        { id: 'q', extracted: 'abîmé' },
      ],
      config: { taxNoticeBalances: { 2026: { amount: 100, dueDate: '2026-13-45' } } },
    });
    expect(m.expenses.map(e => e.amount)).toEqual([800, 0]);
    expect(m.recurringMovements.map(r => [r.dayOfMonth, r.active])).toEqual([
      [31, true],
      [1, false],
    ]);
    expect(m.donations).toEqual([
      { id: 'd', date: UNREADABLE_DAY, amount: 40, organization: 'Asso', rate: 75, receiptReceived: false },
      { id: 'g', date: '2026-02-30', amount: 10, organization: 'Autre', rate: 66, receiptReceived: true },
    ]);
    expect(m.payslips[0].extracted).toEqual({ netPaid: 2000 });
    expect(m.payslips[1]).toMatchObject({ fileName: 'Fiche de paie', extracted: {} });
    expect(() => buildAgenda(m, NOW)).not.toThrow();
  });

  it('compte : ouverture, échéance, anciens taux et identifiants illisibles neutralisés, 1998 gardé', () => {
    const [a, b] = migrate({
      accounts: [
        {
          id: 'pel',
          name: 'PEL',
          type: AccountType.LIVRET_A,
          ownedAmount: 10,
          parentalCapital: 0,
          openingDate: '1998-05-01',
          contractEndDate: '2027-13-01',
          tags: ['a', 3],
          rateHistory: [{ date: '1999-01-01', rate: '3.5' }, { date: 'hier', rate: 2 }, null],
          movements: [{ date: '2026-01-05', amount: 10, type: 'IN' }],
        },
        { name: 'Sans type', ownedAmount: 1, openingDate: 'hier', rateHistory: 'abîmé', movements: [] },
      ],
    }).accounts;
    expect(a).toMatchObject({
      openingDate: '1998-05-01',
      tags: ['a'],
      rateHistory: [{ date: '1999-01-01', rate: 3.5 }],
      movements: [{ id: 'pel:mouvement-1', label: '' }],
    });
    expect(a.contractEndDate).toBeUndefined();
    expect(b).toMatchObject({ id: 'compte-2', type: AccountType.AUTRE });
    expect([b.openingDate, b.rateHistory]).toEqual([undefined, undefined]);
  });

  it('nomme chaque entrée illisible, sans refuser le fichier', () => {
    const raw = {
      accounts: [],
      subscriptions: [{ name: 'Salle', amount: 30, frequency: 'monthly', anchorDate: '05/01/2026', active: true }, 7],
      expenses: [{ name: 'Loyer', amount: 'x' }],
      donations: [{ organization: 'Asso', amount: 1, date: '2026-01-02' }],
    };
    expect(validateImport(raw)).toEqual([]);
    expect(unreadableEntries(raw)).toEqual([
      'Charge « Loyer » : montant',
      'Abonnement illisible',
      'Abonnement « Salle » : date',
    ]);
    expect(unreadableEntries(null)).toEqual([]);
    expect(unreadableEntries({ accounts: [] })).toEqual([]);
  });
});

describe('nextSubscriptionDate : date ou fréquence illisible', () => {
  const sub = (over: object): Subscription => ({
    id: 's',
    name: 'Salle',
    amount: 30,
    debitAccount: '',
    frequency: 'monthly',
    anchorDate: '2026-01-05',
    active: true,
    ...over,
  });
  it('rend la main tout de suite, sans date inventée', () => {
    for (const anchorDate of ['05/01/2026', '', '2026-02-30', '0000-00-00']) {
      const s = sub({ anchorDate, payments: 3, noticeDays: 30, frequency: 'yearly' });
      expect(nextSubscriptionDate(s, NOW)).toBeUndefined();
      expect(cancelDeadline(s, NOW)).toBeUndefined();
      expect(findDueSubscriptions([s], NOW)).toEqual([]);
      expect(upcomingDebits([s], NOW, 60)).toEqual([]);
      expect(isSubscriptionRunning(s, NOW)).toBe(true);
    }
    expect(() => nextSubscriptionDate(sub({ frequency: 'mensuel' }), NOW)).not.toThrow();
  });
  it('sans date, un abonnement mensuel compte toujours dans le budget', () => {
    expect(subscriptionsAsExpenses([sub({ anchorDate: '' })], NOW)).toMatchObject([{ amount: 30 }]);
  });
});

const loose = fc.oneof(
  fc.integer({ min: -5000, max: 5000 }),
  fc.integer({ min: 0, max: 99_999 }).map(n => String(n / 100)),
  fc.constantFrom('', 'abc', '12,5', null, undefined, true, 1e12, [], {}),
);
const day = fc.date({ min: new Date(2020, 0, 1), max: new Date(2028, 11, 31), noInvalidDate: true }).map(formatISODay);
const looseDay = fc.oneof(
  { weight: 3, arbitrary: day },
  {
    weight: 2,
    arbitrary: fc.constantFrom(
      '05/01/2026',
      '2026-13-45',
      '2026-02-30',
      '0000-00-00',
      '1970-01-01',
      '9999-12-31',
      '',
      null,
      20260105,
      {},
    ),
  },
);
const text = fc.oneof(fc.string({ maxLength: 12 }), fc.constantFrom(null, undefined, 3, {}));
const flag = fc.oneof(fc.boolean(), fc.constantFrom('oui', null));
const listOf = (fields: Record<string, fc.Arbitrary<unknown>>) =>
  fc.oneof(
    {
      weight: 9,
      arbitrary: fc.array(
        fc.oneof(
          { weight: 9, arbitrary: fc.record(fields, { requiredKeys: [] }) },
          { weight: 1, arbitrary: fc.constantFrom(null, 'abîmé', 4) },
        ),
        { maxLength: 4 },
      ),
    },
    { weight: 1, arbitrary: fc.constantFrom(null, 'abîmé', undefined) },
  );
const damaged = fc.record(
  {
    accounts: listOf({
      id: fc.constantFrom('la', 'cc', undefined),
      name: text,
      type: fc.constantFrom(
        AccountType.LIVRET_A,
        AccountType.COMPTE_COURANT,
        AccountType.ASSURANCE_VIE,
        'Autre chose',
        null,
      ),
      institution: text,
      ownedAmount: loose,
      parentalCapital: loose,
      totalDeposits: loose,
      interestRate: loose,
      openingDate: looseDay,
      contractEndDate: looseDay,
      balanceCheckedAt: looseDay,
      rateHistory: listOf({ date: looseDay, rate: loose }),
      tags: fc.constantFrom(undefined, 'x', [1]),
      movements: listOf({
        id: text,
        date: looseDay,
        amount: loose,
        type: fc.constantFrom('IN', 'OUT', 'x'),
        label: text,
        linkId: fc.constantFrom('v1', 'v2', 3, undefined),
        payId: text,
        tag: fc.constantFrom('initial', 'interest', 9, undefined),
      }),
    }),
    subscriptions: listOf({
      id: text,
      name: text,
      amount: loose,
      debitAccount: text,
      frequency: fc.constantFrom('weekly', 'monthly', 'quarterly', 'yearly', 'mensuel', null, 'constructor'),
      anchorDate: looseDay,
      active: flag,
      payments: loose,
      noticeDays: loose,
      share: loose,
      reviewedAt: looseDay,
      priceHistory: listOf({ date: looseDay, amount: loose }),
    }),
    expenses: listOf({ id: text, name: text, amount: loose }),
    recurringMovements: listOf({
      id: text,
      accountId: fc.constantFrom('la', 'cc', null, 3),
      label: text,
      amount: loose,
      type: fc.constantFrom('IN', 'OUT', null),
      dayOfMonth: loose,
      active: flag,
    }),
    donations: listOf({
      id: text,
      date: looseDay,
      amount: loose,
      organization: text,
      rate: loose,
      receiptReceived: flag,
    }),
    payslips: listOf({
      id: text,
      fileName: text,
      addedAt: looseDay,
      reviewed: flag,
      extracted: fc.oneof(
        fc.record(
          {
            period: fc.constantFrom('2026-09', '2026-13', 'août', 9),
            netPaid: loose,
            netTaxable: loose,
            grossAmount: loose,
            incomeTaxWithheld: loose,
          },
          { requiredKeys: [] },
        ),
        fc.constant('abîmé'),
      ),
    }),
    config: fc.record(
      {
        paydayDay: loose,
        paydayAmount: loose,
        grossAnnual: loose,
        payAccountId: fc.constantFrom('cc', 4),
        trackingStartDate: looseDay,
        taxNoticeBalances: fc.oneof(
          fc.constantFrom(null, 'abîmé'),
          fc.dictionary(
            fc.constantFrom('2025', '2026', 'x'),
            fc.record({ amount: loose, dueDate: looseDay, date: looseDay }, { requiredKeys: [] }),
          ),
        ),
      },
      { requiredKeys: [] },
    ),
  },
  { requiredKeys: [] },
);

/** Tous les calculs qui parcourent ces listes. */
const everything = (d: GlobalAppData & ReturnType<typeof migrate>) => ({
  agenda: buildAgenda(d, NOW),
  year: computeYearReview(d, 2026, NOW),
  review: buildYearInReview(d, 2026, NOW),
  years: yearsWithData(d, NOW),
  low: computeLowPoint(d, '2026-10-14'),
  debits: knownDebits(d, { from: '2026-10-01', to: '2026-10-31', savingsMonth: '2026-10' }),
  soon: upcomingDebits(d.subscriptions, NOW, 30),
  costs: d.subscriptions.map(s => subscriptionYearCost(s, NOW)),
  revue: reviewSubscriptions(d.subscriptions, 2000, NOW),
  dues: findDueSubscriptions(d.subscriptions, NOW),
  recurring: findDueRecurring(d.recurringMovements, d.accounts, NOW),
  pay: computeMonthlyPay(d),
  tax: buildTaxReturnChecklist(d, 2026),
  source: withholdingCheck(d.payslips, d.donations, d.fiscalConfig, 2026),
  audit: auditDocument(d),
  charges: d.expenses.reduce((sum, e) => sum + e.amount, 0),
});
const notFinite = (v: unknown, path = ''): string[] => {
  if (typeof v === 'number') return Number.isFinite(v) ? [] : [path];
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? [path] : [];
  if (Array.isArray(v)) return v.flatMap((x, i) => notFinite(x, `${path}[${i}]`));
  return v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => notFinite(x, `${path}.${k}`)) : [];
};

describe('fichiers abîmés tirés au hasard', () => {
  it('migrate() est stable, puis tous les calculs finissent sans exception ni NaN, en moins d’une seconde', () => {
    fc.assert(
      fc.property(damaged, raw => {
        const began = performance.now();
        const d = migrate(raw);
        expect(migrate(d)).toEqual(d);
        expect(unreadableEntries(d).filter(p => !/ : (date|jour|compte|sens)/.test(p))).toEqual([]);
        const all = everything(d);
        expect(notFinite(all)).toEqual([]);
        expect(typeof all.charges).toBe('number');
        expect(buildAskSnapshot(d, NOW).json).not.toMatch(/NaN|undefined|Infinity/);
        expect(performance.now() - began).toBeLessThan(1000);
      }),
      {
        numRuns: 400,
        // Tiré par la CI le 1er janvier 2027 : un retrait énorme a presque vidé le compte (un centime resté).
        examples: [
          [
            {
              accounts: [
                {
                  type: 'Assurance Vie',
                  parentalCapital: 1,
                  totalDeposits: 1e12,
                  movements: [{ date: '2020-01-01', amount: 1e12, type: 'OUT' }],
                },
              ],
            },
          ],
        ],
      },
    );
  }, 60_000);
});
