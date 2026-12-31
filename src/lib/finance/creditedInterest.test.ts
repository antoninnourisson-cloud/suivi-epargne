// Intérêts affichés : ce que la banque verse, le même montant sur chaque écran (AUDIT-FIN-33).
import { describe, expect, it } from 'vitest';
import { DEFAULT_FISCAL_CONFIG } from '../../constants';
import { AccountType, type AccountMovement, type GlobalAppData, type SavingsAccount } from '../../types';
import { computeYearReview } from '../agenda';
import { buildAskSnapshot } from '../askSnapshot';
import { noInterestCheck } from '../closingChecks';
import { keepParentalMoney } from '../commands';
import { bookletInterestBetween, interestBetween } from '../monthSummary';
import { withdrawalCost } from '../needMoney';
import { buildTaxReturnChecklist } from '../taxReturn';
import { closingInterestRows, yearInterest } from '../yearClosing';
import { computeGainsWithdrawal, socialChargesRateFor } from './capitalTax';
import { computeAccruedInterest, computeCreditedInterest, computeCreditedParentalInterest } from './interest';
import { computeRestitutionPlan } from './restitution';

const FISCAL = DEFAULT_FISCAL_CONFIG;
const acc = (over: Partial<SavingsAccount>): SavingsAccount => ({
  id: 'lb',
  name: 'Livret bancaire',
  type: AccountType.LIVRET_BANCAIRE,
  institution: 'B',
  totalAmount: 10000,
  ownedAmount: 10000,
  parentalCapital: 0,
  interestRate: 2,
  openingDate: '2020-01-01',
  movements: [{ id: 'i', date: '2024-01-01', amount: 10000, label: 'Solde initial', type: 'IN', tag: 'initial' }],
  ...over,
});
const bank = acc({});
const livretA = acc({ id: 'la', name: 'Livret A', type: AccountType.LIVRET_A, interestRate: 1.5 });
const data = (accounts: SavingsAccount[], over: Partial<GlobalAppData> = {}): GlobalAppData => ({
  accounts,
  expenses: [],
  history: [],
  config: { grossAnnual: 0, leisureBudget: 0, projectSavings: 0, taxRateManual: 0, extraMonthlyIncome: 0 },
  ...over,
});
const JAN = new Date(2027, 0, 10, 12);
const cents = (n: number) => Math.round(n * 100) / 100;
/** 4 000 € des 10 000 € viennent des parents. */
const shared = (parental: number) =>
  acc({
    ownedAmount: 10000 - parental,
    parentalCapital: parental,
    movements: [
      { id: 'i', date: '2024-01-01', amount: 10000 - parental, label: 'Solde initial', type: 'IN', tag: 'initial' },
      {
        id: 'p',
        date: '2024-01-01',
        amount: parental,
        label: 'Solde initial',
        type: 'IN',
        tag: 'initial',
        kind: 'parental',
      },
    ],
  });

describe('même montant partout : 200 € avant impôt, 137,20 € versés', () => {
  const both = [bank, livretA];

  it('« Votre année », clôture et résumé pour Gemini : 137,20 € + 150 €', () => {
    expect(cents(computeYearReview(data(both), 2026, JAN).interest)).toBe(287.2);
    expect(cents(closingInterestRows(data(both), 2026, JAN).reduce((s, r) => s + r.expected, 0))).toBe(287.2);
    const { json } = buildAskSnapshot(data(both), new Date(2026, 9, 1, 12));
    expect((JSON.parse(json) as { interets: unknown }).interets).toMatchObject({
      acquisADate: 215.12,
      estimationAnneeComplete: 287.2,
    });
  });

  it('montant noté à la clôture : c’est lui qui compte ; « rien crédité » : 0 €', () => {
    const noted: AccountMovement = {
      id: 'n',
      date: '2026-12-31',
      amount: 148.2,
      label: 'Intérêts 2026',
      type: 'IN',
      kind: 'adjustment',
      tag: 'interest',
    };
    const recorded = {
      ...livretA,
      totalAmount: 10148.2,
      ownedAmount: 10148.2,
      movements: [...livretA.movements, noted],
    };
    expect(cents(computeYearReview(data([bank, recorded]), 2026, JAN).interest)).toBe(285.4);
    const none = data(both, {
      config: { ...data([]).config, yearClosings: { 2026: { checked: [noInterestCheck('la')] } } },
    });
    expect(cents(computeYearReview(none, 2026, JAN).interest)).toBe(137.2);
  });

  it('intérêts notés sur un compte dont Pécule ne sait pas les calculer : ils comptent quand même', () => {
    const noRate = acc({
      interestRate: undefined,
      totalAmount: 10060,
      ownedAmount: 10060,
      movements: [
        ...bank.movements,
        {
          id: 'n',
          date: '2026-12-31',
          amount: 60,
          label: 'Intérêts 2026',
          type: 'IN',
          kind: 'adjustment',
          tag: 'interest',
        },
      ],
    });
    expect(yearInterest(data([noRate]), 2026, JAN)).toEqual({ total: 60, parental: 0 });
    expect(yearInterest(data([acc({ interestRate: undefined })]), 2026, JAN)).toEqual({ total: 0, parental: 0 });
  });

  it('compte tenu à l’étranger : la banque ne retient rien, 200 € versés, et la note le dit', () => {
    const abroad = acc({ heldAbroad: true });
    expect(cents(computeYearReview(data([abroad]), 2026, JAN).interest)).toBe(200);
    expect(closingInterestRows(data([abroad]), 2026, JAN)[0]).toMatchObject({
      expected: 200,
      taxNote: 'avant impôt, à déclarer vous-même',
      taxed: false,
    });
  });

  it('part des parents : elle porte sa part de l’impôt, et ne dépasse jamais le total', () => {
    const r = computeCreditedParentalInterest([shared(4000)], 2026, FISCAL);
    expect([r.total, r.parental, r.own].map(cents)).toEqual([137.2, 54.88, 82.32]);
    const all = computeCreditedParentalInterest([shared(10000)], 2026, FISCAL);
    expect(cents(all.parental)).toBe(cents(all.total));
    // Relevé de la restitution : même base, donc jamais « 137 €, dont 200 € ».
    expect(
      cents(computeRestitutionPlan([shared(4000)], '2027-01-01', FISCAL).interests.find(i => i.year === 2026)!.amount),
    ).toBe(54.88);
    // Montant figé avant cette règle, avant impôt : borné par le total.
    const old = data([shared(10000)], {
      parentalRestitution: {
        done: { date: '2026-12-30', accounts: [], interestsOffered: [{ year: 2026, amount: 198.9 }] },
      },
    });
    expect([yearInterest(old, 2026, JAN).total, yearInterest(old, 2026, JAN).parental].map(cents)).toEqual([
      137.2, 137.2,
    ]);
  });

  it('argent gardé le 30 décembre : les intérêts figés sont ceux que la banque verse', () => {
    const r = keepParentalMoney(
      { accounts: [shared(10000)], parentalRestitution: undefined, pays: undefined },
      { today: '2026-12-30', fiscal: FISCAL },
    );
    if (!r.ok) throw new Error(r.error);
    // 2025 en entier, à 17,2 % de prélèvements sociaux ; puis 363 jours sur 365, à 18,6 %.
    expect(r.next.parentalRestitution?.done?.interestsOffered.map(i => [i.year, cents(i.amount)])).toEqual([
      [2025, 140],
      [2026, cents((137.2 * 363) / 365)],
    ]);
  });

  it('prélèvements sociaux de l’année des intérêts : 17,2 % jusqu’en 2025, 18,6 % depuis 2026 (AUDIT-FIN-38)', () => {
    const credited = (a: SavingsAccount, year: number) => cents(computeCreditedInterest(a, year, FISCAL).amount);
    expect([credited(bank, 2025), credited(bank, 2026)]).toEqual([140, 137.2]);
    // Épargne logement : PEL de 2020 comme le livret bancaire ; CEL de 2015, exonéré d'impôt, à 17,2 % les deux années.
    const pel = acc({ type: AccountType.PEL, openingDate: '2020-01-01' }),
      cel = acc({ type: AccountType.CEL, openingDate: '2015-01-01' });
    expect([credited(pel, 2025), credited(pel, 2026), credited(cel, 2025), credited(cel, 2026)]).toEqual([
      140, 137.2, 165.6, 165.6,
    ]);
    expect([new Date(2025, 11, 31), new Date(2026, 0, 1)].map(d => socialChargesRateFor(bank, FISCAL, d))).toEqual([
      0.172, 0.186,
    ]);
    // Montant noté cette année-là : il ne bouge pas.
    const noted = acc({
      movements: [
        ...bank.movements,
        {
          id: 'n',
          date: '2025-12-31',
          amount: 138.5,
          label: 'Intérêts 2025',
          type: 'IN',
          kind: 'adjustment',
          tag: 'interest',
        },
      ],
    });
    expect(cents(yearInterest(data([noted]), 2025, JAN).total)).toBe(138.5);
  });

  it('assurance vie : l’assureur retient chaque année les prélèvements du fonds euros, et eux seuls (AUDIT-FIN-37)', () => {
    const av = (euroFundPct?: number, over: Partial<SavingsAccount> = {}) =>
      computeCreditedInterest(
        acc({ type: AccountType.ASSURANCE_VIE, interestRate: 2.5, euroFundPct, ...over }),
        2026,
        FISCAL,
      );
    expect(av(100)).toMatchObject({
      amount: expect.closeTo(207, 6),
      taxNote: 'après prélèvements sociaux',
      taxed: false,
    });
    expect(av(60)).toMatchObject({ amount: expect.closeTo(224.2, 6), taxNote: 'après prélèvements sociaux' });
    expect(av(0)).toEqual({ amount: 250, taxNote: null, taxed: false });
    expect(av()).toEqual({ amount: 250, taxNote: 'avant prélèvements sociaux', taxed: false });
    expect(av(100, { heldAbroad: true })).toMatchObject({ amount: 250, taxNote: 'avant impôt, à déclarer vous-même' });
    // « Si vous retiriez vos gains » : rien n'est retiré une seconde fois.
    const contract = acc({
      type: AccountType.ASSURANCE_VIE,
      interestRate: 2.5,
      euroFundPct: 100,
      openingDate: '2010-01-01',
    });
    expect(computeGainsWithdrawal(contract, 207, FISCAL, new Date(2026, 11, 31)).socialCharges).toBe(0);
  });

  it('entre deux paies : compte imposé après impôt, livret exonéré tel quel, placement ignoré', () => {
    expect(cents(interestBetween(bank, '2026-11-27', '2026-12-23', FISCAL))).toBe(9.77);
    expect(cents(interestBetween(livretA, '2026-11-27', '2026-12-23', FISCAL))).toBe(12.5);
    const pea = acc({ id: 'pea', type: AccountType.PEA, interestRate: 5 });
    expect(bookletInterestBetween([...both, pea], '2026-11-27', '2026-12-23', FISCAL)).toBeCloseTo(
      bookletInterestBetween(both, '2026-11-27', '2026-12-23', FISCAL),
      10,
    );
  });

  it('retrait : l’argent perdu est celui que la banque aurait versé', () => {
    const cost = withdrawalCost(bank, 1000, FISCAL, '2026-07-02').lostInterest;
    const gross = (computeAccruedInterest(bank, 2026, new Date(2027, 0, 1)) * 0.1 * 183) / 365;
    expect(cost).toBeCloseTo(gross * 0.686, 6);
  });

  it('déclaration : toujours le montant avant impôt', () => {
    expect(buildTaxReturnChecklist(data([bank]), 2026).find(l => l.box === '2TR')?.amount).toBe(200);
  });
});
