// Ce que Pécule remarque dans un relevé : prélèvements non suivis, hausses, frais, paie.
import { describe, expect, it } from 'vitest';
import type { Expense, PayRecord, Subscription } from '../types';
import type { StatementData, StatementMovement } from './statementImport';
import { feesOfYear, sanitizeBankFees } from './bankFees';
import {
  findBankFees,
  findPay,
  findPriceChanges,
  findUntrackedCharges,
  isBankFeeLabel,
  newBankFees,
} from './statementInsights';

const op = (date: string, label: string, amount: number, type: 'IN' | 'OUT' = 'OUT'): StatementMovement => ({
  date,
  label,
  amount,
  type,
});
const data = (...movements: StatementMovement[]): StatementData => ({
  accounts: [{ name: 'Compte courant', movements, ignored: 0 }],
});
const sub = (over: Partial<Subscription> = {}): Subscription => ({
  id: 's',
  name: 'Netflix',
  amount: 10.99,
  debitAccount: '',
  frequency: 'monthly',
  anchorDate: '2026-01-05',
  active: true,
  ...over,
});
const none = { subscriptions: [], expenses: [] };

describe('prélèvements non suivis', () => {
  it('revient à un mois d intervalle : proposé une fois, au dernier montant', () => {
    const found = findUntrackedCharges(
      data(op('2026-10-05', 'CB SALLE DE SPORT 0510', 29.9), op('2026-11-05', 'CB SALLE DE SPORT 0511', 29.9)),
      none,
    );
    expect(found).toEqual([
      { key: 'salle sport', name: 'Salle de sport', amount: 29.9, date: '2026-11-05', repeated: true },
    ]);
  });
  it('un prélèvement vu une seule fois : proposé, sans affirmer qu il revient', () => {
    expect(findUntrackedCharges(data(op('2026-11-05', 'PRLV SEPA FREE MOBILE', 19.99)), none)).toMatchObject([
      { name: 'Free mobile', repeated: false },
    ]);
  });
  it('courses, loyer suivi, abonnement connu, virements et impôts : rien', () => {
    const loyer: Expense = { id: 'e', name: 'Loyer', amount: 750 };
    const found = findUntrackedCharges(
      data(
        op('2026-11-03', 'CB SUPERMARCHE', 62),
        op('2026-11-09', 'CB SUPERMARCHE', 41),
        op('2026-11-04', 'PRLV AGENCE IMMO', 750),
        op('2026-11-05', 'PRLV NETFLIX', 13.49),
        op('2026-11-06', 'PRLV DGFIP IMPOT REVENU', 120),
        op('2026-11-07', 'VIR EPARGNE LIVRET', 300),
      ),
      { subscriptions: [sub()], expenses: [loyer] },
    );
    expect(found).toEqual([]);
  });
});

describe('prix qui change', () => {
  it('même abonnement, autre montant : ancien et nouveau prix', () => {
    expect(findPriceChanges(data(op('2026-11-05', 'PRLV NETFLIX.COM', 13.49)), [sub()])).toMatchObject([
      { from: 10.99, to: 13.49, date: '2026-11-05' },
    ]);
  });
  it('même prix, du simple au triple, ou déjà corrigé depuis : rien', () => {
    expect(findPriceChanges(data(op('2026-11-05', 'PRLV NETFLIX', 10.99)), [sub()])).toEqual([]);
    expect(findPriceChanges(data(op('2026-11-05', 'PRLV NETFLIX', 32.97)), [sub()])).toEqual([]);
    expect(
      findPriceChanges(data(op('2026-11-05', 'PRLV NETFLIX', 10.99)), [
        sub({ amount: 13.49, priceHistory: [{ date: '2026-11-20', amount: 10.99 }] }),
      ]),
    ).toEqual([]);
  });
});

describe('frais de la banque', () => {
  it('reconnus à leur libellé', () => {
    for (const l of [
      'COTISATION CARTE VISA',
      'FRAIS TENUE DE COMPTE',
      "COMMISSION D'INTERVENTION",
      'AGIOS',
      'FRAIS PRLV IMPAYE',
    ])
      expect(isBankFeeLabel(l), l).toBe(true);
    for (const l of ['CB FRAIS ET BIO', 'PRLV MUTUELLE COTISATION', 'CB SUPERMARCHE'])
      expect(isBankFeeLabel(l), l).toBe(false);
  });
  it('le même relevé lu deux fois ne compte qu une fois ; deux frais identiques le même jour comptent deux fois', () => {
    const found = findBankFees(
      data(op('2026-11-02', 'COMMISSION INTERVENTION', 8), op('2026-11-02', 'COMMISSION INTERVENTION', 8)),
    );
    expect(newBankFees(found)).toHaveLength(2);
    const noted = found.map((f, i) => ({ ...f, id: String(i) }));
    expect(newBankFees(found, noted)).toEqual([]);
    expect(newBankFees(found, noted.slice(1))).toHaveLength(1);
    expect(feesOfYear(noted, 2026)).toBe(16);
    expect(feesOfYear(noted, 2025)).toBe(0);
  });
  it('fichier abîmé : seules les lignes lisibles restent', () => {
    expect(sanitizeBankFees('non')).toBeUndefined();
    expect(
      sanitizeBankFees([
        null,
        { id: 'a', date: '2026-02-31', amount: 2 },
        { id: 'b', date: '2026-02-03', amount: -2 },
        { id: 'c', date: '2026-02-03', amount: 2, label: ' ' },
      ]),
    ).toEqual([{ id: 'c', date: '2026-02-03', amount: 2, label: 'Frais' }]);
  });
});

describe('paie', () => {
  const input = { pays: [] as PayRecord[], expected: 2400, today: '2026-11-30' };
  it('par son libellé, avec l écart s il sort de l ordinaire', () => {
    expect(findPay(data(op('2026-11-27', 'VIR SALAIRE NOVEMBRE', 2410, 'IN')), input)).toEqual({
      date: '2026-11-27',
      amount: 2410,
      label: 'VIR SALAIRE NOVEMBRE',
    });
    expect(findPay(data(op('2026-11-27', 'VIR SALAIRE NOVEMBRE', 3900, 'IN')), input)).toMatchObject({ unusual: 1500 });
  });
  it('par son montant quand le libellé ne le dit pas ; jamais un petit virement ni un remboursement', () => {
    expect(findPay(data(op('2026-11-27', 'VIR SEPA ENTREPRISE DEMO', 2395, 'IN')), input)?.amount).toBe(2395);
    expect(
      findPay(data(op('2026-11-27', 'VIR CPAM', 2395, 'IN'), op('2026-11-20', 'VIR PAUL', 50, 'IN')), input),
    ).toBeNull();
  });
  it('déjà notée pour ce mois d épargne, ou datée après aujourd hui : rien', () => {
    const pay = { id: 'p', receivedOn: '2026-11-27', amount: 2400 } as PayRecord;
    expect(findPay(data(op('2026-11-27', 'VIR SALAIRE', 2400, 'IN')), { ...input, pays: [pay] })).toBeNull();
    expect(findPay(data(op('2026-12-27', 'VIR SALAIRE', 2400, 'IN')), input)).toBeNull();
    // Paie du 15 (un dimanche) versée le 13 : notée pour décembre, pas à noter une seconde fois.
    const early = { id: 'e', receivedOn: '2026-11-13', savingsMonth: '2026-12', amount: 2400 } as PayRecord;
    expect(
      findPay(data(op('2026-11-13', 'VIR SALAIRE', 2400, 'IN')), { ...input, pays: [early], paydayDay: 15 }),
    ).toBeNull();
  });
});
