// Solde à une date passée : une seule règle, et la même réponse sur tous les écrans (AUDIT-FIN-23).
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { AccountType, type AccountMovement, type GlobalAppData, type SavingsAccount } from '../../types';
import { computeYearReview } from '../agenda';
import { curveMarks } from '../curveStory';
import { formatISODay } from '../dates';
import { deltaOverDays } from '../homeSeries';
import { savingsBefore, savingsOn } from '../homeAlerts';
import { buildStackedSeries } from '../homeChart';
import { sumEuros } from '../money';
import { closingBalance, yearArchiveCsv } from '../yearClosing';
import { buildYearInReview } from '../yearReview';
import { balanceAt, currentBalance, ownedGrowthPct, ownedTotalAt } from './balanceAt';

const mv = (id: string, date: string, amount: number, over: Partial<AccountMovement> = {}): AccountMovement => ({
  id,
  date,
  amount,
  type: 'IN',
  label: 'Versement',
  ...over,
});
const start = (date: string, amount: number, over: Partial<AccountMovement> = {}) =>
  mv(`i-${date}-${over.kind ?? ''}`, date, amount, { label: 'Solde initial', tag: 'initial', ...over });
const acc = (over: Partial<SavingsAccount>): SavingsAccount => {
  const a = {
    id: 'a',
    name: 'LDDS',
    type: AccountType.LDDS,
    institution: 'B',
    ownedAmount: 0,
    parentalCapital: 0,
    movements: [],
    ...over,
  };
  return { ...a, totalAmount: sumEuros([a.ownedAmount, a.parentalCapital]) };
};
const data = (accounts: SavingsAccount[], over: Partial<GlobalAppData> = {}): GlobalAppData => ({
  accounts,
  expenses: [],
  history: [],
  config: { grossAnnual: 0, leisureBudget: 0, projectSavings: 0, taxRateManual: 0, extraMonthlyIncome: 0 },
  ...over,
});
const at = (a: SavingsAccount, days: string[]) => days.map(d => balanceAt(a, d));
const archived = (accounts: SavingsAccount[], year: number) => {
  const { rows } = yearArchiveCsv({ accounts }, year);
  const head = rows.findIndex(r => r[0] === 'Compte');
  return rows.slice(head + 1).map(r => ({
    name: r[0],
    owned: Number(String(r[3]).replace(',', '.')),
    note: rows[head].includes('Remarque') ? r[r.length - 1] : '',
  }));
};

describe('mouvement plus ancien que le « Solde initial »', () => {
  // Compte ajouté le 10 janvier 2027, puis un mouvement daté de décembre : il existait déjà.
  const before = (m: AccountMovement, over: Partial<SavingsAccount> = {}) =>
    acc({
      ownedAmount: sumEuros([5000, m.type === 'IN' ? m.amount : -m.amount]),
      movements: [start('2027-01-10', 5000), m],
      ...over,
    });
  const NOW = new Date(2027, 0, 20, 12);

  it('retrait du 28 décembre : 4 700 € au 31 décembre partout, jamais −300 €', () => {
    const a = before(mv('r', '2026-12-28', 300, { type: 'OUT', label: 'Retrait' }));
    expect(at(a, ['2026-12-27', '2026-12-28', '2026-12-31', '2027-01-20'])).toEqual([0, 4700, 4700, 4700]);
    expect([computeYearReview(data([a]), 2026, NOW).netEnd, computeYearReview(data([a]), 2027, NOW).netStart]).toEqual([
      4700, 4700,
    ]);
    expect(archived([a], 2026)[0].owned).toBe(4700);
    expect(closingBalance(a, 2026, NOW).atYearEnd).toBe(4700);
  });

  it('intérêts du 31 décembre : la courbe ne part pas de 75 €', () => {
    const a = before(mv('n', '2026-12-31', 75, { label: 'Intérêts 2026', tag: 'interest', kind: 'adjustment' }));
    expect(at(a, ['2026-12-30', '2026-12-31', '2027-01-09'])).toEqual([0, 5075, 5075]);
    expect(
      buildStackedSeries([a], { start: '2026-12-30', end: '2027-01-10' }, { thin: false })
        .filter(p => p.date >= '2026-12-31')
        .every(p => p.total === 5075),
    ).toBe(true);
  });

  it('la part des parents suit la même règle', () => {
    const a = acc({
      ownedAmount: 5100,
      parentalCapital: 2000,
      movements: [
        start('2027-01-10', 5000),
        start('2027-01-10', 2000, { kind: 'parental' }),
        mv('v', '2026-12-20', 100),
      ],
    });
    expect([
      balanceAt(a, '2026-12-31'),
      balanceAt(a, '2026-12-31', 'parental'),
      balanceAt(a, '2026-12-19', 'parental'),
    ]).toEqual([5100, 2000, 0]);
  });
});

describe('balanceAt', () => {
  const old = acc({
    openingDate: '2015-03-01',
    ownedAmount: 5200,
    movements: [start('2027-01-10', 5000), mv('v', '2027-01-20', 200)],
  });

  it('solde de départ : là depuis l’ouverture du compte, pas depuis le jour de la saisie', () => {
    expect(at(old, ['2015-02-28', '2015-03-01', '2026-12-31', '2027-01-19', '2027-01-20'])).toEqual([
      0, 5000, 5000, 5000, 5200,
    ]);
  });

  it('ouverture inconnue ou illisible : depuis le jour de la saisie ; ouverture plus récente : depuis elle', () => {
    for (const openingDate of [undefined, 'mars 2015', '2015-02-30'])
      expect(at({ ...old, openingDate }, ['2026-12-31', '2027-01-09', '2027-01-10'])).toEqual([0, 0, 5000]);
    expect(at({ ...old, openingDate: '2027-01-05' }, ['2026-12-31', '2027-01-05'])).toEqual([0, 5000]);
  });

  it('livret ouvert à la naissance, avant l’an 2000 : la date est bien lue', () => {
    expect(at({ ...old, openingDate: '1998-05-04' }, ['1998-05-03', '1998-05-04', '2026-12-31'])).toEqual([
      0, 5000, 5000,
    ]);
  });

  it('trois parts, et l’argent gardé qui change de propriétaire sans quitter la banque', () => {
    const shared = acc({
      openingDate: '2015-03-01',
      ownedAmount: 3000,
      parentalCapital: 2000,
      movements: [start('2027-01-10', 3000), start('2027-01-10', 2000, { kind: 'parental' })],
    });
    expect([
      balanceAt(shared, '2026-12-31'),
      balanceAt(shared, '2026-12-31', 'parental'),
      balanceAt(shared, '2026-12-31', 'total'),
    ]).toEqual([3000, 2000, 5000]);
    const kept = acc({
      ownedAmount: 1500,
      movements: [
        mv('k1', '2027-01-15', 500, { type: 'OUT', kind: 'parental', tag: 'kept' }),
        mv('k2', '2027-01-15', 500, { kind: 'adjustment', tag: 'kept' }),
      ],
    });
    const parts = (d: string) => [balanceAt(kept, d), balanceAt(kept, d, 'parental'), balanceAt(kept, d, 'total')];
    expect([parts('2026-12-31'), parts('2027-01-15')]).toEqual([
      [1000, 500, 1500],
      [1500, 0, 1500],
    ]);
  });

  it('compte sans mouvement : 0 € avant son ouverture ; un solde négatif est rendu tel quel ; au centime', () => {
    const bare = acc({ ownedAmount: 10000, openingDate: '2027-01-02' });
    expect(at(bare, ['2026-12-31', '2027-01-02'])).toEqual([0, 10000]);
    expect(balanceAt(acc({ ownedAmount: 100, movements: [mv('v', '2027-01-05', 300)] }), '2026-12-31')).toBe(-200);
    expect(balanceAt(acc({ ownedAmount: 0.3, movements: [mv('v', '2027-01-05', 0.1)] }), '2026-12-31')).toBe(0.2);
  });

  it('solde du jour : une ouverture notée dans le futur par erreur ne fait pas disparaître l’argent', () => {
    const typo = acc({ ownedAmount: 1000, openingDate: '2072-01-02', movements: [mv('v', '2027-02-01', 50)] });
    expect(currentBalance(typo, '2027-01-10')).toBe(950);
    expect(savingsOn([typo], '2027-01-10')).toBe(950);
  });
});

describe('compte ajouté à Pécule en janvier', () => {
  const livret = acc({
    id: 'la',
    name: 'Livret A',
    type: AccountType.LIVRET_A,
    openingDate: '2020-01-01',
    ownedAmount: 5000,
    movements: [start('2026-02-01', 5000)],
  });
  const av = (openingDate?: string) =>
    acc({
      id: 'av',
      name: 'AV',
      type: AccountType.ASSURANCE_VIE,
      openingDate,
      ownedAmount: 12000,
      movements: [start('2027-01-08', 12000)],
    });
  // 10 € versés en janvier : sans rien d'épargné, « Votre année » n'a rien à raconter.
  const paid = (a: SavingsAccount): SavingsAccount =>
    acc({ ...a, ownedAmount: a.ownedAmount + 10, movements: [...a.movements, mv('p', '2027-01-12', 10)] });
  const page = (a: SavingsAccount[], id: string) =>
    buildYearInReview(data(a), 2027, JAN)
      .pages.find(p => p.id === id)
      ?.text.replace(/\s/g, ' ');
  const JAN = new Date(2027, 0, 20, 12);

  it('« Votre année » et l’archive disent la même chose', () => {
    expect(computeYearReview(data([livret, av()]), 2026, JAN).netEnd).toBe(5000);
    expect(archived([livret, av()], 2026)).toEqual([
      { name: 'Livret A', owned: 5000, note: '' },
      { name: 'AV', owned: 0, note: 'suivi depuis le 8 janvier 2027' },
    ]);
    expect(computeYearReview(data([livret, av('2019-05-02')]), 2026, JAN).netEnd).toBe(17000);
    expect(archived([livret, av('2019-05-02')], 2026)[1]).toEqual({
      name: 'AV',
      owned: 12000,
      note: 'ajouté à Pécule le 8 janvier 2027',
    });
  });

  it('« Votre année 2027 » : ce compte n’est ni une hausse, ni un jalon', () => {
    const review = computeYearReview(data([livret, av()]), 2027, JAN);
    expect(review).toMatchObject({ netStart: 5000, netEnd: 17000, addedInYear: 12000 });
    expect(review.unexplainedGap).toBeUndefined();
    expect(page([paid(livret), av()], 'net')).toBe(
      "5 000 € en début d'année, 17 010 € aujourd'hui : +12 010 €. Les comptes ajoutés à Pécule dans l'année en apportent 12 000 €.",
    );
    expect(page([paid(livret), av()], 'milestones')).toBeUndefined();
    // Première année, aucune ouverture connue : jamais « 0 € en début d'année ».
    expect(page([paid(av())], 'net')).toBe(
      "Suivi commencé dans l'année : 12 000 € sur les comptes ajoutés à Pécule, 12 010 € aujourd'hui.",
    );
  });

  it('Accueil et rappel du serveur : aucune hausse non plus', () => {
    const accounts = [livret, av()];
    expect(
      [7, 30].map(days =>
        deltaOverDays(savingsOn(accounts, '2027-01-20'), savingsBefore(accounts, '2027-01-20'), '2027-01-20', days),
      ),
    ).toEqual([0, 0]);
    expect(ownedGrowthPct(accounts, '2026-12-31', '2027-01-31')).toBe(0);
  });

  it('courbe : le solde de départ y est depuis l’ouverture, plus de marche le jour de la saisie', () => {
    const ldds = acc({
      openingDate: '2015-03-01',
      ownedAmount: 5200,
      movements: [start('2027-01-10', 5000), mv('v', '2027-01-20', 200)],
    });
    const points = new Map(
      buildStackedSeries([ldds], { start: '2027-01-01', end: '2027-01-25' }, { thin: false }).map(p => [
        p.date,
        p.total,
      ]),
    );
    expect(['2027-01-09', '2027-01-10', '2027-01-19', '2027-01-20'].map(d => points.get(d))).toEqual([
      5000, 5000, 5000, 5200,
    ]);
  });

  it('repère « livret plein » : seulement si un versement l’a rempli', () => {
    const history = ['2026-11', '2026-12', '2027-01'].map(m => ({ date: `${m}-01`, totalAmount: 1, ownedAmount: 1 }));
    const texts = (a: SavingsAccount) => curveMarks(history, data([a])).map(m => m.month);
    const full = acc({ id: 'la', name: 'Livret A', type: AccountType.LIVRET_A, ownedAmount: 22950 });
    expect(texts({ ...full, movements: [start('2027-01-08', 22950)] })).toEqual([]);
    expect(texts({ ...full, movements: [start('2026-10-01', 20000), mv('v', '2026-12-10', 2950)] })).toEqual([
      '2026-12',
    ]);
  });
});

describe('intérêts de 2026 saisis en janvier, datés du 31 décembre', () => {
  // Le relevé de décembre est figé sans eux : « Votre année 2027 » en partait, et les comptait une seconde fois.
  const livret = (owned: number, interest: number, more: AccountMovement[] = []) =>
    acc({
      id: 'la',
      name: 'Livret A',
      type: AccountType.LIVRET_A,
      openingDate: '2020-01-01',
      ownedAmount: sumEuros([owned, interest]),
      movements: [
        start('2020-01-01', owned),
        mv('int', '2026-12-31', interest, { kind: 'adjustment', tag: 'interest', label: 'Intérêts 2026' }),
        ...more,
      ],
    });
  const history = (owned: number) => [{ date: '2026-12-01', totalAmount: owned, ownedAmount: owned }];
  const JAN = new Date(2027, 0, 20, 12);
  const years = (d: GlobalAppData) => [2026, 2027].map(y => computeYearReview(d, y, JAN));

  it('comptés une seule fois : la fin de 2026 est le départ de 2027', () => {
    const [y26, y27] = years(data([livret(10000, 150)], { history: history(10000) }));
    expect([y26.netEnd, y27.netStart, y27.netEnd, y27.unexplainedGap]).toEqual([10150, 10150, 10150, undefined]);
    // Solde relu le 5 janvier, puis repris par la clôture : pareil.
    const reread = [
      mv('l', '2027-01-05', 150, { kind: 'adjustment', tag: 'reading', label: 'Actualisation (+)' }),
      mv('r', '2027-01-05', 150, {
        type: 'OUT',
        kind: 'adjustment',
        tag: 'reread',
        rereadOf: ['l'],
        label: 'Actualisation (-)',
      }),
    ];
    const [b26, b27] = years(data([livret(10000, 150, reread)], { history: history(10000) }));
    expect([b26.netEnd, b27.netStart, b27.netEnd, b27.unexplainedGap]).toEqual([10150, 10150, 10150, undefined]);
  });

  it('jalon « 10 000 € » : franchi en 2026, pas une seconde fois en 2027', () => {
    const d = data([{ ...livret(9900, 148.5), interestRate: 1.5 }], { history: history(9900) });
    const has = (y: number) => !!buildYearInReview(d, y, JAN).facts?.milestones?.includes('savings-10000');
    expect([has(2026), has(2027)]).toEqual([true, false]);
  });

  it('écart : 150 € notés le 31 même et 120 € saisis en janvier ne sont pas un écart ; 300 € inexpliqués, si', () => {
    const both = livret(10000, 150, [mv('i2', '2026-12-31', 120, { kind: 'adjustment', tag: 'interest' })]);
    expect(computeYearReview(data([both], { history: history(10150) }), 2027, JAN).unexplainedGap).toBeUndefined();
    const real = livret(10300, 150);
    expect(computeYearReview(data([real], { history: history(10000) }), 2027, JAN).unexplainedGap).toBe(300);
  });

  it('intérêts, cours et compte ajouté dans l’année : tout est expliqué (AUDIT-FIN-25)', () => {
    const la = acc({
      id: 'la',
      openingDate: '2020-01-01',
      ownedAmount: 11590,
      movements: [
        start('2020-01-01', 10000),
        mv('v', '2026-04-02', 1200),
        mv('i', '2026-12-31', 390, { kind: 'adjustment', tag: 'interest' }),
      ],
    });
    const pea = acc({
      id: 'pea',
      type: AccountType.PEA,
      openingDate: '2020-01-01',
      ownedAmount: 5800,
      movements: [start('2020-01-01', 5000), mv('c', '2026-09-01', 800, { kind: 'valuation' })],
    });
    const added = acc({
      id: 'n',
      ownedAmount: 2000,
      openingDate: '2018-01-01',
      movements: [start('2026-03-10', 2000)],
    });
    const r = computeYearReview(
      data([la, pea, added], { history: [{ date: '2025-12-01', totalAmount: 15000, ownedAmount: 15000 }] }),
      2026,
      JAN,
    );
    expect(r.unexplainedGap).toBeUndefined();
    // Ouvert avant l'année : son argent était déjà là, il est dans le départ.
    expect(r).toMatchObject({ netStart: 17000, netEnd: 19390, addedInYear: 0 });
  });
});

describe('même réponse partout, au hasard', () => {
  const DAYS = [
    '2025-06-15',
    '2025-12-31',
    '2026-01-01',
    '2026-02-28',
    '2026-07-14',
    '2026-12-31',
    '2027-01-08',
    '2027-02-10',
  ];
  const day = fc.constantFrom(...DAYS);
  const cents = fc.integer({ min: 1, max: 2_000_000 }).map(n => n / 100);
  const move = fc.record({
    date: day,
    amount: cents,
    type: fc.constantFrom<'IN' | 'OUT'>('IN', 'OUT'),
    kind: fc.constantFrom(undefined, undefined, 'adjustment' as const, 'valuation' as const, 'parental' as const),
  });
  const account = fc
    .record({
      openingDate: fc.option(fc.constantFrom('1999-04-01', '2015-03-01', ...DAYS), { nil: undefined }),
      initial: fc.option(fc.record({ date: day, own: cents, parental: fc.option(cents, { nil: 0 }) }), {
        nil: undefined,
      }),
      moves: fc.array(move, { maxLength: 5 }),
      untraced: fc.oneof(fc.constant(0), cents),
      kept: fc.option(fc.record({ date: day, amount: cents }), { nil: undefined }),
    })
    .map(({ openingDate, initial, moves, untraced, kept }, i = 0): SavingsAccount => {
      const movements = [
        ...(initial
          ? [
              start(initial.date, initial.own),
              ...(initial.parental ? [start(initial.date, initial.parental, { kind: 'parental' })] : []),
            ]
          : []),
        ...moves.map((m, n) => mv(`m${n}`, m.date, m.amount, { type: m.type, ...(m.kind ? { kind: m.kind } : {}) })),
        ...(kept
          ? [
              mv('k1', kept.date, kept.amount, { type: 'OUT', kind: 'parental', tag: 'kept' }),
              mv('k2', kept.date, kept.amount, { kind: 'adjustment', tag: 'kept' }),
            ]
          : []),
      ];
      const total = (parental: boolean) =>
        movements.filter(m => (m.kind === 'parental') === parental).map(m => (m.type === 'IN' ? m.amount : -m.amount));
      return acc({
        id: `a${i}`,
        openingDate,
        movements,
        ownedAmount: sumEuros([untraced, ...total(false)]),
        parentalCapital: sumEuros(total(true)),
      });
    });
  const list = fc
    .array(account, { minLength: 1, maxLength: 3 })
    .map(as => as.map((a, i) => ({ ...a, id: `a${i}`, name: `Compte ${i}` })));

  /** Oracle indépendant : additionne en AVANT, en centimes. */
  const forward = (a: SavingsAccount, iso: string, own: boolean): number => {
    const mine = a.movements.filter(m => (m.kind !== 'parental') === own);
    const cts = (m: AccountMovement) => Math.round(m.amount * 100) * (m.type === 'IN' ? 1 : -1);
    if (a.openingDate && a.openingDate > iso && !a.movements.some(m => m.date <= iso)) return 0;
    const before = Math.round((own ? a.ownedAmount : a.parentalCapital) * 100) - mine.reduce((s, m) => s + cts(m), 0);
    return (
      (before +
        mine
          .filter(
            m =>
              (m.tag === 'initial' ? [a.openingDate || m.date, ...a.movements.map(x => x.date)].sort()[0] : m.date) <=
              iso,
          )
          .reduce((s, m) => s + cts(m), 0)) /
      100
    );
  };

  it.each([1, 2, 3, 4, 5])(
    '10 000 tirages, part %i sur 5 : bilan, archive, clôture, courbe, serveur et addition à la main, au centime',
    () => {
      const NOW = new Date(2027, 2, 1, 12);
      const range = { start: '2025-06-01', end: '2027-02-20' };
      fc.assert(
        fc.property(list, accounts => {
          const [y25, y26, y27] = [2025, 2026, 2027].map(y => computeYearReview(data(accounts), y, NOW));
          const oracle = (iso: string) => sumEuros(accounts.map(a => forward(a, iso, true)));
          expect([y25.netEnd, y26.netStart, y26.netEnd, y27.netStart]).toEqual([
            oracle('2025-12-31'),
            oracle('2025-12-31'),
            oracle('2026-12-31'),
            oracle('2026-12-31'),
          ]);
          expect(ownedTotalAt(accounts, '2026-07-14')).toBe(oracle('2026-07-14'));
          expect(sumEuros(archived(accounts, 2026).map(r => r.owned))).toBe(oracle('2026-12-31'));
          for (const a of accounts) {
            const parental = Math.max(0, forward(a, '2026-12-31', false));
            expect(closingBalance(a, 2026, NOW).atYearEnd).toBe(sumEuros([forward(a, '2026-12-31', true), parental]));
          }
          expect(y26.unexplainedGap).toBeUndefined();
        }),
        { numRuns: 2_000 },
      );
      fc.assert(
        fc.property(list, accounts => {
          const points = buildStackedSeries(accounts, range, { thin: false });
          for (const p of points.filter(
            x => DAYS.includes(x.date) || x.date === '2025-12-30' || x.date === range.end,
          )) {
            expect([p.date, p.total]).toEqual([p.date, sumEuros(accounts.map(a => forward(a, p.date, true)))]);
          }
          expect(formatISODay(NOW) > range.end).toBe(true);
        }),
        { numRuns: 60 },
      );
    },
  );
});
