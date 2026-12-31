// Solde le plus bas avant la paie : abonnements, virements de la paie pas encore faits,
// versements automatiques ; rien sans solde récent ni jour de paie.
import { describe, it, expect } from 'vitest';
import { AccountType, type GlobalAppData, type PayRecord, type SavingsAccount, type Subscription } from '../types';
import { computeLowPoint, debitsAccount, lowPointFloor } from './lowPoint';
import { emptyData, migrate } from './schema';

const cc = (amount: number, checked = '2026-12-28'): SavingsAccount => ({
  id: 'cc',
  name: 'Compte courant BP',
  type: AccountType.COMPTE_COURANT,
  institution: 'Banque Populaire',
  totalAmount: amount,
  ownedAmount: amount,
  parentalCapital: 0,
  movements: [],
  balanceCheckedAt: checked,
});
const la: SavingsAccount = {
  id: 'la',
  name: 'Livret A',
  type: AccountType.LIVRET_A,
  institution: 'B',
  totalAmount: 1000,
  ownedAmount: 1000,
  parentalCapital: 0,
  movements: [],
};
const sub = (name: string, amount: number, day: number, over: Partial<Subscription> = {}): Subscription =>
  ({
    id: name,
    name,
    amount,
    frequency: 'monthly',
    anchorDate: `2026-11-${String(day).padStart(2, '0')}`,
    active: true,
    ...over,
  }) as Subscription;
const pay: PayRecord = {
  id: 'p',
  receivedOn: '2026-12-26',
  savingsMonth: '2027-01',
  amount: 2000,
  lines: [
    { key: 't:e:loyer', label: 'Loyer', amount: 800, kind: 'transfer' },
    { key: 't:subscriptions', label: 'Abonnements', amount: 60, kind: 'transfer' },
    { key: 's:la', label: 'Livret A', amount: 500, kind: 'saving', accountId: 'la' },
    { key: 't:leisure', label: 'Plaisir', amount: 200, kind: 'transfer' },
  ],
  done: { 't:e:loyer': { amount: 800 } },
};
const doc = (over: Partial<GlobalAppData> = {}): GlobalAppData => {
  const d = emptyData();
  return {
    ...d,
    accounts: [cc(900), la],
    pays: [pay],
    config: { ...d.config, paydayDay: 27 },
    subscriptions: [sub('Assurance', 120, 24), sub('Musique', 11, 5), sub('Mobile', 20, 28)],
    ...over,
  };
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
    expect(p).toMatchObject({
      low: 269,
      lowOn: '2027-01-24',
      payOn: '2027-01-27',
      daysBeforePay: 3,
      stale: false,
      balance: 900,
      elsewhere: [],
    });
  });

  it('un abonnement prélevé sur un autre compte est nommé, pas compté', () => {
    const p = computeLowPoint(
      doc({
        subscriptions: [
          sub('Assurance', 120, 24, { debitAccount: 'Revolut' }),
          sub('Musique', 11, 5, { debitAccount: 'Carte' }),
        ],
      }),
      '2026-12-30',
    )!;
    expect(p.elsewhere).toEqual(['Assurance']);
    expect(p.lines.map(l => l.label)).toEqual(['Livret A', 'Musique']);
    expect(debitsAccount('', cc(1))).toBe(true);
    expect(debitsAccount('compte courant bp', cc(1))).toBe(true);
    expect(debitsAccount('Banque populaire', cc(1))).toBe(true);
    expect(debitsAccount('BP', cc(1))).toBe(true);
    expect(debitsAccount('Boursorama', cc(1))).toBe(false);
  });

  it('versement automatique : il part du compte courant ; un paiement en plusieurs fois terminé ne compte plus', () => {
    const p = computeLowPoint(
      doc({
        pays: [{ ...pay, done: { ...pay.done, 's:la': { amount: 500 } } }],
        recurringMovements: [
          { id: 'r', accountId: 'la', amount: 50, type: 'IN', label: 'Épargne auto', dayOfMonth: 10, active: true },
        ],
        subscriptions: [sub('Canapé', 100, 15, { payments: 2 })],
      }),
      '2026-12-30',
    )!;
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
    expect(
      computeLowPoint(doc({ accounts: [{ ...cc(900), balanceCheckedAt: undefined }, la] }), '2026-12-30'),
    ).toBeNull();
    expect(computeLowPoint(doc({ pays: [], config: { ...emptyData().config } }), '2026-12-30')).toBeNull();
  });

  it('plancher : 0 par défaut ; une valeur illisible est retirée du fichier', () => {
    expect(lowPointFloor(undefined)).toBe(0);
    const read = (v: unknown) =>
      migrate({ ...emptyData(), config: { ...emptyData().config, lowPointFloor: v } }).config.lowPointFloor;
    expect(read(150)).toBe(150);
    expect(read(-5)).toBeUndefined();
    expect(read('150')).toBeUndefined();
  });

  // Audit FIN-18 : une ligne cochée disparaissait du calcul alors que le solde noté ne l'avait pas encore vue partir.
  describe('virement fait après le solde noté', () => {
    const low = (done: PayRecord['done'], over: Partial<GlobalAppData> = {}, checked = '2026-12-28') =>
      computeLowPoint(doc({ accounts: [cc(900, checked), la], pays: [{ ...pay, done }], ...over }), '2026-12-30')!;
    const none = low({});

    it('même solde le plus bas avant et après la coche ; la ligne le dit', () => {
      expect(none.low).toBe(269 - 800);
      const ticked = low({ 't:e:loyer': { amount: 800, on: '2026-12-30' } });
      expect(ticked.low).toBe(none.low);
      expect(ticked.lines).toContainEqual({ date: '2026-12-30', label: 'Loyer', amount: -800, doneOn: '2026-12-30' });
      const paid: SavingsAccount = {
        ...la,
        movements: [{ id: 'm', date: '2026-12-30', amount: 500, type: 'IN', label: 'Ma paie', payId: 'p' }],
      };
      expect(low({ 's:la': { amount: 500, movementId: 'm' } }, { accounts: [cc(900), paid] }).low).toBe(none.low);
      // Le montant vraiment viré compte, pas celui du conseil.
      expect(low({ 't:e:loyer': { amount: 750, on: '2026-12-30' } }).low).toBe(none.low + 50);
    });

    it('fait avant le solde noté, ou coche ancienne sans date : déjà dedans', () => {
      for (const d of [{ amount: 800, on: '2026-12-27' }, { amount: 800 }]) {
        const p = low({ 't:e:loyer': d });
        expect(p.low).toBe(none.low + 800);
        expect(p.lines.some(l => l.label === 'Loyer')).toBe(false);
      }
    });

    it('le même jour : l’ordre des deux gestes tranche, et noter le solde de nouveau lève le doute', () => {
      const day = '2026-12-30',
        at = (h: number) => `${day}T${String(h).padStart(2, '0')}:00:00.000Z`;
      const noted = (h: number | undefined, amount = 900): SavingsAccount => ({
        ...cc(amount, day),
        ...(h === undefined ? {} : { balanceNotedAt: at(h) }),
      });
      const rent = (accounts: SavingsAccount[], ticked?: number) =>
        low(
          { 't:e:loyer': { amount: 800, on: day, ...(ticked === undefined ? {} : { at: at(ticked) }) } },
          { accounts: [...accounts, la] },
        ).lines.filter(l => l.label === 'Loyer');
      expect(rent([noted(9)], 18)).toEqual([
        { date: '2026-12-31', label: 'Loyer', amount: -800, doneOn: day, unsure: true },
      ]);
      // 50 € ajoutés à la main sur le compte courant depuis : ce n'est pas un nouveau solde.
      expect(rent([noted(9, 950)], 18)).toHaveLength(1);
      // Solde noté après la coche, du même montant ou non ; solde ou coche sans instant.
      expect(rent([noted(20)], 18)).toEqual([]);
      expect(rent([noted(20, 100)], 18)).toEqual([]);
      expect(rent([noted(undefined)], 18)).toEqual([]);
      expect(rent([noted(9)])).toEqual([]);
    });

    it('« Déjà enregistré » sur un versement automatique : une seule sortie', () => {
      const auto = {
        id: 'r',
        accountId: 'la',
        type: 'IN' as const,
        amount: 200,
        label: 'Épargne auto',
        dayOfMonth: 29,
        active: true,
      };
      const moved = (amount: number): SavingsAccount => ({
        ...la,
        movements: [{ id: 'm', date: '2026-12-29', amount, type: 'IN', label: 'Épargne auto' }],
      });
      const lines = [{ key: 's:la', label: 'Livret A', amount: 200, kind: 'saving' as const, accountId: 'la' }];
      const p = computeLowPoint(
        doc({
          accounts: [cc(900), moved(200)],
          recurringMovements: [auto],
          pays: [{ ...pay, lines, done: { 's:la': { amount: 200, alreadyRecorded: true } } }],
        }),
        '2026-12-30',
      )!;
      expect(p.lines.filter(l => l.date <= '2026-12-31').map(l => [l.label, l.amount])).toEqual([
        ['Épargne auto', -200],
      ]);
    });

    it('« Tout est fait » a noté ce qui reste : rien n’est retiré deux fois', () => {
      const accounts = [cc(100, '2026-12-30'), la];
      const p = computeLowPoint(
        doc({
          accounts,
          pays: [
            {
              ...pay,
              done: { 't:e:loyer': { amount: 800, on: '2026-12-31' } },
              currentReading: { accountId: 'cc', date: '2026-12-30', stays: 100 },
            },
          ],
        }),
        '2026-12-31',
      )!;
      expect(p.lines.some(l => l.label === 'Loyer')).toBe(false);
    });

    it('« Déjà enregistré » : un versement simple est encore dans le solde, un virement depuis le compte courant en est sorti', () => {
      const saved = (linkId?: string): SavingsAccount => ({
        ...la,
        movements: [
          { id: 'm', date: '2026-12-29', amount: 500, type: 'IN', label: 'Virement', ...(linkId ? { linkId } : {}) },
        ],
      });
      const done = { 's:la': { amount: 500, alreadyRecorded: true, at: '2026-12-30T18:00:00.000Z' } };
      // Saisi le jour du solde : on ne sait pas lequel est venu en premier, il est retiré et l'écran le dit.
      const sameDay: SavingsAccount = { ...cc(900, '2026-12-29'), balanceNotedAt: '2026-12-29T08:00:00.000Z' };
      expect(low(done, { accounts: [sameDay, saved()] }).lines).toContainEqual(
        expect.objectContaining({ label: 'Livret A', doneOn: '2026-12-29', unsure: true }),
      );
      // Hausse lue en actualisant le livret : le virement a pu partir avant ce jour-là.
      const read: SavingsAccount = {
        ...la,
        movements: [{ id: 'm', date: '2026-12-29', amount: 500, type: 'IN', label: 'Actualisation', tag: 'reading' }],
      };
      expect(low(done, { accounts: [cc(900), read] }).lines).toContainEqual(
        expect.objectContaining({ label: 'Livret A', unsure: true }),
      );
      expect(low(done, { accounts: [cc(900), saved()] }).lines).toContainEqual({
        date: '2026-12-30',
        label: 'Livret A',
        amount: -500,
        doneOn: '2026-12-29',
      });
      const from: SavingsAccount = {
        ...cc(400),
        movements: [{ id: 'o', date: '2026-12-29', amount: 500, type: 'OUT', label: 'Virement', linkId: 'v' }],
      };
      expect(low(done, { accounts: [from, saved('v')] }).lines.some(l => l.label === 'Livret A')).toBe(false);
    });
  });

  it('échéance automatique du compte courant déjà enregistrée : comptée une fois', () => {
    const recurringMovements = [
      { id: 'r', accountId: 'cc', amount: 90, type: 'OUT' as const, label: 'Cantine', dayOfMonth: 30, active: true },
    ];
    const at = (movements: SavingsAccount['movements']) =>
      computeLowPoint(
        doc({ accounts: [{ ...cc(900), movements }, la], recurringMovements }),
        '2026-12-30',
      )!.lines.filter(l => l.label === 'Cantine');
    expect(at([])).toEqual([{ date: '2026-12-30', label: 'Cantine', amount: -90 }]);
    expect(at([{ id: 'm', date: '2026-12-30', amount: 90, type: 'OUT', label: 'Cantine' }])).toEqual([]);
  });
});
