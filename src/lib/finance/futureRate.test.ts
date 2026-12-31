// Taux déjà noté pour plus tard (« 1,5 % au 1er février ») : il ne change rien avant sa date
// (AUDIT-TIME-03). Chaque calcul est comparé au même compte sans ce changement.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_FISCAL_CONFIG } from '../../constants';
import { AccountType, type GlobalAppData, type SavingsAccount } from '../../types';
import { computeAlerts } from '../alerts';
import { buildAskSnapshot } from '../askSnapshot';
import { GLOSSARY } from '../glossary';
import { planNeed } from '../needMoney';
import { netMonthlyRateSchedule } from '../projection';
import { prepareProjection, runProjection, planDeposits } from '../projectionEngine';
import { applyRateFrom, nextRateChange, quinzaineWithdrawalTip, rateOn, withRateOn } from './interest';
import { computePlacementStrategy } from './placement';

const FISCAL = DEFAULT_FISCAL_CONFIG;
const acc = (
  id: string,
  type: AccountType,
  interestRate: number,
  over: Partial<SavingsAccount> = {},
): SavingsAccount => ({
  id,
  name: id,
  type,
  institution: 'B',
  totalAmount: 3000,
  ownedAmount: 3000,
  parentalCapital: 0,
  interestRate,
  movements: [],
  ...over,
});
const EVE = new Date(2027, 0, 31),
  DAY = new Date(2027, 1, 1);
/** Livret A à 1,7 % jusqu'au 31 janvier, 1,5 % ensuite ; LDDS et LEP sans changement. */
const noted = acc('Livret A', AccountType.LIVRET_A, 1.5, {
  rateHistory: [
    { date: '2026-02-01', rate: 2.4 },
    { date: '2027-02-01', rate: 1.7 },
  ],
});
const before = acc('Livret A', AccountType.LIVRET_A, 1.7);
const after = acc('Livret A', AccountType.LIVRET_A, 1.5);
const ldds = acc('LDDS', AccountType.LDDS, 1.6),
  lep = acc('LEP', AccountType.LEP, 2.5, { totalAmount: 0, ownedAmount: 0 });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: EVE });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('taux noté pour plus tard', () => {
  it('taux du jour et prochain changement, au jour près', () => {
    expect(
      [new Date(2026, 0, 31), new Date(2026, 1, 1), EVE, DAY, new Date(2027, 11, 31)].map(d => rateOn(noted, d)),
    ).toEqual([2.4, 1.7, 1.7, 1.5, 1.5]);
    // L'heure ne compte pas : le 31 janvier à 23 h 59 est encore le 31.
    expect(rateOn(noted, new Date(2027, 0, 31, 23, 59))).toBe(1.7);
    expect(nextRateChange(noted, EVE)).toEqual({ rate: 1.5, from: '2027-02-01' });
    expect(nextRateChange(noted, DAY)).toBeUndefined();
    expect(nextRateChange(before, EVE)).toBeUndefined();
    // Deux changements à venir : le premier seulement.
    const two = {
      interestRate: 1.2,
      rateHistory: [
        { date: '2027-08-01', rate: 1.5 },
        { date: '2027-02-01', rate: 1.7 },
      ],
    };
    expect(nextRateChange(two, EVE)).toEqual({ rate: 1.5, from: '2027-02-01' });
    // Sans historique, ou sans taux : le compte tel quel.
    expect(withRateOn(before, EVE)).toBe(before);
    expect(withRateOn({ interestRate: undefined, rateHistory: noted.rateHistory }, EVE).interestRate).toBeUndefined();
  });

  it('un taux corrigé pour aujourd’hui n’efface pas celui qui est annoncé', () => {
    const ratesOf = (a: SavingsAccount) =>
      [new Date(2026, 6, 31), new Date(2026, 7, 1), EVE, DAY].map(d => rateOn(a, d));
    const fixed = applyRateFrom(noted, 1.8, '2026-08-01');
    expect(ratesOf(fixed)).toEqual([1.7, 1.8, 1.8, 1.5]);
    expect(nextRateChange(fixed, EVE)).toEqual({ rate: 1.5, from: '2027-02-01' });
    // Le même taux qu'aujourd'hui, ou que l'annonce : aucune étape inutile.
    expect(applyRateFrom(noted, 1.7, '2026-08-01')).toMatchObject({
      interestRate: 1.5,
      rateHistory: noted.rateHistory,
    });
    expect(applyRateFrom(noted, 1.5, '2026-08-01')).toMatchObject({
      interestRate: 1.5,
      rateHistory: [noted.rateHistory![0], { date: '2026-08-01', rate: 1.7 }],
    });
    // Deux annonces : les deux restent. Un taux lui-même futur remplace la suite, comme avant.
    const twice = {
      ...noted,
      interestRate: 1.3,
      rateHistory: [...noted.rateHistory!, { date: '2027-08-01', rate: 1.5 }],
    };
    expect(applyRateFrom(twice, 1.8, '2027-01-31')).toMatchObject({
      interestRate: 1.3,
      rateHistory: [
        noted.rateHistory![0],
        { date: '2027-01-31', rate: 1.7 },
        { date: '2027-02-01', rate: 1.8 },
        { date: '2027-08-01', rate: 1.5 },
      ],
    });
    expect(applyRateFrom(noted, 1.4, '2027-02-01')).toMatchObject({
      interestRate: 1.4,
      rateHistory: noted.rateHistory,
    });
    expect(applyRateFrom(before, 1.8, '2026-08-01')).toMatchObject({
      interestRate: 1.8,
      rateHistory: [{ date: '2026-08-01', rate: 1.7 }],
    });
  });
  it('plan de placement : l’ordre des livrets ne change que le jour dit', () => {
    const order = (la: SavingsAccount, day: Date) =>
      computePlacementStrategy(25000, [ldds, la], FISCAL, undefined, day).map(s => [s.accountId, s.fillAmount, s.rate]);
    expect(order(noted, EVE)).toEqual(order(before, EVE));
    expect(order(noted, DAY)).toEqual(order(after, DAY));
    expect([order(noted, EVE)[0][0], order(noted, DAY)[0][0]]).toEqual(['Livret A', 'LDDS']);
    // Répartition choisie dont l'excédent suit le plan automatique : même jour, même règle.
    const full = acc('LDDS', AccountType.LDDS, 1.6, { totalAmount: 12000, ownedAmount: 12000 });
    const split = [{ accountId: 'LDDS', pct: 100 }];
    const rate = (day: Date) =>
      computePlacementStrategy(500, [full, noted], FISCAL, split, day).find(s => s.accountId === 'Livret A')?.rate;
    expect([rate(EVE), rate(DAY)]).toEqual([1.7, 1.5]);
  });

  it('alertes, retrait conseillé et besoin d’argent : le taux du jour', () => {
    const titles = (la: SavingsAccount, today: Date) =>
      computeAlerts({ accounts: [la, lep, ldds], fiscalConfig: FISCAL, today }).map(a => a.title);
    expect(titles(noted, EVE)).toEqual(titles(before, EVE));
    expect(titles(noted, DAY)).toEqual(titles(after, DAY));
    const tip = (la: SavingsAccount, day: number) => quinzaineWithdrawalTip(la, 3000, new Date(2027, 0, day));
    expect(tip(noted, 28)).not.toBeNull();
    expect(tip(noted, 28)).toEqual(tip(before, 28));
    // Le livret qui rapporte le moins sert d'abord : le LDDS la veille, le Livret A ensuite.
    const first = (today: string) => planNeed([noted, ldds], FISCAL, 500, today, today).lines[0].accountId;
    expect([first('2027-01-31'), first('2027-02-01')]).toEqual(['LDDS', 'Livret A']);
  });

  it('lexique et résumé pour Gemini : le taux du jour, et celui qui est annoncé à part', () => {
    const data: GlobalAppData = {
      accounts: [noted],
      expenses: [],
      history: [],
      config: { grossAnnual: 0, leisureBudget: 0, projectSavings: 0, taxRateManual: 0, extraMonthlyIncome: 0 },
    };
    const words = (la: SavingsAccount) =>
      GLOSSARY.map(w => w.mine({ data: { ...data, accounts: [la], fiscalConfig: FISCAL } }));
    expect(words(noted)).toEqual(words(before));
    const account = (day: Date) =>
      (JSON.parse(buildAskSnapshot(data, day).json) as { comptes: Record<string, unknown>[] }).comptes[0];
    expect(account(EVE)).toMatchObject({ tauxPct: 1.7, tauxAnnonce: { tauxPct: 1.5, aPartirDu: '2027-02-01' } });
    expect(account(DAY)).toMatchObject({ tauxPct: 1.5 });
    expect(account(DAY)).not.toHaveProperty('tauxAnnonce');
  });

  it('projections : elles parlent des mois à venir, et gardent le dernier taux connu', () => {
    const start = new Date(2027, 0, 1);
    const run = (la: SavingsAccount) =>
      runProjection(
        prepareProjection([la, ldds], start, a => netMonthlyRateSchedule(a, FISCAL, start)),
        FISCAL,
        { months: 24, deposit: planDeposits(300) },
      ).accounts.map(a => [a.id, a.own, a.accrued]);
    expect(run(noted)).toEqual(run(after));
    expect(run(noted)).not.toEqual(run(before));
  });
});
