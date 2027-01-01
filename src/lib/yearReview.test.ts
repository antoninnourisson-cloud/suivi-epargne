import { describe, it, expect } from 'vitest';
import { buildYearInReview, defaultReviewYear, yearsWithData } from './yearReview';
import { computeYearReview } from './agenda';
import { computeGoodMonths } from './motivation';
import { AccountMovement, AccountType, GlobalAppData, SavingsAccount, StudentLoan } from '../types';

const acc = (over: Partial<SavingsAccount>): SavingsAccount => ({
  id: 'x',
  name: 'x',
  type: AccountType.LIVRET_A,
  institution: 'B',
  totalAmount: 1000,
  ownedAmount: 1000,
  parentalCapital: 0,
  interestRate: 0,
  movements: [],
  ...over,
});
const mv = (date: string, amount: number, type: 'IN' | 'OUT' = 'IN'): AccountMovement => ({
  id: `${date}-${amount}-${type}`,
  date,
  amount,
  label: 'Épargne',
  type,
});

// 2025 : 600 € le 10 de chaque mois (paie le 27 : le 10, c'est encore le mois d'épargne du mois
// même), sauf juin (100 €). Livret A à 3 %.
const moves2025 = Array.from({ length: 12 }, (_, m) =>
  mv(`2025-${String(m + 1).padStart(2, '0')}-10`, m === 5 ? 100 : 600),
);
const total2025 = moves2025.reduce((s, m) => s + m.amount, 0); // 6 700
const base = (over: Partial<GlobalAppData> = {}): GlobalAppData => ({
  accounts: [
    acc({
      id: 'la',
      name: 'Livret A',
      totalAmount: 15000,
      ownedAmount: 15000,
      interestRate: 3,
      openingDate: '2020-01-01',
      movements: [
        { id: 'init', date: '2024-12-01', amount: 8300, label: 'Solde initial', type: 'IN', tag: 'initial' },
        ...moves2025,
      ],
    }),
  ],
  expenses: [],
  history: [],
  config: {
    grossAnnual: 32000,
    leisureBudget: 0,
    projectSavings: 0,
    taxRateManual: 0,
    extraMonthlyIncome: 0,
    paydayDay: 27,
    paydayAmount: 700,
  },
  ...over,
});
// Les montants formatés utilisent des espaces insécables : on les normalise.
const plain = (s?: string) => (s ?? '').replace(/[  ]/g, ' ');
const NOW = new Date(2026, 0, 5, 9); // 5 janvier 2026 : 2025 est terminée

describe('buildYearInReview', () => {
  it("raconte une année complète dans l'ordre, avec les chiffres de computeYearReview", () => {
    const data = base();
    const r = buildYearInReview(data, 2025, NOW);
    const review = computeYearReview(data, 2025, NOW);
    expect(r.complete).toBe(true);
    expect(r.empty).toBe(false);
    expect(review.saved).toBe(total2025);
    expect(r.headline.id).toBe('saved');
    expect(r.headline.label).toBe('Mis de côté en 2025');
    expect(plain(r.headline.value)).toBe('6 700 €');
    const ids = r.pages.map(p => p.id);
    expect(ids[0]).toBe('saved');
    expect(ids).toEqual(
      expect.arrayContaining(['rate', 'net', 'interest', 'good-months', 'best-month', 'milestones', 'next-year']),
    );
    expect(ids.indexOf('net')).toBeLessThan(ids.indexOf('good-months'));
    expect(ids[ids.length - 1]).toBe('next-year');

    const page = (id: string) => r.pages.find(p => p.id === id)!;
    expect(plain(page('net').value)).toBe('15 000 €');
    expect(plain(page('net').text)).toContain('8 300 €');
    expect(plain(page('net').text)).toMatch(/\+6 700 €.*\+81 %/);
    expect(page('interest').label).toBe('Intérêts gagnés');
    expect(plain(page('best-month').value)).toBe('Janvier');
    // Juin raté (100 €) : couvert par le joker, la série continue.
    expect(plain(page('good-months').value)).toBe('11 sur 12');
    expect(plain(page('good-months').text)).toContain('joker');
    expect(plain(page('good-months').text)).toContain("11 bons mois d'affilée");
    expect(page('good-months').game).toBe(true);
    expect(page('milestones').items?.map(plain)).toEqual(
      expect.arrayContaining([
        'Premier bon mois',
        "3 bons mois d'affilée",
        "6 bons mois d'affilée",
        "10 000 € d'épargne",
      ]),
    );
    expect(page('milestones').items).not.toContain("12 bons mois d'affilée");
    expect(page('next-year').label).toBe('Cap sur 2026');
    expect(plain(page('next-year').text)).toContain('8 400 €');
  });

  it('prêt étudiant : il rattrape un mois serré, a ses jalons, et sa réserve est déduite de « Cap sur »', () => {
    // 450 € par mois depuis janvier 2025, 24 fois : la moitié en décembre 2025. Janvier et février 2026 avec la réserve.
    const loan: StudentLoan = {
      monthly: 450,
      nextOn: '2025-01-05',
      count: 24,
      reserve: 7000,
      fromReserve: ['2026-01', '2026-02'],
    };
    const page = (l: StudentLoan, id: string) =>
      buildYearInReview(base({ loan: l }), 2025, NOW).pages.find(p => p.id === id)!;
    // Juin : 100 € placés et 450 € de prêt.
    expect(plain(page(loan, 'good-months').value)).toBe('12 sur 12');
    expect(plain(page(loan, 'good-months').text)).toContain('Le prêt étudiant remboursé compte aussi.');
    expect(page(loan, 'milestones').items).toContain('Prêt étudiant : la moitié');
    expect(page(loan, 'milestones').items).not.toContain('Prêt étudiant remboursé');
    expect(page({ ...loan, count: 12 }, 'milestones').items).toEqual(
      expect.arrayContaining(['Prêt étudiant : la moitié', 'Prêt étudiant remboursé']),
    );
    // 12 × 700 € prévus, moins 900 € de réserve.
    expect(plain(page(loan, 'next-year').text)).toContain('7 500 €');
    expect(plain(page(loan, 'next-year').text)).toContain('une fois 900 € retirés pour votre prêt étudiant');
  });

  it('sans gamification : ni bons mois ni jalons, les chiffres restent', () => {
    const data = base({ config: { ...base().config, gamification: false } });
    const r = buildYearInReview(data, 2025, NOW);
    expect(r.gamification).toBe(false);
    expect(r.pages.some(p => p.game)).toBe(false);
    expect(r.pages.map(p => p.id)).toEqual(expect.arrayContaining(['saved', 'rate', 'net', 'interest', 'best-month']));
  });

  it("année vide : aucune page, mais un chiffre d'ouverture", () => {
    const r = buildYearInReview(base(), 2023, NOW);
    expect(r.empty).toBe(true);
    expect(r.pages).toEqual([]);
    expect(plain(r.headline.value)).toBe('0 €');
  });

  it('année en cours : libellés « en cours » et intérêts attendus', () => {
    const r = buildYearInReview(base(), 2025, new Date(2025, 9, 7, 9));
    expect(r.complete).toBe(false);
    expect(r.headline.text).toContain("L'année n'est pas finie");
    expect(r.pages.find(p => p.id === 'interest')?.label).toBe("Intérêts attendus sur l'année");
    expect(r.pages.find(p => p.id === 'net')?.text).toContain("aujourd'hui");
  });

  it("met en avant la restitution de l'année et annonce le passage en solo", () => {
    const done = {
      date: '2025-12-30',
      accounts: [{ accountId: 'la', name: 'Livret A', amount: 9500 }],
      interestsOffered: [],
    };
    const r = buildYearInReview(base({ parentalRestitution: { done } }), 2025, NOW);
    const p = r.pages.find(x => x.id === 'restitution')!;
    expect(plain(p.value)).toBe('9 500 €');
    expect(plain(p.text)).toContain('Vous avez rendu 9 500 € à vos parents');

    const planned = buildYearInReview(base({ parentalRestitution: { plannedDate: '2026-12-31' } }), 2025, NOW);
    expect(planned.pages.some(x => x.id === 'restitution')).toBe(false);
    expect(plain(planned.pages.find(x => x.id === 'next-year')?.text)).toContain('en solo');
  });

  it('date de restitution passée et pas enregistrée : « Cap sur » la dit au passé, jamais au futur', () => {
    // 5 janvier 2026 : la restitution prévue le 1er janvier 2026 n'a pas été enregistrée.
    const late = buildYearInReview(base({ parentalRestitution: { plannedDate: '2026-01-01' } }), 2025, NOW);
    const text = plain(late.pages.find(x => x.id === 'next-year')?.text);
    expect(text).toContain('devait leur revenir le 1er janvier 2026');
    expect(text).toContain('en solo');
    expect(text).not.toMatch(/Le 1er janvier 2026, le capital/);
    // Date à venir : au futur, comme avant.
    const ahead = buildYearInReview(base({ parentalRestitution: { plannedDate: '2026-01-31' } }), 2025, NOW);
    expect(plain(ahead.pages.find(x => x.id === 'next-year')?.text)).toContain(
      'Le 31 janvier 2026, le capital de vos parents leur revient',
    );
  });

  it("suivi commencé en cours d'année : le solde de départ est reconstitué au 1er janvier", () => {
    const data = base({ history: [{ date: '2025-10-07', totalAmount: 15000, ownedAmount: 15000 }] });
    const net = buildYearInReview(data, 2025, NOW).pages.find(p => p.id === 'net')!;
    expect(plain(net.text)).toContain("8 300 € en début d'année");
  });

  it('suivi commencé en septembre : moyennes sur quatre mois, et le texte le dit (AUDIT-FIN-19)', () => {
    const data = base({
      accounts: [
        acc({ id: 'la', interestRate: 0, totalAmount: 2400, ownedAmount: 2400, movements: moves2025.slice(8) }),
      ],
    });
    const y = buildYearInReview(data, 2025, NOW);
    const full = computeYearReview(base(), 2025, NOW);
    expect(y.review.monthly.map(m => m.month)).toEqual([8, 9, 10, 11]);
    // 600 € par mois : le même taux que quelqu'un qui verse 600 € toute l'année.
    expect(y.review.savingsRate).toBeCloseTo((full.savingsRate! / total2025) * 7200, 6);
    expect(y.headline.text).toBe("Versements moins retraits sur vos comptes d'épargne, depuis septembre.");
    expect(plain(y.pages.find(p => p.id === 'rate')!.text)).toMatch(
      /% de votre paie a rejoint votre épargne depuis septembre, début de votre suivi \(rapporté/,
    );
    const early = buildYearInReview({ ...data }, 2025, new Date(2025, 10, 20));
    expect(early.headline.text).toBe(
      "Versements moins retraits sur vos comptes d'épargne depuis septembre. L'année n'est pas finie.",
    );
  });

  it('série et record : les mêmes que la carte « Bons mois » de l’Accueil (AUDIT-BUG-08)', () => {
    // 600 € chaque mois depuis juin 2023 : trente et un bons mois fin 2025.
    const long = Array.from({ length: 31 }, (_, i) =>
      mv(`${2023 + Math.floor((i + 5) / 12)}-${String(((i + 5) % 12) + 1).padStart(2, '0')}-10`, 600),
    );
    const accounts = [acc({ id: 'la', totalAmount: 18600, ownedAmount: 18600, movements: long })];
    const card = computeGoodMonths({ accounts, today: '2025-12-20', paydayDay: 27 });
    expect(card).toMatchObject({ streak: 31, bestStreak: 31 });
    expect(card.months).toHaveLength(12);
    const page = buildYearInReview(base({ accounts }), 2025, new Date(2025, 11, 20)).pages.find(
      p => p.id === 'good-months',
    )!;
    expect(page.text).toContain('Plus belle série : 31 bons mois');
  });

  it("rattache les mois d'épargne à l'année par leur clé : la paie du 27 décembre compte en janvier suivant", () => {
    // Versements le 28 (lendemain de la paie) : celui du 28 décembre 2025 est l'épargne de janvier 2026.
    const moves = Array.from({ length: 12 }, (_, m) => mv(`2025-${String(m + 1).padStart(2, '0')}-28`, 600));
    const data = base({
      accounts: [acc({ id: 'la', name: 'Livret A', totalAmount: 15000, ownedAmount: 15000, movements: moves })],
    });
    const y2025 = buildYearInReview(data, 2025, new Date(2026, 1, 10));
    // Janvier 2025 (paie du 27 décembre 2024) : avant le suivi ; février à décembre : 11 × 600 €.
    expect(y2025.review.saved).toBe(6600);
    expect(plain(y2025.pages.find(p => p.id === 'good-months')?.value)).toBe('11 sur 11');
    const y2026 = buildYearInReview(data, 2026, new Date(2026, 1, 10));
    expect(y2026.review.saved).toBe(600);
    expect(y2026.review.monthly[0]).toEqual({ month: 0, saved: 600 });
    expect(plain(y2026.pages.find(p => p.id === 'good-months')?.value)).toBe('1 sur 1');
  });

  it("pas de mot pour l'année suivante quand elle est déjà passée", () => {
    const r = buildYearInReview(base(), 2025, new Date(2027, 5, 1));
    expect(r.pages.some(p => p.id === 'next-year')).toBe(false);
  });
});

describe('yearsWithData / defaultReviewYear', () => {
  const current = (movements: AccountMovement[]) =>
    acc({ id: 'cc', name: 'Compte courant', type: AccountType.COMPTE_COURANT, movements });
  it('laisse de côté une année sans épargne, même avec des mouvements sur le compte courant', () => {
    const d = base();
    d.accounts.push(current([mv('2022-05-10', 40), mv('2023-05-10', 40)]));
    expect(yearsWithData(d, NOW)).toEqual([2026, 2025]);
    expect(buildYearInReview(d, 2023, NOW).empty).toBe(true);
  });
  it("garde une année qui n'a que le versement de la paie du 27 décembre d'avant", () => {
    const d = base();
    const pay: NonNullable<GlobalAppData['pays']>[number] = {
      id: 'p1',
      receivedOn: '2022-12-27',
      amount: 1500,
      savingsMonth: '2023-01',
      lines: [],
      done: {},
    };
    d.pays = [pay];
    d.accounts[0]?.movements.push({ ...mv('2022-12-27', 300), payId: 'p1' });
    d.accounts.push(current([mv('2023-05-10', 40)]));
    expect(yearsWithData(d, NOW)).toEqual([2026, 2025, 2023, 2022]);
    expect(buildYearInReview(d, 2023, NOW).empty).toBe(false);
  });
  it("garde une année qui n'a qu'un relevé, ou que la restitution aux parents", () => {
    const d = base({ history: [{ date: '2023-06-30', totalAmount: 10, ownedAmount: 10 }] });
    d.accounts.push(current([mv('2022-05-10', 40)]));
    d.parentalRestitution = {
      done: { date: '2022-07-01', accounts: [{ accountId: 'la', amount: 50 }] },
    } as unknown as GlobalAppData['parentalRestitution'];
    expect(yearsWithData(d, NOW)).toEqual([2026, 2025, 2023, 2022]);
  });
  it("liste les années racontables, la plus récente d'abord", () => {
    expect(yearsWithData(base(), NOW)).toEqual([2026, 2025]);
  });
  it("propose l'année écoulée jusqu'en mars", () => {
    expect(defaultReviewYear([2026, 2025], NOW)).toBe(2025);
    expect(defaultReviewYear([2026, 2025], new Date(2026, 9, 7))).toBe(2026);
  });
});
