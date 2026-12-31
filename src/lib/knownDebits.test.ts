// Prélèvements passés entre l'arrivée de la paie et le solde lu : rendus une fois, au plus à hauteur
// de ce que le plan compte. Même répartition, que la paie soit déclarée la veille ou le lendemain (AUDIT-FIN-34).
import { describe, it, expect, vi } from 'vitest';
import { AccountType, type GlobalAppData, type StudentLoan, type Subscription } from '../types';
import { knownDebits } from './knownDebits';
import { beforePay, recommendPayDistribution } from './payDistribution';
import { emptyData } from './schema';

const sub = (name: string, amount: number, anchorDate: string, over: Partial<Subscription> = {}): Subscription => ({
  id: name,
  name,
  amount,
  frequency: 'monthly',
  anchorDate,
  active: true,
  debitAccount: '',
  ...over,
});
const loan: StudentLoan = { monthly: 310.45, nextOn: '2027-05-05', count: 10 };
const doc = (over: Partial<GlobalAppData> = {}): GlobalAppData => {
  const d = emptyData();
  return {
    ...d,
    accounts: [
      {
        id: 'cc',
        name: 'Compte courant',
        type: AccountType.COMPTE_COURANT,
        institution: 'Banque A',
        totalAmount: 0,
        ownedAmount: 0,
        parentalCapital: 0,
        movements: [],
      },
      {
        id: 'la',
        name: 'Livret A',
        type: AccountType.LIVRET_A,
        institution: 'Banque A',
        totalAmount: 0,
        ownedAmount: 0,
        parentalCapital: 0,
        interestRate: 1.7,
        movements: [],
      },
    ],
    config: { ...d.config, paydayDay: 27, leisureBudget: 300 },
    pays: [{ id: 'p', receivedOn: '2027-04-27', savingsMonth: '2027-05', amount: 2000, lines: [], done: {} }],
    ...over,
  };
};
const window = (to: string) => ({ from: '2027-04-27', to, savingsMonth: '2027-05' });

describe('prélèvements déjà passés quand la paie est déclarée', () => {
  it('prêt et abonnement : même répartition, déclarée la veille ou le lendemain du prélèvement', () => {
    const d = doc({ loan, subscriptions: [sub('Assurance', 40, '2027-01-05')] });
    const plan = (seen: number, today: string) =>
      recommendPayDistribution(d, {
        amount: 2000,
        before: beforePay(seen, 2000, knownDebits(d, window(today)).total),
        receivedOn: '2027-04-27',
        savingsMonth: '2027-05',
      });
    const eve = plan(2100, '2027-05-04');
    const after = plan(2100 - 310.45 - 40, '2027-05-06');
    expect(knownDebits(d, window('2027-05-06'))).toEqual({ total: 350.45, labels: ['Assurance', 'Prêt étudiant'] });
    expect(eve.allocation.before).toBe(100);
    expect(after).toEqual(eve);
  });

  it('paiement en plusieurs fois fini entre la paie et la saisie : rendu et compté, ou ni l’un ni l’autre', () => {
    const d = doc({ subscriptions: [sub('Canapé', 100, '2027-02-05', { payments: 4 })] });
    // Dernière échéance le 5 mai ; paie du 27 avril déclarée le 6 mai, 100 € déjà partis.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 4, 6, 12) });
    try {
      const back = knownDebits(d, window('2027-05-06')).total;
      expect(back).toBe(100);
      const plan = recommendPayDistribution(d, {
        amount: 2000,
        before: beforePay(1900, 2000, back),
        receivedOn: '2027-04-27',
        savingsMonth: '2027-05',
      });
      expect(plan.transfers.find(t => t.key === 't:subscriptions')?.amount).toBe(100);
      // Paie plus basse que d'habitude : 2 000 € reçus, moins 100 € de canapé et 200 € de plaisir au plancher.
      expect(plan.toSave).toBe(1700);
    } finally {
      vi.useRealTimers();
    }
  });

  it('le jour de la paie et celui du solde comptent ; avant et après, non', () => {
    const on = (day: string) =>
      knownDebits(doc({ subscriptions: [sub('Mobile', 20, day)] }), window('2027-05-06')).total;
    expect([on('2027-03-26'), on('2027-03-27'), on('2027-03-06'), on('2027-03-07')]).toEqual([0, 20, 20, 0]);
    expect(knownDebits(doc({ loan }), window('2027-04-26'))).toEqual({ total: 0, labels: [] });
  });

  it('jamais plus que ce que le plan compte : part du mois d’un abonnement partagé, réserve et parents exclus', () => {
    const d = doc({
      subscriptions: [
        sub('Famille', 30, '2027-01-05', { share: 10 }),
        sub('Musique', 11, '2027-01-05', { debitAccount: 'Autre banque' }),
        sub('Arrêté', 9, '2027-01-05', { active: false }),
      ],
    });
    expect(knownDebits(d, window('2027-05-06'))).toEqual({ total: 10, labels: ['Famille'] });
    // Toutes les semaines : au plus la somme comptée pour le mois, au centime.
    const weekly = doc({ subscriptions: [sub('Panier', 10.1, '2027-04-28', { frequency: 'weekly' })] });
    expect(knownDebits(weekly, window('2027-05-06')).total).toBeLessThanOrEqual(20.2);
    // Payée par vos parents ou avec la réserve, la mensualité n'est pas dans le plan : rien à rendre.
    expect(knownDebits(doc({ loan: { ...loan, parents: 3 } }), window('2027-05-06')).total).toBe(0);
    expect(
      knownDebits(doc({ loan: { ...loan, reserve: 2000, fromReserve: ['2027-05'] } }), window('2027-05-06')).total,
    ).toBe(0);
  });

  it('sans compte courant dans l’app : ce qui est payé par carte compte encore', () => {
    expect(
      knownDebits(
        doc({ accounts: [], subscriptions: [sub('Musique', 11, '2027-01-05', { debitAccount: 'carte' })] }),
        window('2027-05-06'),
      ).total,
    ).toBe(11);
  });
});
