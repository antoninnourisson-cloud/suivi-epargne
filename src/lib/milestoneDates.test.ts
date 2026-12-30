import { describe, expect, it } from 'vitest';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { AccountType, type SavingsAccount } from '../types';
import { milestoneDates, type MilestoneForecast } from './milestoneDates';
import type { Milestone } from './motivation';

const acc = (over: Partial<SavingsAccount>) => ({ id: 'la', name: 'Livret A', institution: 'B', type: AccountType.LIVRET_A, totalAmount: 5000, ownedAmount: 5000, parentalCapital: 0, interestRate: 0, ceiling: 22950, movements: [], ...over }) as unknown as SavingsAccount;
const ms = (id: string, achieved = false): Milestone => ({ id, title: id, detail: '', achieved, progress: 0.5 });
const NOW = new Date(2027, 0, 10);
const f = (over: Partial<MilestoneForecast> = {}): MilestoneForecast => ({ accounts: [acc({})], fiscalConfig: DEFAULT_FISCAL_CONFIG, monthPlan: 500, mySavings: 5000, monthlySpending: 1000, ...over });

describe('dates estimées des jalons', () => {
  it('5 000 € et 500 € par mois : 10 000 € au bout de dix mois', () => {
    // Janvier 5 500 €, février 6 000 €… octobre 10 000 €.
    expect(milestoneDates([ms('savings-10000')], f(), NOW)).toEqual({ 'savings-10000': '2027-10' });
  });

  it('l’argent hors projection compte dès le départ (comme sur l’Accueil)', () => {
    expect(milestoneDates([ms('savings-10000')], f({ mySavings: 7000 }), NOW)['savings-10000']).toBe('2027-06');
  });

  it('livret plein : avec le capital des parents, puis plus tard une fois rendu', () => {
    const accounts = [acc({ totalAmount: 20000, ownedAmount: 10500, parentalCapital: 9500 })];
    const full = (restitutionInMonths?: number) => milestoneDates([ms('livret-full')], f({ accounts, restitutionInMonths }), NOW)['livret-full'];
    expect(full()).toBe('2027-06');
    expect(full(0)! > full()!).toBe(true);
  });

  it('ni les jalons atteints, ni ceux sans montant, ni au-delà de dix ans, ni sans épargne prévue', () => {
    expect(milestoneDates([ms('savings-10000', true), ms('streak-3'), ms('tax-notice'), ms('savings-100000')], f(), NOW)).toEqual({});
    expect(milestoneDates([ms('savings-10000')], f({ monthPlan: 0 }), NOW)).toEqual({});
  });

  it('épargne de précaution : une date, avant celle d’un objectif deux fois plus grand', () => {
    const d = milestoneDates([ms('emergency-3'), ms('emergency-6')], f({ accounts: [acc({ totalAmount: 1000, ownedAmount: 1000 })], mySavings: 1000 }), NOW);
    expect(d['emergency-3']).toMatch(/^2027-/);
    expect(d['emergency-6'] > d['emergency-3']).toBe(true);
    const reserved = milestoneDates([ms('emergency-3')], f({ accounts: [acc({ totalAmount: 1000, ownedAmount: 1000 })], mySavings: 1000, reserved: 1000 }), NOW);
    expect(reserved['emergency-3'] > d['emergency-3']).toBe(true);
  });
});
