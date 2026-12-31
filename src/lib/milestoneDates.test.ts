import { describe, expect, it } from 'vitest';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { AccountType, type SavingsAccount, type StudentLoan } from '../types';
import { loanOutflows, loanReserveAhead } from './loan';
import { milestoneDates, type MilestoneForecast } from './milestoneDates';
import type { Milestone } from './motivation';
import { buildSoloPlan } from './soloPlan';

const acc = (over: Partial<SavingsAccount>) =>
  ({
    id: 'la',
    name: 'Livret A',
    institution: 'B',
    type: AccountType.LIVRET_A,
    totalAmount: 5000,
    ownedAmount: 5000,
    parentalCapital: 0,
    interestRate: 0,
    ceiling: 22950,
    movements: [],
    ...over,
  }) as unknown as SavingsAccount;
const ms = (id: string, achieved = false): Milestone => ({ id, title: id, detail: '', achieved, progress: 0.5 });
const NOW = new Date(2027, 0, 10);
const f = (over: Partial<MilestoneForecast> = {}): MilestoneForecast => ({
  accounts: [acc({})],
  fiscalConfig: DEFAULT_FISCAL_CONFIG,
  monthPlan: 500,
  mySavings: 5000,
  monthlySpending: 1000,
  ...over,
});

describe('dates estimées des jalons', () => {
  it('5 000 € et 500 € par mois : 10 000 € au bout de dix mois', () => {
    // Janvier 5 500 €, février 6 000 €… octobre 10 000 €.
    expect(milestoneDates([ms('savings-10000')], f(), NOW)).toEqual({ 'savings-10000': '2027-10' });
  });

  it('paie du mois déjà placée : son versement ne compte pas une seconde fois', () => {
    // 5 000 € aujourd'hui, versement de janvier compris : 10 000 € un mois plus tard que ci-dessus.
    expect(milestoneDates([ms('savings-10000')], f({ depositLeft: 0 }), NOW)['savings-10000']).toBe('2027-11');
    // La moitié reste à placer : les mêmes 5 000 € ne sont atteints qu'avec le versement de novembre.
    expect(milestoneDates([ms('savings-10000')], f({ depositLeft: 250 }), NOW)['savings-10000']).toBe('2027-11');
    expect(milestoneDates([ms('savings-10000')], f({ depositLeft: 500 }), NOW)['savings-10000']).toBe('2027-10');
  });

  it('l’argent hors projection compte dès le départ (comme sur l’Accueil)', () => {
    expect(milestoneDates([ms('savings-10000')], f({ mySavings: 7000 }), NOW)['savings-10000']).toBe('2027-06');
  });

  it('livret plein : avec le capital des parents, puis plus tard une fois rendu', () => {
    const accounts = [acc({ totalAmount: 20000, ownedAmount: 10500, parentalCapital: 9500 })];
    const full = (restitutionInMonths?: number) =>
      milestoneDates([ms('livret-full')], f({ accounts, restitutionInMonths }), NOW)['livret-full'];
    expect(full()).toBe('2027-06');
    expect(full(0)! > full()!).toBe(true);
  });

  it('livret plein : suit le plafond légal des paramètres, sans plafond écrit dans le compte (AUDIT-FIN-14)', () => {
    const full = (livretA: number) =>
      milestoneDates(
        [ms('livret-full')],
        f({
          accounts: [acc({ totalAmount: 20000, ownedAmount: 20000, ceiling: undefined })],
          fiscalConfig: { ...DEFAULT_FISCAL_CONFIG, ceilings: { ...DEFAULT_FISCAL_CONFIG.ceilings, livretA } },
        }),
        NOW,
      )['livret-full'];
    // Il manque 2 950 € puis 5 000 € : six versements de 500 €, puis dix.
    expect([full(22950), full(25000)]).toEqual(['2027-06', '2027-10']);
  });

  it('ni les jalons atteints, ni ceux sans montant, ni au-delà de dix ans, ni sans épargne prévue', () => {
    expect(
      milestoneDates([ms('savings-10000', true), ms('streak-3'), ms('tax-notice'), ms('savings-100000')], f(), NOW),
    ).toEqual({});
    expect(milestoneDates([ms('savings-10000')], f({ monthPlan: 0 }), NOW)).toEqual({});
  });

  it("prêt étudiant : l'épargne arrive plus tard, et ses propres jalons ont leur mois, même sans épargne prévue", () => {
    // Dix fois 310 €, gardés par les paies du 27 janvier au 27 octobre : 190 € placés par mois, puis 500 €.
    const loan: StudentLoan = { monthly: 310, nextOn: '2027-02-05', count: 10 };
    const over = {
      loan,
      loanOut: loanOutflows(loan, '2027-01-10', { fixedSavings: false, calendar: { paydayDay: 27 } }),
    };
    // 5 000 + 10 × 190 = 6 900 €, puis sept versements de 500 € : le dix-septième mois, mai 2028.
    expect(milestoneDates([ms('savings-10000'), ms('loan-half', true), ms('loan-done')], f(over), NOW)).toEqual({
      'savings-10000': '2028-05',
      'loan-done': '2027-11',
    });
    expect(milestoneDates([ms('loan-done')], f({ ...over, monthPlan: 0 }), NOW)).toEqual({ 'loan-done': '2027-11' });
  });

  it("épargne de précaution avec un prêt : la réserve se vide au fil des mensualités, elle n'est pas déduite deux fois", () => {
    const loan: StudentLoan = { monthly: 310, nextOn: '2027-02-05', count: 10, reserve: 3100 };
    const over = {
      loan,
      reserved: 3100,
      monthlySpending: 2000,
      loanOut: loanOutflows(loan, '2027-01-10', { fixedSavings: false, calendar: { paydayDay: 27 } }),
    };
    // 1 900 € au départ (5 000 − 3 100). Ensuite chaque mois ajoute 190 € et libère 310 € : 6 000 € le neuvième mois.
    expect(milestoneDates([ms('emergency-3')], f(over), NOW)).toEqual({ 'emergency-3': '2027-09' });
    // Le plan solo répond pareil.
    const solo = buildSoloPlan([acc({})], DEFAULT_FISCAL_CONFIG, 500, '2027-01-01', {
      emergencyTarget: 6000,
      now: NOW,
      loanOut: over.loanOut,
      reservedAt: loanReserveAhead(loan, NOW, 3100),
    });
    expect(solo.milestones.filter(m => m.label.startsWith('Épargne de précaution')).map(m => m.date)).toEqual([
      '2027-09-01',
    ]);
  });

  it('épargne de précaution : une date, avant celle d’un objectif deux fois plus grand', () => {
    const d = milestoneDates(
      [ms('emergency-3'), ms('emergency-6')],
      f({ accounts: [acc({ totalAmount: 1000, ownedAmount: 1000 })], mySavings: 1000 }),
      NOW,
    );
    expect(d['emergency-3']).toMatch(/^2027-/);
    expect(d['emergency-6'] > d['emergency-3']).toBe(true);
    const reserved = milestoneDates(
      [ms('emergency-3')],
      f({ accounts: [acc({ totalAmount: 1000, ownedAmount: 1000 })], mySavings: 1000, reserved: 1000 }),
      NOW,
    );
    expect(reserved['emergency-3'] > d['emergency-3']).toBe(true);
  });
});
