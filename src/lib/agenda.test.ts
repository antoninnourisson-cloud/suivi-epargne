import { describe, it, expect } from 'vitest';
import { buildAgenda, computeYearReview } from './agenda';
import { AccountMovement, AccountType, GlobalAppData, SavingsAccount } from '../types';
import { calendarDates } from './calendarLinks';
import { migrate } from './schema';
import { DEFAULT_FISCAL_CONFIG } from '../constants';

const acc = (over: Partial<SavingsAccount>): SavingsAccount => ({
  id: 'x',
  name: 'x',
  type: AccountType.LIVRET_A,
  institution: 'B',
  totalAmount: 1000,
  ownedAmount: 1000,
  parentalCapital: 0,
  movements: [],
  ...over,
});
const base = (over: Partial<GlobalAppData> = {}): GlobalAppData => ({
  accounts: [],
  expenses: [],
  history: [],
  config: { grossAnnual: 0, leisureBudget: 0, projectSavings: 0, taxRateManual: 0, extraMonthlyIncome: 0 },
  ...over,
});
const NOW = new Date(2026, 9, 1, 9); // 1er octobre 2026

describe('buildAgenda', () => {
  it('la révision des taux ne concerne que les livrets réglementés', () => {
    const rates = (type: AccountType) =>
      buildAgenda(base({ accounts: [acc({ id: 'c', type })] }), NOW)
        .events.filter(e => e.kind === 'rates')
        .map(e => e.date);
    expect(rates(AccountType.LDDS)).toEqual(['2027-02-01', '2027-08-01']);
    expect(rates(AccountType.PEA)).toEqual([]);
    expect(buildAgenda(base(), NOW).events.some(e => e.kind === 'rates')).toBe(false);
  });

  it('rassemble paies, prélèvements, révisions de taux, restitution et rendez-vous annuels', () => {
    const data = base({
      accounts: [
        acc({
          id: 'lep',
          name: 'LEP',
          type: AccountType.LEP,
          totalAmount: 10000,
          ownedAmount: 1754,
          parentalCapital: 8246,
        }),
      ],
      config: { ...base().config, paydayDay: 27, paydayAmount: 1000 },
      subscriptions: [
        {
          id: 'n',
          name: 'Navigo',
          amount: 90.8,
          debitAccount: 'Revolut',
          frequency: 'monthly',
          anchorDate: '2026-01-01',
          active: true,
        },
        {
          id: 's',
          name: 'Strava',
          amount: 139.99,
          debitAccount: 'Revolut',
          frequency: 'yearly',
          anchorDate: '2026-08-06',
          active: true,
        },
      ],
      parentalRestitution: { plannedDate: '2027-01-01' },
    });
    const { events } = buildAgenda(data, NOW);
    const has = (kind: string, date: string) => events.some(e => e.kind === kind && e.date === date);
    expect(has('payday', '2026-10-27')).toBe(true);
    // Le montant de la ligne de paie est ce qu'il faut placer, et la ligne le dit.
    // Nommée par le mois d'épargne qu'elle ouvre (paie du 27 octobre → épargne de novembre).
    expect(events.find(e => e.kind === 'payday')).toMatchObject({
      title: 'Paie attendue · épargne de novembre',
      detail: expect.stringMatching(/^à répartir avec « J'ai reçu ma paie »/),
    });
    expect(has('subscription', '2026-10-01')).toBe(true);
    expect(events.filter(e => e.title === 'Navigo').length).toBe(3); // 1er oct, nov, déc : deux mois seulement
    expect(has('subscription', '2027-08-06')).toBe(true); // annuel : tout l'horizon
    expect(has('restitution', '2027-01-01')).toBe(true);
    expect(has('rates', '2027-02-01')).toBe(true);
    expect(has('review', '2027-01-01')).toBe(true);
    // Paramètres fiscaux : une étape de la clôture de janvier, pas un rendez-vous à part.
    expect(has('fiscal', '2027-01-20')).toBe(false);
    expect(events.map(e => e.date)).toEqual([...events.map(e => e.date)].sort());
  });

  it("un seul rendez-vous de clôture en janvier (plus de relevés à part), absent une fois l'année clôturée", () => {
    const av = acc({ id: 'av', name: 'AV', type: AccountType.ASSURANCE_VIE, totalAmount: 5000, ownedAmount: 5000 });
    const { events } = buildAgenda(base({ accounts: [av] }), NOW);
    const january = events.filter(e => e.date.startsWith('2027-01'));
    expect(january.find(e => e.kind === 'review')).toMatchObject({
      date: '2027-01-01',
      title: "Clôture de l'année 2026",
      view: 'history',
      detail:
        'Soldes au 31 décembre, intérêts, relevés des placements et taux servi, paramètres fiscaux, bilan et archive, dans Analyses › Évolution',
    });
    expect(buildAgenda(base({ accounts: [acc({})] }), NOW).events.find(e => e.kind === 'review')?.detail).toBe(
      'Soldes au 31 décembre, intérêts, paramètres fiscaux, bilan et archive, dans Analyses › Évolution',
    );
    const fiscalOn20 = (d: GlobalAppData) =>
      buildAgenda(d, NOW).events.some(e => e.kind === 'fiscal' && e.date === '2027-01-20');
    // Rien à clôturer (aucun compte) : pas de clôture, les paramètres fiscaux restent à part.
    expect(buildAgenda(base(), NOW).events.some(e => e.kind === 'review')).toBe(false);
    expect(fiscalOn20(base())).toBe(true);
    // Année clôturée : plus de clôture ; les paramètres fiscaux reviennent le 20 janvier s'ils restent à vérifier.
    const closed = base({
      accounts: [av],
      config: { ...base().config, yearClosings: { 2026: { closedOn: '2026-12-31' } } },
    });
    expect(buildAgenda(closed, NOW).events.some(e => e.kind === 'review')).toBe(false);
    expect(fiscalOn20(closed)).toBe(true);
    expect(fiscalOn20({ ...closed, fiscalConfig: { ...DEFAULT_FISCAL_CONFIG, paramsReviewedYear: 2027 } })).toBe(false);
  });

  it("paie du jour pas encore déclarée : la ligne reprend l'objectif du mois (versement en plus compris), pas les suivantes", () => {
    const payDay = new Date(2026, 9, 27, 9); // 27 octobre 2026, jour de paie
    // Prime versée à part le 20 octobre, rangée dans l'épargne de novembre : elle s'ajoute.
    const extra = {
      id: 'pay-2026-11',
      receivedOn: '2026-10-20',
      savingsMonth: '2026-11',
      amount: 300,
      kind: 'extra' as const,
      lines: [],
      done: {},
    };
    // Paie habituelle de 1 000 € (fiche de référence) : de quoi placer les 1 000 € fixés.
    const salary = {
      payslips: [
        {
          id: 'ref',
          fileId: 'f',
          fileName: 'fiche.pdf',
          addedAt: '2026-01-01',
          reviewed: true,
          extracted: { netPaid: 1000 },
        },
      ],
      activePayslipId: 'ref',
    } as Partial<GlobalAppData>;
    const data = base({ ...salary, config: { ...base().config, paydayDay: 27, paydayAmount: 1000 }, pays: [extra] });
    const paydays = buildAgenda(data, payDay).events.filter(e => e.kind === 'payday');
    expect(paydays.map(e => [e.date, e.title, e.amount])).toEqual([
      ['2026-10-27', 'Paie attendue · épargne de novembre', 1300],
      ['2026-11-27', 'Paie attendue · épargne de décembre', 1000],
      ['2026-12-24', 'Paie attendue · épargne de janvier', 1000],
    ]);
    // Avant la paie, le versement en plus du mois d'épargne suivant ne s'applique pas encore.
    expect(
      buildAgenda(
        base({
          ...salary,
          config: data.config,
          pays: [{ ...extra, receivedOn: '2026-10-28', savingsMonth: '2026-12' }],
        }),
        NOW,
      ).events.find(e => e.kind === 'payday'),
    ).toMatchObject({ date: '2026-10-27', amount: 1000 });
  });

  it("une paie déjà déclarée n'est plus attendue (même reçue en avance)", () => {
    const declared = {
      id: 'pay-2026-11',
      receivedOn: '2026-10-24',
      savingsMonth: '2026-11',
      amount: 2400,
      lines: [],
      done: {},
    };
    const data = base({ config: { ...base().config, paydayDay: 27, paydayAmount: 1000 }, pays: [declared] });
    const paydays = buildAgenda(data, new Date(2026, 9, 25, 9)).events.filter(e => e.kind === 'payday');
    expect(paydays.map(e => e.date)).toEqual(['2026-11-27', '2026-12-24', '2027-01-27']);
    // Un ancien réglage de la paie en cours (schéma v2) devient une paie de ce mois (lib/schema) :
    // elle compte comme déclarée.
    const migrated = migrate(
      base({
        config: {
          ...base().config,
          paydayDay: 27,
          paydayAmount: 1000,
          payAdjustment: { period: '2026-10', extra: 300 },
        },
      }),
    );
    expect(buildAgenda(migrated, new Date(2026, 9, 27, 9)).events.find(e => e.kind === 'payday')?.date).toBe(
      '2026-11-27',
    );
  });

  it('renvoie à part les maturités fiscales lointaines', () => {
    const data = base({
      accounts: [acc({ id: 'av', name: 'AV', type: AccountType.ASSURANCE_VIE, openingDate: '2025-11-28' })],
    });
    const { events, later } = buildAgenda(data, NOW);
    expect(events.some(e => e.kind === 'maturity')).toBe(false);
    expect(later[0]).toMatchObject({ kind: 'maturity', date: '2033-11-28' });
    expect(later[0].detail).toContain('prélèvements sociaux (17,2\u00A0%) toujours dus');
  });

  it('PEE : annonce le déblocage du prochain versement, pas une « maturité fiscale »', () => {
    const pee = acc({
      id: 'pee',
      name: 'PEE',
      type: AccountType.PEE,
      openingDate: '2019-01-01',
      totalAmount: 2000,
      ownedAmount: 2000,
      movements: [
        { id: 'a', date: '2019-01-15', amount: 1000, label: 'Versement', type: 'IN' },
        { id: 'b', date: '2022-03-10', amount: 1000, label: 'Intéressement', type: 'IN' },
      ],
    });
    const { events } = buildAgenda(base({ accounts: [pee] }), NOW);
    const e = events.find(x => x.kind === 'maturity');
    expect(e).toMatchObject({
      date: '2027-03-10',
      title: 'PEE : versements débloqués',
      amount: 1000,
      detail: 'Tout votre plan devient disponible',
    });
  });
});

describe('computeYearReview', () => {
  it("additionne l'épargne de l'année et repère le meilleur et le pire mois", () => {
    const la = acc({
      id: 'la',
      interestRate: 2,
      totalAmount: 1400,
      ownedAmount: 1400,
      movements: [
        { id: '1', date: '2025-06-01', amount: 1000, label: 'x', type: 'IN' },
        { id: '2', date: '2026-02-10', amount: 500, label: 'x', type: 'IN' },
        { id: '3', date: '2026-05-10', amount: 100, label: 'x', type: 'OUT' },
      ],
    });
    const r = computeYearReview(base({ accounts: [la] }), 2026, new Date(2027, 0, 5));
    expect(r.complete).toBe(true);
    expect(r.saved).toBe(400);
    expect(r.best).toEqual({ month: 1, saved: 500 });
    expect(r.netStart).toBe(1000);
    expect(r.netEnd).toBe(1400);
    // Livret A à 2 %, règle des quinzaines : 1 000 € sur les 24 quinzaines (20 €), + 500 € à
    // partir du 16 février sur 21 quinzaines (8,75 €), − 100 € à partir du 1er mai sur 16
    // quinzaines (− 1,3333 €) : 27,4167 €, soit 27,42 € au centime, comme la banque les verse.
    expect(r.interest).toBe(27.42);
  });

  it("compte par mois d'épargne : la paie du 27 décembre ouvre janvier de l'année suivante, les intérêts restent à la date réelle", () => {
    const la = acc({
      id: 'la',
      interestRate: 2,
      totalAmount: 2400,
      ownedAmount: 2400,
      movements: [
        { id: '1', date: '2026-11-28', amount: 600, label: 'x', type: 'IN' },
        { id: '2', date: '2026-12-28', amount: 800, label: 'x', type: 'IN' },
        { id: '3', date: '2027-01-05', amount: 1000, label: 'x', type: 'IN' },
      ],
    });
    const data = base({ accounts: [la], config: { ...base().config, paydayDay: 27 } });
    const y2026 = computeYearReview(data, 2026, new Date(2027, 1, 10));
    // Versement du 28 novembre : épargne de décembre 2026 ; celui du 28 décembre : janvier 2027.
    expect(y2026.saved).toBe(600);
    expect(y2026.best).toEqual({ month: 11, saved: 600 });
    // Suivi commencé en décembre : les onze mois d'avant ne comptent pas comme des mois à 0 €.
    expect(y2026.monthly).toEqual([{ month: 11, saved: 600 }]);
    const y2027 = computeYearReview(data, 2027, new Date(2027, 1, 10));
    expect(y2027.monthly.slice(0, 2)).toEqual([
      { month: 0, saved: 1800 },
      { month: 1, saved: 0 },
    ]);
    // Intérêts : quinzaines sur les dates réelles (le versement du 28 décembre ne rapporte rien en 2026).
    expect(y2026.interest).toBeCloseTo((600 * 0.02 * 2) / 24, 10);
    // Sans jour de paie : mois civils, comme avant.
    expect(computeYearReview(base({ accounts: [la] }), 2026, new Date(2027, 1, 10)).saved).toBe(1400);
  });

  it("reprend la restitution et les intérêts offerts de l'année", () => {
    const data = base({
      // 1 000 € à vous, 8 246 € aux parents jusqu'au 1er janvier : 231,15 € d'intérêts en 2026.
      accounts: [
        acc({
          id: 'lep',
          type: AccountType.LEP,
          interestRate: 2.5,
          openingDate: '2020-01-01',
          totalAmount: 1000,
          ownedAmount: 1000,
          movements: [
            {
              id: 'out',
              date: '2027-01-01',
              amount: 8246,
              label: 'Restitution aux parents',
              type: 'OUT',
              kind: 'parental',
            },
          ],
        }),
      ],
      parentalRestitution: {
        done: {
          date: '2027-01-01',
          accounts: [{ accountId: 'lep', name: 'LEP', amount: 8246 }],
          interestsOffered: [{ year: 2026, amount: 206 }],
        },
      },
    });
    const r = computeYearReview(data, 2026, new Date(2027, 0, 5));
    expect(r.restitution).toEqual({ date: '2027-01-01', amount: 8246 });
    expect(r.parentalInterest).toBe(206);
    expect(r.interest).toBeCloseTo(231.15, 6);
  });
});

describe('bilan : relevés mensuels et écart', () => {
  it("signale l'écart entre un relevé mensuel et les mouvements", () => {
    const la = acc({
      id: 'la',
      totalAmount: 5000,
      ownedAmount: 5000,
      movements: [{ id: '1', date: '2026-03-01', amount: 4000, label: 'x', type: 'IN' }],
    });
    const data = base({ accounts: [la], history: [{ date: '2026-01-28', totalAmount: 3000, ownedAmount: 3000 }] });
    const r = computeYearReview(data, 2026, new Date(2026, 9, 1));
    // Départ : ce que disent les mouvements (5 000 − 4 000), jamais le relevé ; l'écart, lui, est signalé.
    expect(r.netStart).toBe(1000);
    expect(r.unexplainedGap).toBe(-2000); // +2 000 réels contre +4 000 de mouvements
  });
});

describe('relevé de décembre, puis saisies de janvier datées de décembre', () => {
  // Relevé de décembre à 10 000 €. En janvier, une ligne datée de fin décembre : elle est notée, donc expliquée.
  const review = (
    movement: Partial<AccountMovement>,
    owned: number,
    history = [{ date: '2026-12-02', totalAmount: 10000, ownedAmount: 10000 }],
  ) =>
    computeYearReview(
      base({
        accounts: [
          acc({
            id: 'la',
            totalAmount: owned,
            ownedAmount: owned,
            movements: [
              { id: 'v', date: '2026-01-05', amount: 10000, label: 'Virement', type: 'IN' },
              { id: 'j', date: '2026-12-31', amount: 0, label: 'x', type: 'IN', ...movement },
            ],
          }),
        ],
        history,
      }),
      2027,
      new Date(2027, 0, 20),
    ).unexplainedGap;

  it.each([
    ['solde du 31 décembre relu', { amount: 250, label: 'Actualisation' }, 10250],
    ['versement du 30 décembre', { date: '2026-12-30', amount: 300, label: 'Virement' }, 10300],
    ['retrait du 12 décembre', { date: '2026-12-12', amount: 400, type: 'OUT' as const, label: 'Retrait' }, 9600],
    [
      'intérêts datés du 30 décembre',
      {
        date: '2026-12-30',
        amount: 150,
        label: 'Intérêts 2026',
        kind: 'adjustment' as const,
        tag: 'interest' as const,
      },
      10150,
    ],
  ])('%s : pas de fausse note', (_, movement, owned) => {
    expect(review(movement, owned)).toBeUndefined();
  });

  it("un écart plus grand que ces mouvements reste signalé, au plus juste ; un virement interne n'en cache pas", () => {
    expect(
      review({ amount: 300, label: 'Virement' }, 10300, [{ date: '2026-12-02', totalAmount: 9000, ownedAmount: 9000 }]),
    ).toBe(1000);
    expect(
      review({ amount: 5000, label: 'Virement interne', linkId: 'l' }, 10000, [
        { date: '2026-12-02', totalAmount: 9000, ownedAmount: 9000 },
      ]),
    ).toBe(1000);
  });
});

describe('retraits prévus par « J’ai besoin d’argent » (AUDIT-PROD-02)', () => {
  const la = acc({ id: 'la', name: 'Livret A', ownedAmount: 3000 });
  const ldds = acc({ id: 'ld', name: 'LDDS', ownedAmount: 3000 });
  const plan = {
    id: 'p',
    date: '2027-02-12',
    needDate: '2027-02-15',
    lines: [
      { accountId: 'la', amount: 1000 },
      { accountId: 'ld', amount: 500 },
    ],
  };
  const now = new Date(2027, 0, 5);
  const planned = (plannedWithdrawals?: (typeof plan)[], accounts = [la, ldds]) => {
    const data = base({ accounts, config: { ...base().config, plannedWithdrawals } });
    return { data, found: buildAgenda(data, now).events.filter(e => e.kind === 'withdrawal') };
  };

  it('à sa date, avec ses comptes et son montant ; absent une fois enregistré ou supprimé', () => {
    expect(planned([plan]).found).toEqual([
      {
        date: '2027-02-12',
        kind: 'withdrawal',
        title: 'Retrait prévu',
        detail: 'Livret A et LDDS, pour le 15 février',
        amount: 1500,
        view: 'dashboard',
      },
    ]);
    expect(planned().found).toEqual([]);
    // Comptes supprimés depuis : rien à retirer.
    expect(planned([plan], []).found).toEqual([]);
  });

  it('jamais proposé d’office à Google Agenda', () => {
    expect(calendarDates(planned([plan]).data, now).map(d => d.title)).not.toContain('Retrait prévu');
  });
});
