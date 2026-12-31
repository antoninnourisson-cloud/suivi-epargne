import { describe, it, expect } from 'vitest';
import {
  loanReserveMoves,
  recentPayWindows,
  savedBetween,
  savingsByMonth,
  computeGoodMonths,
  computeMilestones,
  nextMilestone,
  computePayReview,
  detectPayslipAnomalies,
  motivationSettings,
  respitesLeft,
  validRespites,
} from './motivation';
import { AccountMovement, AccountType, PayslipRecord, SavingsAccount, StudentLoan, type PayRecord } from '../types';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { loanGoalCut, loanReserveOut } from './loan';
// Début d'un mois d'épargne sans paie déclarée (ex-payWindowStart de ce module).
import { expectedPayStart as payWindowStart } from './payCalendar';

const mv = (
  date: string,
  amount: number,
  type: 'IN' | 'OUT' = 'IN',
  extra: Partial<AccountMovement> = {},
): AccountMovement => ({ id: `${date}-${amount}-${type}`, date, amount, type, label: 'x', ...extra });
const account = (movements: AccountMovement[], over: Partial<SavingsAccount> = {}): SavingsAccount => ({
  id: 'la',
  name: 'Livret A',
  institution: 'B',
  type: AccountType.LIVRET_A,
  totalAmount: 1000,
  ownedAmount: 1000,
  parentalCapital: 0,
  movements,
  ...over,
});
const slip = (period: string, addedAt: string, extracted: Partial<PayslipRecord['extracted']> = {}): PayslipRecord => ({
  id: `${period}-${addedAt}`,
  fileId: 'f',
  fileName: 'f.pdf',
  addedAt,
  reviewed: true,
  extracted: { period, ...extracted },
});

describe('réglages', () => {
  it('active par défaut, seuil 500 €, désactivable', () => {
    expect(motivationSettings(undefined)).toEqual({ enabled: true, threshold: 500 });
    expect(motivationSettings({ gamification: false, goodMonthThreshold: 800 })).toEqual({
      enabled: false,
      threshold: 800,
    });
    expect(motivationSettings({ goodMonthThreshold: 0 }).threshold).toBe(500);
  });
});

describe('fenêtres de 30 jours à partir de la paie', () => {
  it("part de l'enregistrement de la fiche de paie quand il tombe à une semaine près du jour de paie", () => {
    expect(payWindowStart('2026-09', 27, [slip('2026-09', '2026-09-29T10:00:00Z')])).toEqual({
      start: '2026-09-29',
      source: 'payslip',
    });
  });
  it('ignore une fiche enregistrée trop tard et revient au jour de paie', () => {
    expect(payWindowStart('2026-09', 27, [slip('2026-09', '2026-10-12T10:00:00Z')])).toEqual({
      start: '2026-09-25',
      source: 'payday',
    });
  });
  it('sans jour de paie ni fiche : le 1er du mois ; un 31 devient le 30', () => {
    expect(payWindowStart('2026-09', undefined)).toEqual({ start: '2026-09-01', source: 'calendar' });
    expect(payWindowStart('2026-09', 31).start).toBe('2026-09-30');
  });
  it("dure 30 jours et ne crée pas la fenêtre d'une paie pas encore tombée", () => {
    const w = recentPayWindows('2026-10-02', 27, [], 3);
    expect(w.map(x => x.start)).toEqual(['2026-07-27', '2026-08-27', '2026-09-25']);
    expect(w[2].end).toBe('2026-10-27');
  });
});

describe('argent mis de côté', () => {
  it("ne compte que l'épargne propre : pas les comptes courants, valorisations, part des parents ni solde initial", () => {
    const accts = [
      account([
        mv('2026-09-28', 400),
        mv('2026-09-30', 50, 'OUT'),
        mv('2026-09-29', 999, 'IN', { kind: 'valuation' }),
        mv('2026-09-29', 300, 'IN', { kind: 'parental' }),
      ]),
      account([mv('2026-09-28', 5000)], { id: 'cc', type: AccountType.COMPTE_COURANT }),
    ];
    expect(savedBetween(accts, '2026-09-27', '2026-10-27', '2026-10-02')).toBe(350);
  });
  it("s'arrête à aujourd'hui", () => {
    expect(savedBetween([account([mv('2026-10-05', 100)])], '2026-09-27', '2026-10-27', '2026-10-02')).toBe(0);
  });
});

describe('bons mois et séries', () => {
  const monthly = (amounts: number[]) => account(amounts.map((a, i) => mv(`2026-0${i + 1}-28`, a)));

  it("un bon mois = au moins le seuil sur la fenêtre ; la série compte les mois réussis d'affilée", () => {
    const r = computeGoodMonths({ accounts: [monthly([600, 700, 550])], today: '2026-04-30', paydayDay: 27 });
    expect(r.months.filter(m => !m.inProgress).map(m => m.good)).toEqual([true, true, true]);
    expect(r.streak).toBe(3);
    expect(r.goodCount).toBe(3);
  });
  it("un joker par an couvre un mois raté ; le second mois raté de l'année casse la série", () => {
    const r = computeGoodMonths({ accounts: [monthly([600, 100, 600, 100, 600])], today: '2026-06-30', paydayDay: 27 });
    // Clé = mois d'épargne (paie du 27 février → mars) ; payMonth garde le mois de versement.
    expect(r.months.find(m => m.key === '2026-03')).toMatchObject({ payMonth: '2026-02', joker: true });
    expect(r.jokersUsed).toEqual(['2026']);
    expect(r.bestStreak).toBe(2);
    expect(r.streak).toBe(1);
  });
  it("le mois en cours ne casse rien tant qu'il n'est pas fini, et compte dès qu'il est acquis", () => {
    const pending = computeGoodMonths({
      accounts: [account([mv('2026-03-28', 600), mv('2026-04-28', 100)])],
      today: '2026-05-02',
      paydayDay: 27,
    });
    expect(pending.current).toMatchObject({ key: '2026-05', payMonth: '2026-04' });
    expect(pending.current?.good).toBe(false);
    expect(pending.streak).toBe(1);
    const reached = computeGoodMonths({
      accounts: [account([mv('2026-03-28', 600), mv('2026-04-28', 600)])],
      today: '2026-05-02',
      paydayDay: 27,
    });
    expect(reached.streak).toBe(2);
  });
  it("ne pénalise pas les mois d'avant le début du suivi", () => {
    const r = computeGoodMonths({ accounts: [account([mv('2026-05-28', 600)])], today: '2026-06-20', paydayDay: 27 });
    expect(r.months.map(m => m.key)).toEqual(['2026-06']);
    expect(r.jokersUsed).toEqual([]);
  });
  it("le joker appartient à l'année du mois d'épargne : un mois raté sur la paie du 27 décembre compte l'année d'après", () => {
    // Bons mois jusqu'à décembre 2026, épargne de janvier 2027 (paie du 27 décembre) ratée.
    const acc = account([mv('2026-10-28', 600), mv('2026-11-28', 600), mv('2026-12-28', 100), mv('2027-01-28', 600)]);
    const r = computeGoodMonths({ accounts: [acc], today: '2027-02-10', paydayDay: 27 });
    expect(r.months.find(m => m.key === '2027-01')).toMatchObject({ start: '2026-12-24', joker: true });
    expect(r.jokersUsed).toEqual(['2027']);
  });
  it('mois de répit : ni bon mois, ni série cassée, ni joker utilisé ; deux par an au plus', () => {
    const acc = account([
      mv('2026-01-28', 600),
      mv('2026-02-28', 600),
      mv('2026-03-28', 100),
      mv('2026-04-28', 600),
      mv('2026-05-28', 0.01),
      mv('2026-06-28', 600),
    ]);
    const at = (respite?: string[]) =>
      computeGoodMonths({ accounts: [acc], today: '2026-07-20', paydayDay: 27, respite });
    // Sans répit : le joker couvre avril, juin casse la série.
    expect(at()).toMatchObject({ streak: 1, jokersUsed: ['2026'] });
    const r = at(['2026-04', '2026-06']);
    expect(r).toMatchObject({ streak: 4, bestStreak: 4, goodCount: 4, jokersUsed: [] });
    expect(r.months.filter(m => m.respite).map(m => m.key)).toEqual(['2026-04', '2026-06']);
    // Un mois de répit finalement réussi compte comme un bon mois.
    expect(at(['2026-03']).months.find(m => m.key === '2026-03')).toMatchObject({ good: true });
    expect(at(['2026-03']).months.some(m => m.respite)).toBe(false);
    expect(validRespites(['2026-09', '2026-01', 'x', '2026-05', '2027-01', '2026-01', 3])).toEqual([
      '2026-01',
      '2026-05',
      '2027-01',
    ]);
    expect(validRespites('2026-01')).toEqual([]);
    expect([
      respitesLeft(undefined, '2026-04'),
      respitesLeft(['2026-01'], '2026-04'),
      respitesLeft(['2026-01', '2026-02'], '2026-04'),
      respitesLeft(['2026-01', '2026-02'], '2027-01'),
    ]).toEqual([2, 1, 0, 2]);
    const review = computePayReview({
      accounts: [acc],
      goodMonths: computeGoodMonths({ accounts: [acc], today: '2026-04-28', paydayDay: 27, respite: ['2026-04'] }),
      today: '2026-04-28',
    });
    expect(review).toMatchObject({ key: '2026-04', respite: true, good: false });
    expect(review?.insight).toMatch(/^Mois de répit : 100\s€ mis de côté quand même\. La série continue\.$/);
    expect(review?.action).toBeUndefined();
  });
  it('trente mois d’historique : série, record et jokers sur tout le suivi, douze mois affichés (AUDIT-BUG-08)', () => {
    // De janvier 2024 à juin 2026, 600 € le 28 ; versements ratés fin septembre 2025, puis fin mars 2026.
    const all = Array.from(
      { length: 30 },
      (_, i) => `${2024 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`,
    );
    const acc = account(all.map(m => mv(`${m}-28`, m === '2025-09' || m === '2026-03' ? 50 : 600)));
    const r = computeGoodMonths({ accounts: [acc], today: '2026-07-20', paydayDay: 27 });
    expect(r.months).toHaveLength(12);
    expect(r.months.map(m => m.key)).toEqual([
      '2025-08',
      '2025-09',
      '2025-10',
      '2025-11',
      '2025-12',
      '2026-01',
      '2026-02',
      '2026-03',
      '2026-04',
      '2026-05',
      '2026-06',
      '2026-07',
    ]);
    // 28 bons mois ; les deux jokers relient tout. Sur douze mois, la série s'arrêtait à dix.
    expect(r).toMatchObject({
      streak: 28,
      bestStreak: 28,
      goodCount: 28,
      jokersUsed: ['2025', '2026'],
      lastGood: '2026-07',
    });
    expect(
      computeGoodMonths({ accounts: [acc], today: '2026-07-20', paydayDay: 27, count: Infinity }).months,
    ).toHaveLength(30);
    // Un joker sorti de l'affichage reste utilisé : le second mois raté de la même année casse la série.
    const twice = account(all.map(m => mv(`${m}-28`, m === '2025-01' || m === '2025-11' ? 50 : 600)));
    expect(computeGoodMonths({ accounts: [twice], today: '2026-07-20', paydayDay: 27 })).toMatchObject({
      streak: 7,
      bestStreak: 21,
      jokersUsed: ['2025'],
    });
  });
  it('versement daté d’après la fin de son mois, mais rattaché à sa paie : le mois compte', () => {
    const pays = [
      { id: 'p', receivedOn: '2026-08-27', savingsMonth: '2026-09' },
      { id: 'q', receivedOn: '2026-09-26', savingsMonth: '2026-10' },
    ];
    const acc = account([mv('2026-09-28', 600, 'IN', { payId: 'p' })]);
    const r = computeGoodMonths({ accounts: [acc], today: '2026-10-05', paydayDay: 27, pays });
    expect(r.months.map(m => [m.key, m.saved])).toEqual([
      ['2026-09', 600],
      ['2026-10', 0],
    ]);
  });
  it('mois suivis : du premier versement à aujourd’hui, avec leurs mois à 0 € ; aucun sans versement', () => {
    const of = (movements: AccountMovement[], trackingStartISO?: string) =>
      savingsByMonth({
        accounts: [
          account(movements),
          account([mv('2026-01-05', 900)], { id: 'cc', type: AccountType.COMPTE_COURANT }),
        ],
        today: '2026-07-10',
        paydayDay: undefined,
        trackingStartISO,
        fromKey: '2025-01',
        toKey: '2026-12',
      }).map(m => [m.key, m.saved]);
    expect(of([mv('2026-04-10', 100), mv('2026-06-10', 200)])).toEqual([
      ['2026-04', 100],
      ['2026-05', 0],
      ['2026-06', 200],
      ['2026-07', 0],
    ]);
    expect(of([mv('2026-04-10', 100), mv('2026-06-10', 200)], '2026-06-01')).toEqual([
      ['2026-06', 200],
      ['2026-07', 0],
    ]);
    expect(of([])).toEqual([]);
  });
  it('respecte un seuil personnalisé', () => {
    const r = computeGoodMonths({ accounts: [monthly([600])], today: '2026-02-20', paydayDay: 27, threshold: 800 });
    expect(r.months[0].good).toBe(false);
  });
});

/** Paie déclarée, son plan figé avec elle : `saving` € à placer. */
const paidWith = (savingsMonth: string, receivedOn: string, saving: number): PayRecord => ({
  id: `p-${savingsMonth}`,
  savingsMonth,
  receivedOn,
  amount: 2000,
  done: {},
  lines: [{ key: 'saving:la', kind: 'saving', label: 'Livret A', amount: saving }],
});

describe('prêt étudiant : le rembourser compte pour le bon mois', () => {
  // Épargne de février : du 27 janvier au 26 février. Prélèvement le 5.
  const loan = { monthly: 310, nextOn: '2027-02-05', count: 6, reserve: 2000 };
  const february = (
    movements: AccountMovement[],
    over: Partial<StudentLoan> = {},
    today = '2027-02-28',
    extra: SavingsAccount[] = [],
  ) => {
    const accounts = [account([mv('2026-12-28', 600), ...movements]), ...extra];
    const goodMonths = computeGoodMonths({ accounts, today, paydayDay: 27, loan: { ...loan, ...over } });
    return {
      month: goodMonths.months.find(m => m.key === '2027-02')!,
      review: computePayReview({ accounts, goodMonths, today, pays: [paidWith('2027-02', '2027-01-27', 500)] }),
      goodMonths,
    };
  };
  const plain = (s?: string) => (s ?? '').replace(/\s/g, ' ');

  it('avec la paie ou avec la réserve : même effort, même réponse', () => {
    const pay = february([mv('2027-01-28', 215)]);
    expect(pay.month).toMatchObject({ saved: 215, loan: 310, good: true });
    expect(plain(pay.review!.insight)).toBe('Bon mois : 215 € mis de côté et 310 € de prêt remboursés.');
    // La réserve paie : 525 € placés avec la paie, 310 € repris.
    const reserve = february([mv('2027-01-28', 525), mv('2027-02-04', 310, 'OUT')], { fromReserve: ['2027-02'] });
    expect(reserve.month).toMatchObject({ saved: 215, loan: 310, good: true });
    expect(february([mv('2027-01-28', 189.99)]).month.good).toBe(false);
    expect(february([mv('2027-01-28', 190)]).month.good).toBe(true);
  });

  it('paie ou réserve, le mois seul : phrases justes sans rien de plus à côté', () => {
    expect(plain(february([], { monthly: 700 }).review!.insight)).toBe('Bon mois : 700 € de prêt remboursés.');
    expect(
      plain(
        february([mv('2027-01-28', 600), mv('2027-02-04', 700, 'OUT')], { monthly: 700, fromReserve: ['2027-02'] })
          .review!.insight,
      ),
    ).toBe('Bon mois : 600 € mis de côté, avant la mensualité du prêt.');
    expect(plain(february([mv('2027-01-28', 100)]).review!.insight)).toBe('Il a manqué 90 € pour un bon mois.');
  });

  it('réserve : un virement pas encore noté, ou entre deux livrets, ne fait pas un bon mois', () => {
    const from = { fromReserve: ['2027-02'] };
    expect(february([mv('2027-01-28', 215)], from).month).toMatchObject({ saved: 215, good: false });
    const other = account([mv('2027-02-04', 310, 'IN', { linkId: 'v' })], { id: 'ldds', type: AccountType.LDDS });
    expect(
      february([mv('2027-01-28', 215), mv('2027-02-04', 310, 'OUT', { linkId: 'v' })], from, '2027-02-28', [other])
        .month.loan,
    ).toBeUndefined();
    // Vers le compte courant : l'argent sort bien de l'épargne.
    const current = account([mv('2027-02-04', 310, 'IN', { linkId: 'v' })], {
      id: 'cc',
      type: AccountType.COMPTE_COURANT,
    });
    expect(
      february([mv('2027-01-28', 525), mv('2027-02-04', 310, 'OUT', { linkId: 'v' })], from, '2027-02-28', [current])
        .month,
    ).toMatchObject({ saved: 215, loan: 310, good: true });
  });

  it("réserve virée avant le prélèvement, le mois d'épargne d'avant : elle compte dans le mois où l'argent est sorti", () => {
    // Prélèvement le 28, lendemain de la paie : le rappel demande le virement le 25, encore dans l'épargne de janvier.
    const loan = { monthly: 310, nextOn: '2027-01-28', count: 6, reserve: 2000, fromReserve: ['2027-01'] };
    const accounts = [account([mv('2026-12-28', 600), mv('2027-01-25', 310, 'OUT'), mv('2027-01-28', 600)])];
    const { months } = computeGoodMonths({ accounts, today: '2027-02-10', paydayDay: 27, loan });
    expect(months.slice(-2)).toMatchObject([
      { key: '2027-01', saved: 290, loan: 310, good: true },
      { key: '2027-02', saved: 600, good: true },
    ]);
    expect(months.at(-1)?.loan).toBeUndefined();
    const moves = loanReserveMoves(loan, accounts, '2027-02-10');
    expect(moves).toEqual([{ date: '2027-01-25', amount: 310, dueOn: '2027-01-28' }]);
    // L'objectif baisse dans ce même mois, pas dans celui du prélèvement : 600 € placés, 310 € repris, objectif tenu.
    const cut = (month: string) => loanGoalCut(loan, month, { paydayDay: 27 }, { fixedSavings: false, moves });
    expect([cut('2027-01'), cut('2027-02')]).toEqual([310, 0]);
    const goodMonths = computeGoodMonths({ accounts, today: '2027-01-27', paydayDay: 27, loan });
    const reserveOut = (month: string) => loanReserveOut(loan, month, { paydayDay: 27 }, moves);
    expect(
      computePayReview({
        accounts,
        goodMonths,
        today: '2027-01-27',
        pays: [paidWith('2027-01', '2026-12-27', 600)],
        reserveOut,
      }),
    ).toMatchObject({ key: '2027-01', saved: 290, plan: 290, loan: 310 });
  });

  it('retraits de la réserve : une mensualité chacun, dans la limite de son montant, sans rien prendre aux autres', () => {
    const loan = {
      monthly: 310.45,
      nextOn: '2027-02-05',
      count: 3,
      reserve: 2000,
      fromReserve: ['2027-02', '2027-03'],
    };
    const moves = (movements: AccountMovement[], today = '2027-06-01') =>
      loanReserveMoves(loan, [account(movements)], today).map(m => `${m.date} ${m.amount} ${m.dueOn}`);
    // En deux fois, avec un retrait trop grand : seul ce qui manque est compté.
    expect(moves([mv('2027-01-28', 100, 'OUT'), mv('2027-02-06', 500, 'OUT')])).toEqual([
      '2027-01-28 100 2027-02-05',
      '2027-02-06 210.45 2027-02-05',
    ]);
    // Trop tôt (11 jours avant), puis dès dix jours avant ; au-delà, c'est la mensualité suivante.
    expect(moves([mv('2027-01-25', 310.45, 'OUT')])).toEqual([]);
    expect(moves([mv('2027-01-26', 310.45, 'OUT'), mv('2027-02-23', 310.45, 'OUT')])).toEqual([
      '2027-01-26 310.45 2027-02-05',
      '2027-02-23 310.45 2027-03-05',
    ]);
    // Avril est payé par la paie : un retrait à ce moment n'est pas celui du prêt. Ni un retrait daté d'après aujourd'hui.
    expect(moves([mv('2027-04-02', 310.45, 'OUT')])).toEqual([]);
    expect(moves([mv('2027-02-04', 310.45, 'OUT')], '2027-02-03')).toEqual([]);
    expect(loanReserveMoves(undefined, [], '2027-02-10')).toEqual([]);
  });

  it("bilan : l'objectif est celui du mois, mensualité déduite", () => {
    const accounts = [account([mv('2026-12-28', 600), mv('2027-01-28', 190)])];
    const today = '2027-02-28';
    const goodMonths = computeGoodMonths({ accounts, today, paydayDay: 27, loan });
    // La paie a gardé la mensualité : son plan figé n'attendait déjà plus que 190 €.
    expect(
      computePayReview({ accounts, goodMonths, today, pays: [paidWith('2027-02', '2027-01-27', 190)] }),
    ).toMatchObject({ saved: 190, loan: 310, plan: 190 });
    // Montant fixe d'épargne par paie : la paie paie le prêt sans que l'objectif bouge ; la réserve, elle, le baisse.
    const fixed = { fixedSavings: true, moves: [] };
    expect([
      loanGoalCut(loan, '2027-02', { paydayDay: 27 }, fixed),
      loanGoalCut({ ...loan, fromReserve: ['2027-02'] }, '2027-02', { paydayDay: 27 }, fixed),
    ]).toEqual([0, 310]);
    // Mensualité prise dans la réserve au-dessus de l'épargne prévue : plus d'objectif, jamais un objectif négatif.
    const reserveOut = (month: string) =>
      loanReserveOut({ ...loan, fromReserve: ['2027-02'] }, month, { paydayDay: 27 }, []);
    expect(
      computePayReview({ accounts, goodMonths, today, pays: [paidWith('2027-02', '2027-01-27', 300)], reserveOut })
        ?.plan,
    ).toBeUndefined();
  });

  it('payée par vos parents, ou pas encore prélevée : elle ne compte pas', () => {
    expect(february([mv('2027-01-28', 215)], { parents: 2 }).month).toMatchObject({ good: false });
    const before = february([mv('2027-01-28', 215)], {}, '2027-02-04').goodMonths;
    expect(before.current).toMatchObject({ saved: 215, good: false });
    expect(before.current?.loan).toBeUndefined();
  });

  it('jalons : la moitié, puis remboursé ; aucun sans prêt', () => {
    const goodMonths = february([]).goodMonths;
    const ids = (paid?: number) =>
      computeMilestones({
        accounts: [],
        fiscalConfig: DEFAULT_FISCAL_CONFIG,
        mySavings: 0,
        monthlySpending: 0,
        goodMonths,
        ...(paid === undefined ? {} : { loan: { paid, total: 5 } }),
      })
        .filter(m => m.id.startsWith('loan-'))
        .map(m => `${m.id} ${m.achieved} ${Math.round((m.progress ?? 0) * 100)}`);
    expect(ids(2)).toEqual(['loan-half false 67', 'loan-done false 40']);
    expect(ids(3)).toEqual(['loan-half true 100', 'loan-done false 60']);
    expect(ids(5)).toEqual(['loan-half true 100', 'loan-done true 100']);
    expect(ids()).toEqual([]);
  });
});

describe('jalons', () => {
  const gm = computeGoodMonths({
    accounts: [account([mv('2026-01-28', 600), mv('2026-02-28', 600), mv('2026-03-28', 600)])],
    today: '2026-04-20',
    paydayDay: 27,
  });
  const base = { fiscalConfig: DEFAULT_FISCAL_CONFIG, mySavings: 12_000, monthlySpending: 1000, goodMonths: gm };

  it('livret au plafond : sans plafond écrit dans le compte, et d’après la loi du moment (AUDIT-FIN-14)', () => {
    const full = (livretA: number, ceiling?: number) =>
      computeMilestones({
        ...base,
        fiscalConfig: { ceilings: { ...DEFAULT_FISCAL_CONFIG.ceilings, livretA } },
        accounts: [account([], { totalAmount: 22_950, ownedAmount: 22_950, ceiling })],
      }).find(m => m.id === 'livret-full');
    for (const ceiling of [undefined, 22_950]) {
      expect(full(22_950, ceiling)?.achieved).toBe(true);
      expect(full(25_000, ceiling)).toMatchObject({ achieved: false, progress: 0.918 });
      expect(full(25_000, ceiling)?.detail).toMatch(/22\s950\s€ sur 25\s000\s€\.$/);
    }
  });

  it('reconnaît premier bon mois, série de 3, palier de 10 000 € et livret au plafond', () => {
    const list = computeMilestones({
      ...base,
      accounts: [account([], { totalAmount: 22_950, ceiling: 22_950, ownedAmount: 22_950 })],
    });
    const done = list.filter(m => m.achieved).map(m => m.id);
    expect(done).toEqual(
      expect.arrayContaining([
        'good-month-1',
        'streak-3',
        'savings-10000',
        'livret-full',
        'emergency-3',
        'emergency-6',
      ]),
    );
    expect(done).not.toContain('savings-25000');
    // Réservé au prêt étudiant : hors de la précaution, comme sur sa jauge. L'épargne, elle, ne change pas.
    const reserved = computeMilestones({
      ...base,
      reserved: 18_000,
      accounts: [account([], { totalAmount: 22_950, ceiling: 22_950, ownedAmount: 22_950 })],
    })
      .filter(m => m.achieved)
      .map(m => m.id);
    expect(reserved).toEqual(expect.arrayContaining(['savings-10000', 'emergency-3']));
    expect(reserved).not.toContain('emergency-6');
  });
  it('ne parle des parents que tant que leur capital est sur les comptes (mode solo ensuite)', () => {
    const tier = (accounts: Parameters<typeof computeMilestones>[0]['accounts']) =>
      computeMilestones({ ...base, accounts }).find(m => m.id === 'savings-10000')?.detail;
    expect(tier([account([], { parentalCapital: 500, totalAmount: 1500 })])).toBe(
      'Votre part, hors capital de vos parents.',
    );
    expect(tier([account([])])).toBe('Le total de vos comptes.');
  });
  it("ne récompense ni crypto ni nombre d'opérations", () => {
    const ids = computeMilestones({ ...base, accounts: [] })
      .map(m => m.id)
      .join(' ');
    expect(ids).not.toMatch(/crypto|transaction|operation/);
  });
  it('propose comme prochain jalon le plus avancé', () => {
    const list = computeMilestones({ ...base, accounts: [] });
    expect(nextMilestone(list)?.id).toBe('streak-6');
  });
  it('ajoute « premier bon mois en solo » après la restitution', () => {
    const list = computeMilestones({ ...base, accounts: [], restitutionDoneOn: '2026-02-01' });
    expect(list.find(m => m.id === 'solo-month')?.achieved).toBe(true);
  });
  it("« premier bon mois en solo » : l'épargne de janvier (paie du 27 décembre) compte pour une restitution le 1er janvier", () => {
    const solo = (months: number[], restitutionDoneOn: string) => {
      const goodMonths = computeGoodMonths({
        accounts: [account(months.map((a, i) => mv(i === 0 ? '2026-12-28' : '2027-01-28', a)))],
        today: '2027-01-20',
        paydayDay: 27,
      });
      return computeMilestones({ ...base, goodMonths, accounts: [], restitutionDoneOn }).find(
        m => m.id === 'solo-month',
      )?.achieved;
    };
    // Fenêtre du 27 décembre 2026 au 27 janvier 2027 = épargne de janvier, premier mois solo.
    expect(solo([600], '2027-01-01')).toBe(true);
    // Restitution le 20 janvier : le mois solo est février (règle du 15), pas encore joué.
    expect(solo([600], '2027-01-20')).toBe(false);
  });
});

describe('point de paie', () => {
  it('résume la dernière paie terminée : versements, retraits, valorisation, par compte, un enseignement', () => {
    const acc = account([
      mv('2026-03-28', 700),
      mv('2026-04-10', 100, 'OUT'),
      mv('2026-04-01', 40, 'IN', { kind: 'valuation' }),
    ]);
    const gm = computeGoodMonths({ accounts: [acc], today: '2026-05-02', paydayDay: 27 });
    const r = computePayReview({
      accounts: [acc],
      goodMonths: gm,
      today: '2026-05-02',
      pays: [paidWith('2026-04', '2026-03-27', 500)],
    });
    expect(r).toMatchObject({
      key: '2026-04',
      payMonth: '2026-03',
      saved: 600,
      good: true,
      deposits: 700,
      withdrawals: 100,
      valuation: 40,
    });
    expect(r?.byAccount).toEqual([{ accountId: 'la', name: 'Livret A', net: 600 }]);
    expect(r?.insight).toBe('Objectif tenu : 100 € de plus que prévu.');
    expect(r?.action).toBeUndefined();
  });
  it("jugé avec le plan de la paie de ce mois-là : un autre plan depuis n'y change rien (AUDIT-TIME-09)", () => {
    const acc = account([mv('2026-03-28', 700)]);
    const goodMonths = computeGoodMonths({ accounts: [acc], today: '2026-05-02', paydayDay: 27 });
    const april = paidWith('2026-04', '2026-03-27', 700);
    const review = (pays: PayRecord[]) => computePayReview({ accounts: [acc], goodMonths, today: '2026-05-02', pays });
    expect(review([april])).toMatchObject({ plan: 700 });
    expect(review([april])?.insight).toMatch(/^Objectif tenu/);
    // La paie suivante a un autre plan : même bilan d'avril.
    expect(review([april, paidWith('2026-05', '2026-04-27', 1200)])).toEqual(review([april]));
    // Une prime répartie le même mois s'ajoute à son objectif.
    expect(review([april, { ...paidWith('2026-04', '2026-04-10', 200), id: 'prime', kind: 'extra' }])).toMatchObject({
      plan: 900,
    });
    // 800 € conseillés, un seul compte avec 100 € de place : l'objectif reste 800 €, pas 100 €.
    const room = { ...paidWith('2026-04', '2026-03-27', 100), unplaced: 700 };
    expect(review([room])).toMatchObject({ plan: 800, insight: expect.stringMatching(/^Bon mois/) });
    // Une ligne ajoutée à la main n'est pas conseillée : elle ne relève pas l'objectif.
    expect(
      review([
        {
          ...april,
          lines: [
            ...april.lines,
            { key: 'a:pea', label: 'PEA', amount: 200, kind: 'saving', accountId: 'pea', added: true },
          ],
        },
      ]),
    ).toMatchObject({ plan: 700 });
    // Paie pas déclarée, ou sans plan figé : aucun objectif annoncé.
    expect(review([])?.plan).toBeUndefined();
    expect(review([{ ...april, lines: [] }])?.plan).toBeUndefined();
  });
  it("versement noté en trop puis corrigé : il diminue les versements, ce n'est pas un retrait", () => {
    const review = (movements: AccountMovement[]) => {
      const acc = account(movements);
      return computePayReview({
        accounts: [acc],
        goodMonths: computeGoodMonths({ accounts: [acc], today: '2026-05-02', paydayDay: 27 }),
        today: '2026-05-02',
      });
    };
    expect(review([mv('2026-03-28', 700), mv('2026-04-10', 200, 'OUT', { tag: 'deposit-correction' })])).toMatchObject({
      saved: 500,
      deposits: 500,
      withdrawals: 0,
    });
    // Correction plus grande que les versements du mois : jamais de versements négatifs.
    expect(review([mv('2026-03-28', 100), mv('2026-04-10', 300, 'OUT', { tag: 'deposit-correction' })])).toMatchObject({
      saved: -200,
      deposits: 0,
      withdrawals: 200,
    });
    // Reprise d'un solde relu : fondue dans l'écart du même jour.
    expect(
      review([
        mv('2026-03-28', 700),
        mv('2026-04-10', 150, 'IN', { tag: 'reading' }),
        mv('2026-04-10', 150, 'OUT', { tag: 'reread', rereadOf: ['2026-04-10-150-IN'] }),
      ]),
    ).toMatchObject({ saved: 700, deposits: 700, withdrawals: 0 });
  });
  it('propose une action quand le mois est raté', () => {
    const acc = account([mv('2026-03-28', 200)]);
    const gm = computeGoodMonths({ accounts: [acc], today: '2026-05-02', paydayDay: 27 });
    const r = computePayReview({ accounts: [acc], goodMonths: gm, today: '2026-05-02' });
    expect(r?.insight).toBe('Il a manqué 300 € pour un bon mois.');
    expect(r?.action?.view).toBe('pilot');
  });
});

describe('contrôle des fiches de paie', () => {
  const series = (nets: number[]) => nets.map((n, i) => slip(`2026-0${i + 1}`, `2026-0${i + 1}-28`, { netPaid: n }));

  it('signale une fiche à plus de 15 % et 50 € de la médiane des précédentes', () => {
    const a = detectPayslipAnomalies(series([2000, 2010, 1990, 2400]));
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ period: '2026-04', field: 'netPaid', median: 2000 });
    expect(a[0].delta).toBeCloseTo(0.2);
  });
  it('se tait sous les seuils, avec moins de trois fiches, ou sur une fiche non relue', () => {
    expect(detectPayslipAnomalies(series([2000, 2010, 1990, 2200]))).toEqual([]);
    expect(detectPayslipAnomalies(series([2000, 3000]))).toEqual([]);
    const unreviewed = series([2000, 2010, 1990, 2400]).map((p, i) => (i === 3 ? { ...p, reviewed: false } : p));
    expect(detectPayslipAnomalies(unreviewed)).toEqual([]);
  });
});

describe('contrôle des fiches : rappel de salaire (AUDIT-FIN-31)', () => {
  it('une fiche qui « s’ajoute » n’est ni signalée, ni prise pour repère', () => {
    const usual = ['01', '02', '03'].map(m => slip(`2026-${m}`, `2026-${m}-28`, { netPaid: 2500 }));
    const back = { ...slip('2026-04', '2026-04-28', { netPaid: 420 }), id: 'rappel', addsToPeriod: true };
    expect(detectPayslipAnomalies([...usual, back, slip('2026-04', '2026-04-27', { netPaid: 2500 })])).toEqual([]);
    // Trois rappels ne font pas un repère : il manque toujours des fiches pour juger.
    const backs = ['01', '02', '03'].map(m => ({
      ...slip(`2026-${m}`, `2026-${m}-28`, { netPaid: 420 }),
      addsToPeriod: true,
    }));
    expect(detectPayslipAnomalies([...backs, usual[2]])).toEqual([]);
  });
});

describe('versements rattachés à une paie (payId)', () => {
  const pays = [
    { id: 'oct', receivedOn: '2026-10-27', savingsMonth: '2026-11' },
    { id: 'nov', receivedOn: '2026-11-25', savingsMonth: '2026-12' },
  ];
  const attribution = (key: string) => ({ key, payMonths: new Map(pays.map(p => [p.id, p.savingsMonth])) });

  it("sans payId, la date décide (comme avant) ; avec, le mois d'épargne de la paie, quelle que soit la date", () => {
    // Versement du 30 novembre au titre de la paie d'octobre, après une paie de novembre arrivée tôt.
    const acc = account([mv('2026-10-28', 400), mv('2026-11-30', 300, 'IN', { payId: 'oct' })]);
    expect(savedBetween([acc], '2026-10-27', '2026-11-25', '2026-12-05')).toBe(400);
    expect(savedBetween([acc], '2026-10-27', '2026-11-25', '2026-12-05', undefined, attribution('2026-11'))).toBe(700);
    expect(savedBetween([acc], '2026-11-25', '2026-12-25', '2026-12-05', undefined, attribution('2026-12'))).toBe(0);
  });
  it('une paie inconnue (supprimée) : le versement retombe sur sa date ; un versement futur ne compte pas', () => {
    const acc = account([
      mv('2026-11-02', 200, 'IN', { payId: 'disparue' }),
      mv('2026-12-20', 100, 'IN', { payId: 'oct' }),
    ]);
    expect(savedBetween([acc], '2026-10-27', '2026-11-25', '2026-11-10', undefined, attribution('2026-11'))).toBe(200);
  });
  it('bons mois et point de paie suivent le rattachement', () => {
    const acc = account([mv('2026-10-28', 300), mv('2026-11-27', 250, 'IN', { payId: 'oct' })]);
    const gm = computeGoodMonths({ accounts: [acc], today: '2026-12-02', paydayDay: 27, pays });
    const nov = gm.months.find(m => m.key === '2026-11')!;
    expect(nov).toMatchObject({ start: '2026-10-27', end: '2026-11-25', saved: 550, good: true, payMonth: '2026-10' });
    expect(gm.months.find(m => m.key === '2026-12')?.saved).toBe(0);
    const review = computePayReview({ accounts: [acc], goodMonths: gm, today: '2026-12-02', pays });
    expect(review).toMatchObject({ key: '2026-11', payMonth: '2026-10', saved: 550, deposits: 550 });
    // Sans les paies, le même versement compte à sa date (décembre).
    const legacy = computeGoodMonths({ accounts: [acc], today: '2026-12-02', paydayDay: 27 });
    expect(legacy.months.find(m => m.key === '2026-11')?.saved).toBe(300);
  });
});
