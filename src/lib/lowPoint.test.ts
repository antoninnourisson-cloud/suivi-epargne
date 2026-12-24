// Solde le plus bas avant la paie : abonnements, virements de la paie pas encore faits,
// versements automatiques ; rien sans solde récent ni jour de paie.
import { describe, it, expect } from 'vitest';
import { AccountType, type GlobalAppData, type PayRecord, type SavingsAccount, type Subscription } from '../types';
import { computeLowPoint, debitsAccount, lowPointFloor } from './lowPoint';
import { emptyData, migrate } from './schema';

const cc = (amount: number, checked = '2026-12-28'): SavingsAccount => ({
  id: 'cc', name: 'Compte courant BP', type: AccountType.COMPTE_COURANT, institution: 'Banque Populaire', totalAmount: amount, ownedAmount: amount, parentalCapital: 0, movements: [], balanceCheckedAt: checked,
});
const la: SavingsAccount = { id: 'la', name: 'Livret A', type: AccountType.LIVRET_A, institution: 'B', totalAmount: 1000, ownedAmount: 1000, parentalCapital: 0, movements: [] };
const sub = (name: string, amount: number, day: number, over: Partial<Subscription> = {}): Subscription => ({
  id: name, name, amount, frequency: 'monthly', anchorDate: `2026-11-${String(day).padStart(2, '0')}`, active: true, ...over,
} as Subscription);
const pay: PayRecord = {
  id: 'p', receivedOn: '2026-12-26', savingsMonth: '2027-01', amount: 2000,
  lines: [
    { key: 't:e:loyer', label: 'Loyer', amount: 800, kind: 'transfer' }, { key: 't:subscriptions', label: 'Abonnements', amount: 60, kind: 'transfer' },
    { key: 's:la', label: 'Livret A', amount: 500, kind: 'saving', accountId: 'la' }, { key: 't:leisure', label: 'Plaisir', amount: 200, kind: 'transfer' },
  ],
  done: { 't:e:loyer': { amount: 800 } },
};
const doc = (over: Partial<GlobalAppData> = {}): GlobalAppData => {
  const d = emptyData();
  return { ...d, accounts: [cc(900), la], pays: [pay], config: { ...d.config, paydayDay: 27 }, subscriptions: [sub('Assurance', 120, 24), sub('Musique', 11, 5), sub('Mobile', 20, 28)], ...over };
};

describe('Solde le plus bas avant la paie', () => {
  it('additionne les abonnements et les virements pas encore faits ; le plaisir et la ligne des abonnements ne comptent pas deux fois', () => {
    const p = computeLowPoint(doc(), '2026-12-30')!;
    expect(p.lines).toEqual([
      { date: '2026-12-30', label: 'Livret A', amount: -500 },
      { date: '2027-01-05', label: 'Musique', amount: -11 },
      { date: '2027-01-24', label: 'Assurance', amount: -120 },
    ]);
    // Le prélèvement du jour du constat (Mobile, le 28) est réputé déjà passé.
    expect(p).toMatchObject({ low: 269, lowOn: '2027-01-24', payOn: '2027-01-27', daysBeforePay: 3, stale: false, balance: 900, elsewhere: [] });
  });

  it('un abonnement prélevé sur un autre compte est nommé, pas compté', () => {
    const p = computeLowPoint(doc({ subscriptions: [sub('Assurance', 120, 24, { debitAccount: 'Revolut' }), sub('Musique', 11, 5, { debitAccount: 'Carte' })] }), '2026-12-30')!;
    expect(p.elsewhere).toEqual(['Assurance']);
    expect(p.lines.map(l => l.label)).toEqual(['Livret A', 'Musique']);
    expect(debitsAccount('', cc(1))).toBe(true);
    expect(debitsAccount('compte courant bp', cc(1))).toBe(true);
    expect(debitsAccount('Banque populaire', cc(1))).toBe(true);
    expect(debitsAccount('BP', cc(1))).toBe(true);
    expect(debitsAccount('Boursorama', cc(1))).toBe(false);
  });

  it('versement automatique : il part du compte courant ; un paiement en plusieurs fois terminé ne compte plus', () => {
    const p = computeLowPoint(doc({
      pays: [{ ...pay, done: { ...pay.done, 's:la': { amount: 500 } } }],
      recurringMovements: [{ id: 'r', accountId: 'la', amount: 50, type: 'IN', label: 'Épargne auto', dayOfMonth: 10, active: true }],
      subscriptions: [sub('Canapé', 100, 15, { payments: 2 })],
    }), '2026-12-30')!;
    expect(p.lines).toEqual([{ date: '2027-01-10', label: 'Épargne auto', amount: -50 }]);
    expect(p).toMatchObject({ low: 850, lowOn: '2027-01-10' });
  });

  it('solde trop ancien, ou noté avant la dernière paie : pas de chiffre annoncé', () => {
    expect(computeLowPoint(doc({ accounts: [cc(900, '2026-12-20'), la] }), '2026-12-30')!.stale).toBe(true);
    expect(computeLowPoint(doc(), '2027-01-14')!.stale).toBe(true);
    expect(computeLowPoint(doc(), '2027-01-10')!.stale).toBe(false);
  });

  it('rien sans compte courant, sans solde noté ou sans jour de paie', () => {
    expect(computeLowPoint(doc({ accounts: [la] }), '2026-12-30')).toBeNull();
    expect(computeLowPoint(doc({ accounts: [{ ...cc(900), balanceCheckedAt: undefined }, la] }), '2026-12-30')).toBeNull();
    expect(computeLowPoint(doc({ pays: [], config: { ...emptyData().config } }), '2026-12-30')).toBeNull();
  });

  it('plancher : 0 par défaut ; une valeur illisible est retirée du fichier', () => {
    expect(lowPointFloor(undefined)).toBe(0);
    const read = (v: unknown) => migrate({ ...emptyData(), config: { ...emptyData().config, lowPointFloor: v } }).config.lowPointFloor;
    expect(read(150)).toBe(150);
    expect(read(-5)).toBeUndefined();
    expect(read('150')).toBeUndefined();
  });
});
