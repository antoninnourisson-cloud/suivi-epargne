import { describe, it, expect } from 'vitest';
import { simulate, mulberry32, pastMonthlySavings, monthIndex, positionInBand, Scenario } from './simulator';
import { buildSoloPlan } from './planning';
import { projectSavings } from './projection';
import { closedPeaText } from './projectionEngine';
import { parseISODate } from './dates';
import { withAssumedRates } from './performance';
import { DEFAULT_FISCAL_CONFIG as CFG } from '../constants';
import { AccountType, AccountMovement, SavingsAccount, type PayRecord } from '../types';
import { savingsByMonth } from './motivation';

const acc = (
  over: Partial<SavingsAccount> & Pick<SavingsAccount, 'id' | 'name' | 'type' | 'ownedAmount'>,
): SavingsAccount => ({
  institution: 'B',
  parentalCapital: 0,
  interestRate: 0,
  movements: [],
  ...over,
  totalAmount: over.totalAmount ?? over.ownedAmount + (over.parentalCapital || 0),
});

const simple = () => [
  acc({ id: 'cc', name: 'Compte courant', type: AccountType.COMPTE_COURANT, ownedAmount: 1000 }),
  acc({ id: 'la', name: 'Livret A', type: AccountType.LIVRET_A, ownedAmount: 5000, interestRate: 1.5 }),
  acc({ id: 'av', name: 'AV', type: AccountType.ASSURANCE_VIE, ownedAmount: 2000, interestRate: 2.5 }),
];
const zeroRates = () => simple().map(a => ({ ...a, interestRate: 0 }));

const run = (scenarios: Scenario[] = [], over: Partial<Parameters<typeof simulate>[0]> = {}) =>
  simulate({
    accounts: zeroRates(),
    fiscal: CFG,
    monthlyPlan: 500,
    horizon: 24,
    today: '2027-01-01',
    scenarios,
    ...over,
  });

describe('achat et PEA de moins de 5 ans', () => {
  // 1 000 € sur un livret, 8 000 € sur un PEA (6 000 € versés), achat de 3 000 € dans 2 mois.
  const buy = (openingDate?: string) =>
    simulate({
      accounts: [
        acc({ id: 'la', name: 'Livret A', type: AccountType.LIVRET_A, ownedAmount: 1000 }),
        acc({ id: 'pea', name: 'PEA', type: AccountType.PEA, ownedAmount: 8000, totalDeposits: 6000, openingDate }),
      ],
      fiscal: CFG,
      monthlyPlan: 0,
      horizon: 12,
      today: '2027-01-01',
      scenarios: [{ kind: 'purchase', id: 'p', amount: 3000, month: 2 }],
    });
  it('un retrait le fermerait : il n’est pas utilisé, il manque 2 000 €, et le résultat le dit', () => {
    for (const [opening, dateMissing] of [
      ['2024-06-01', false],
      [undefined, true],
    ] as const) {
      const [out] = buy(opening).purchases;
      expect(out.takenFrom.map(t => t.accountId)).toEqual(['la']);
      expect(out.shortfall).toBeCloseTo(2000, 6);
      expect(out).toMatchObject({ tax: 0, keptPeas: [{ name: 'PEA', dateMissing }] });
    }
    expect(buy('2024-06-01').points[12].scenario).toBeCloseTo(8000, 6);
  });
  it('mensualité du prêt prise sur la réserve : elle ne se choisit pas, le PEA se ferme et le reste attend sur le compte courant', () => {
    const accounts = [
      acc({
        id: 'pea',
        name: 'PEA',
        type: AccountType.PEA,
        ownedAmount: 3000,
        totalDeposits: 1500,
        openingDate: '2025-06-01',
        interestRate: 0,
      }),
    ];
    const r = simulate({
      accounts,
      fiscal: CFG,
      monthlyPlan: 0,
      horizon: 12,
      today: '2027-01-01',
      loanOut: { pay: [], reserve: [0, 0, 310, 310], until: '2027-03-05' },
    });
    // 3 000 − 471 € d'impôt (1 500 × 31,4 %) − 310 € ; le mois suivant, le compte courant paie sans impôt.
    expect([1, 2, 3, 12].map(m => Math.round(r.points[m].scenario * 100) / 100)).toEqual([3000, 2219, 1909, 1909]);
  });
  it('la fermeture est dite, avec son mois et son impôt ; ses intérêts ne deviennent pas négatifs', () => {
    const accounts = [
      acc({
        id: 'pea',
        name: 'PEA',
        type: AccountType.PEA,
        ownedAmount: 3000,
        totalDeposits: 1500,
        openingDate: '2025-06-01',
        interestRate: 0,
      }),
    ];
    const loanOut = { pay: [], reserve: [0, 0, 310, 310], until: '2027-03-05' };
    const { closedPeas } = simulate({
      accounts,
      fiscal: CFG,
      monthlyPlan: 0,
      horizon: 12,
      today: '2027-01-01',
      loanOut,
    });
    expect(closedPeas).toEqual([{ name: 'PEA', month: '2027-02', tax: expect.closeTo(471, 6) }]);
    expect(closedPeaText(closedPeas).replace(/\s/g, ' ')).toBe(
      "En février 2027, il ne reste que « PEA » pour payer votre prêt : il se ferme, et 471 € d'impôt sur son gain sont déduits ici.",
    );
    const plan = projectSavings(accounts, CFG, 0, 1, undefined, undefined, new Date(2027, 0, 1), undefined, loanOut);
    expect(plan.total).toBeCloseTo(1909, 6);
    expect([plan.deposited, plan.interest, plan.tax].map(n => Math.round(n * 100) / 100 + 0)).toEqual([-620, 0, 471]);
    expect(plan.closedPeas).toHaveLength(1);
  });
  it('fourchette : un ancien mois de retrait ne ferme pas le PEA, avec ou sans prêt', () => {
    const accounts = [
      acc({ id: 'la', name: 'Livret A', type: AccountType.LIVRET_A, ownedAmount: 500 }),
      acc({
        id: 'pea',
        name: 'PEA',
        type: AccountType.PEA,
        ownedAmount: 8000,
        totalDeposits: 4000,
        openingDate: '2025-06-01',
        interestRate: 0,
      }),
    ];
    const last = (list: SavingsAccount[], history: number[], monthlyPlan: number) =>
      simulate({
        accounts: list,
        fiscal: CFG,
        monthlyPlan,
        horizon: 12,
        today: '2027-01-01',
        history,
        seed: 1,
        runs: 300,
      }).points[12];
    // PEA seul, plan à 0 €, des mois passés à −100 € : rien n'est vendu, la fourchette reste sur la courbe.
    expect(last([accounts[1]], [0, 0, 0, -100], 0)).toMatchObject({ scenario: 8000, p10: 8000, p50: 8000, p90: 8000 });
    expect(last(accounts, [100, 100, -600, 100], 100).p10).toBeGreaterThanOrEqual(8000);
  });
  it('après 5 ans, il sert, avec les seuls prélèvements sociaux sur la part de gains', () => {
    const [out] = buy('2020-06-01').purchases;
    expect(out).toMatchObject({ shortfall: 0, keptPeas: [] });
    // 25 % de gains × 18,6 % = 4,65 % du retrait : 2 000 / 0,9535 = 2 097,54 €.
    expect(out.takenFrom[1].amount).toBeCloseTo(2097.54, 2);
    expect(out.tax).toBeCloseTo(97.54, 2);
  });
});

describe('simulateur « Et si… » : courbe de référence', () => {
  it('suit le plan solo (intérêts nets puis versement réparti)', () => {
    const r = simulate({
      accounts: simple(),
      fiscal: CFG,
      monthlyPlan: 500,
      horizon: 12,
      today: '2027-01-01',
      restitution: { done: true },
    });
    const solo = buildSoloPlan(simple(), CFG, 500, '2027-01-01', { years: 1, now: new Date(2027, 0, 1) });
    expect(r.start).toBe(8000);
    // Même règle (Livret A versé au 31 décembre) : même solde, au centime d'arrondi près.
    expect(solo.years[0].total).toBe(Math.round(r.points[12].baseline));
    expect(r.points).toHaveLength(13);
    expect(r.points[0].date).toBe('2027-01-01');
    expect(r.points[12].date).toBe('2028-01-01');
  });

  it("même solde que le plan solo et la projection Rendement en partant en cours d'année", () => {
    // 19 octobre : les intérêts du Livret A acquis de janvier à septembre sont versés au
    // 31 décembre par les trois calculs.
    const today = '2026-10-19';
    const r = simulate({
      accounts: simple(),
      fiscal: CFG,
      monthlyPlan: 500,
      horizon: 15,
      today,
      restitution: { done: true },
    });
    const solo = buildSoloPlan(simple(), CFG, 500, today, { years: 2, now: parseISODate(today) });
    expect(solo.years.map(y => y.year)).toEqual([2026, 2027]);
    expect(r.points[3].date).toBe('2027-01-01');
    expect(solo.years[0].total).toBe(Math.round(r.points[3].baseline));
    expect(r.points[15].date).toBe('2028-01-01');
    expect(solo.years[1].total).toBe(Math.round(r.points[15].baseline));
    const proj = projectSavings(simple(), CFG, 500, 1, undefined, undefined, parseISODate(today));
    expect(proj.total).toBeCloseTo(r.points[12].baseline, 6);
  });

  it('PEA sans taux saisi : même rendement supposé (observé) dans Rendement, « Et si… » et le plan solo', () => {
    // PEA suivi depuis 2023 : 10 000 € devenus 11 500 € (≈ +5 % par an observés, pris pour hypothèse).
    const today = '2026-10-19';
    const accounts = [
      ...simple(),
      acc({
        id: 'pea',
        name: 'PEA',
        type: AccountType.PEA,
        ownedAmount: 11500,
        interestRate: undefined,
        openingDate: '2023-10-01',
        movements: [
          { id: 'i', date: '2023-10-01', amount: 10000, type: 'IN', label: 'Ouverture', tag: 'initial' },
          { id: 'v', date: '2026-10-01', amount: 1500, type: 'IN', label: 'Valorisation', kind: 'valuation' },
        ],
      }),
    ];
    const { rates } = withAssumedRates(accounts, parseISODate(today));
    expect(rates.pea).toBeGreaterThan(4);
    const sim = simulate({
      accounts,
      fiscal: CFG,
      monthlyPlan: 500,
      horizon: 24,
      today,
      restitution: { done: true },
      assumedRates: rates,
    });
    const flat = simulate({ accounts, fiscal: CFG, monthlyPlan: 500, horizon: 24, today, restitution: { done: true } });
    // Le PEA pousse : plus de 400 € d'écart en deux ans avec la courbe à 0 %.
    expect(sim.points[24].baseline - flat.points[24].baseline).toBeGreaterThan(400);
    // Rendement (projectSavings), année par année, sur la même courbe.
    for (const years of [1, 2]) {
      const proj = projectSavings(accounts, CFG, 500, years, undefined, undefined, parseISODate(today), rates);
      expect(proj.total).toBeCloseTo(sim.points[years * 12].baseline, 6);
    }
    // Plan solo : chaque 31 décembre tombe au point du 1er janvier suivant (mois 3, 15).
    const solo = buildSoloPlan(accounts, CFG, 500, today, { years: 2, assumedRates: rates, now: parseISODate(today) });
    expect(solo.years).toHaveLength(2);
    expect(solo.years[0].total).toBe(Math.round(sim.points[3].baseline));
    expect(solo.years[1].total).toBe(Math.round(sim.points[15].baseline));
    // Mois par mois : la projection Rendement à n mois suit aussi le simulateur.
    for (let m = 1; m <= 24; m++) {
      const proj = projectSavings(accounts, CFG, 500, m / 12, undefined, undefined, parseISODate(today), rates);
      expect(proj.total).toBeCloseTo(sim.points[m].baseline, 6);
    }
  });

  it('Livret A seul, 20 000 € à 1,7 % le 19 octobre : 20 340 € au 1er janvier partout', () => {
    const accounts = [
      acc({ id: 'la', name: 'Livret A', type: AccountType.LIVRET_A, ownedAmount: 20000, interestRate: 1.7 }),
    ];
    const r = simulate({
      accounts,
      fiscal: CFG,
      monthlyPlan: 0,
      horizon: 12,
      today: '2026-10-19',
      restitution: { done: true },
    });
    expect(r.points[3].baseline).toBeCloseTo(20340, 9);
    expect(
      buildSoloPlan(accounts, CFG, 0, '2026-10-19', { years: 1, now: parseISODate('2026-10-19') }).years[0].total,
    ).toBe(20340);
    expect(projectSavings(accounts, CFG, 0, 1, undefined, undefined, parseISODate('2026-10-19')).total).toBeCloseTo(
      r.points[12].baseline,
      9,
    );
  });

  it('intérêts de livrets gagnés mais pas encore versés au dernier mois : rendus à part', () => {
    const accounts = [
      acc({ id: 'la', name: 'Livret A', type: AccountType.LIVRET_A, ownedAmount: 10000, interestRate: 1.7 }),
    ];
    const r = simulate({
      accounts,
      fiscal: CFG,
      monthlyPlan: 0,
      horizon: 18,
      today: '2027-01-01',
      restitution: { done: true },
    });
    // Juillet 2028 : 2027 versé, janvier à juin 2028 acquis mais pas comptés dans la courbe.
    expect(r.points[18].baseline).toBeCloseTo(10170, 9);
    expect(r.pendingInterest.baseline).toBeCloseTo((10170 * 0.017 * 6) / 12, 9);
    expect(r.pendingInterest.scenario).toBeCloseTo(r.pendingInterest.baseline, 9);
    // Horizon qui finit un 1er janvier : tout est versé, rien en attente.
    const jan = simulate({
      accounts,
      fiscal: CFG,
      monthlyPlan: 0,
      horizon: 12,
      today: '2027-01-01',
      restitution: { done: true },
    });
    expect(jan.pendingInterest.baseline).toBe(0);
    // Sans livret réglementé : rien en attente.
    expect(run().pendingInterest).toEqual({ baseline: 0, scenario: 0 });
  });

  it('sans scénario, la courbe du scénario est la référence', () => {
    const r = run();
    expect(r.points.every(p => p.scenario === p.baseline)).toBe(true);
    expect(r.gap).toBe(0);
    expect(r.baselineEnd).toBe(8000 + 500 * 24);
  });

  it('Livret A : intérêts ajoutés une fois par an, au 31 décembre (pas chaque mois)', () => {
    const accounts = [
      acc({ id: 'la', name: 'Livret A', type: AccountType.LIVRET_A, ownedAmount: 10000, interestRate: 1.7 }),
    ];
    const r = simulate({
      accounts,
      fiscal: CFG,
      monthlyPlan: 0,
      horizon: 24,
      today: '2027-01-01',
      restitution: { done: true },
    });
    // Pas d'intérêts sur les intérêts en cours d'année : le solde ne bouge qu'au 1er janvier.
    for (let m = 0; m < 12; m++) expect(r.points[m].baseline).toBe(10000);
    expect(r.points[12].baseline).toBeCloseTo(10170, 9);
    // L'année suivante, les intérêts crédités rapportent à leur tour.
    expect(r.points[23].baseline).toBeCloseTo(10170, 9);
    expect(r.points[24].baseline).toBeCloseTo(10170 * 1.017, 9);
  });

  it('Livret A : le crédit du 31 décembre comprend les intérêts déjà acquis depuis janvier', () => {
    const accounts = [
      acc({ id: 'la', name: 'Livret A', type: AccountType.LIVRET_A, ownedAmount: 10000, interestRate: 1.7 }),
    ];
    const r = simulate({
      accounts,
      fiscal: CFG,
      monthlyPlan: 0,
      horizon: 6,
      today: '2027-10-14',
      restitution: { done: true },
    });
    expect(r.points[2].baseline).toBe(10000);
    // 1er janvier 2028 : toute l'année 2027 (janvier à septembre déjà acquis, puis octobre à
    // décembre simulés), soit 10 000 € × 1,7 %.
    expect(r.points[3].baseline).toBeCloseTo(10170, 9);
  });

  it('assurance vie : intérêts toujours ajoutés chaque mois', () => {
    const accounts = [
      acc({ id: 'av', name: 'AV', type: AccountType.ASSURANCE_VIE, ownedAmount: 10000, interestRate: 2 }),
    ];
    const r = simulate({
      accounts,
      fiscal: CFG,
      monthlyPlan: 0,
      horizon: 6,
      today: '2027-01-01',
      restitution: { done: true },
    });
    expect(r.points[1].baseline).toBeGreaterThan(10000);
    expect(r.points[2].baseline).toBeGreaterThan(r.points[1].baseline);
  });

  it("borne l'horizon entre 6 et 60 mois", () => {
    expect(run([], { horizon: 2 }).horizon).toBe(6);
    expect(run([], { horizon: 120 }).horizon).toBe(60);
  });
});

describe('scénarios', () => {
  it('achat : retire X à partir du mois M, compte courant puis livrets', () => {
    const r = run([{ kind: 'purchase', id: 'p', amount: 3000, month: 6 }]);
    for (const p of r.points) expect(p.baseline - p.scenario).toBeCloseTo(p.month >= 6 ? 3000 : 0, 6);
    expect(r.gap).toBeCloseTo(-3000, 6);
    const out = r.purchases[0];
    expect(out.takenFrom.map(t => [t.accountId, Math.round(t.amount)])).toEqual([
      ['cc', 1000],
      ['la', 2000],
    ]);
    expect(out.shortfall).toBe(0);
  });

  it("achat : avec intérêts, l'écart grandit (intérêts perdus)", () => {
    const r = simulate({
      accounts: simple(),
      fiscal: CFG,
      monthlyPlan: 500,
      horizon: 24,
      today: '2027-01-01',
      scenarios: [{ kind: 'purchase', id: 'p', amount: 3000, month: 3 }],
    });
    expect(r.points[3].baseline - r.points[3].scenario).toBeCloseTo(3000, 6);
    expect(-r.gap).toBeGreaterThan(3000);
  });

  it('pause : aucun versement pendant N mois', () => {
    const r = run([{ kind: 'pause', id: 'z', month: 4, months: 3 }]);
    expect(r.points[3].scenario).toBe(r.points[3].baseline);
    expect(r.points[6].baseline - r.points[6].scenario).toBe(1500);
    expect(r.gap).toBe(-1500);
  });

  it('épargne mensuelle : autre montant chaque mois', () => {
    const r = run([{ kind: 'monthly', id: 'm', amount: 700 }]);
    expect(r.monthly).toEqual({ baseline: 500, scenario: 700 });
    expect(r.gap).toBe(200 * 24);
  });

  it('les scénarios se combinent', () => {
    const r = run([
      { kind: 'monthly', id: 'm', amount: 600 },
      { kind: 'pause', id: 'z', month: 1, months: 2 },
      { kind: 'purchase', id: 'p', amount: 1000, month: 10 },
    ]);
    expect(r.scenarioEnd).toBe(8000 + 600 * 22 - 1000);
  });
});

describe('restitution et part des parents', () => {
  const withParents = () => [
    acc({ id: 'cc', name: 'Compte courant', type: AccountType.COMPTE_COURANT, ownedAmount: 500 }),
    acc({
      id: 'lep',
      name: 'LEP',
      type: AccountType.LEP,
      ownedAmount: 7000,
      parentalCapital: 3000,
      interestRate: 2.4,
      ceiling: 10000,
    }),
    acc({ id: 'av', name: 'AV', type: AccountType.ASSURANCE_VIE, ownedAmount: 0, interestRate: 0 }),
  ];
  const base = { accounts: withParents(), fiscal: CFG, monthlyPlan: 300, horizon: 24, today: '2026-10-07' };

  it("la part des parents n'est jamais comptée ni utilisée pour un achat", () => {
    const r = simulate({
      ...base,
      restitution: { plannedDate: '2027-01-01' },
      scenarios: [{ kind: 'purchase', id: 'p', amount: 9000, month: 1 }],
    });
    expect(r.start).toBe(7500);
    const out = r.purchases[0];
    const fromLep = out.takenFrom.find(t => t.accountId === 'lep')!.amount;
    expect(fromLep).toBeLessThanOrEqual(7000 + (7000 * 0.024) / 12 + (3000 * 0.024) / 12 + 1e-6);
    expect(out.shortfall).toBeGreaterThan(1000);
    expect(r.points[1].scenario).toBeGreaterThanOrEqual(-1e-9);
  });

  it('avant la restitution, le LEP est plein ; après, il se remplit et produit moins', () => {
    const r = simulate({ ...base, restitution: { plannedDate: '2027-01-01' } });
    expect(monthIndex('2026-10-07', '2027-01-01')).toBe(3);
    expect(r.restitution.baselineMonth).toBe(3);
    // Mois 1 et 2 : versement sur l'AV (LEP plein) ; les intérêts du LEP attendent le 31/12.
    expect(r.points[1].baseline).toBeCloseTo(7500 + 300, 6);
    expect(r.points[2].baseline).toBeCloseTo(7500 + 600, 6);
    // Mois 3 (1er janvier) : crédit des intérêts de l'année, tous à vous (ceux du capital des
    // parents sont offerts) : janvier à septembre déjà acquis (18 quinzaines sur 10 000 €),
    // puis octobre, novembre et décembre sur 10 000 € : les parents reprennent leur capital
    // le 1er janvier, après le 31 décembre. Le LEP a de nouveau de la place : le versement du
    // mois y va.
    const credited = (10000 * 0.024 * 18) / 24 + (3 * 10000 * 0.024) / 12;
    expect(r.points[3].baseline).toBeCloseTo(7500 + 900 + credited, 6);
    // Janvier : les nouveaux intérêts du LEP attendent le 31 décembre, seul le versement s'ajoute.
    expect(r.points[4].baseline).toBeCloseTo(r.points[3].baseline + 300, 6);
  });

  it('restitution déjà passée mais pas enregistrée : appliquée avant tout intérêt', () => {
    const r = simulate({ ...base, monthlyPlan: 0, restitution: { plannedDate: '2026-09-01' } });
    expect(r.restitution.baselineMonth).toBe(1);
    // Octobre à décembre sur votre part seule (7 000 €) ; janvier à septembre d'après les
    // mouvements enregistrés (la restitution ne l'est pas encore) : 10 000 €.
    const credited = (10000 * 0.024 * 18) / 24 + (3 * 7000 * 0.024) / 12;
    expect(r.points[3].baseline).toBeCloseTo(7500 + credited, 6);
  });

  it('décaler la restitution change la courbe ; sans effet une fois faite', () => {
    const later = simulate({
      ...base,
      restitution: { plannedDate: '2027-01-01' },
      scenarios: [{ kind: 'restitution', id: 'r', date: '2027-07-01' }],
    });
    expect(later.restitution.scenarioMonth).toBe(9);
    // Plus longtemps avec le capital des parents : plus d'intérêts offerts.
    expect(later.gap).toBeGreaterThan(0);
    const done = simulate({
      ...base,
      accounts: withParents().map(a => ({ ...a, parentalCapital: 0, totalAmount: a.ownedAmount })),
      restitution: { plannedDate: '2027-01-01', done: true },
      scenarios: [{ kind: 'restitution', id: 'r', date: '2027-07-01' }],
    });
    expect(done.restitution.scenarioIgnored).toBe(true);
    expect(done.gap).toBe(0);
  });
});

describe('fourchette (bootstrap de vos mois passés)', () => {
  const history = [200, 450, 500, 600, 900, -100, 520];

  it('P10 ≤ P50 ≤ P90 à chaque mois', () => {
    const r = run([], { history, rng: mulberry32(42), runs: 300 });
    expect(r.band).toEqual({ runs: 300, historyMonths: 7 });
    for (const p of r.points) {
      expect(p.p10!).toBeLessThanOrEqual(p.p50! + 1e-9);
      expect(p.p50!).toBeLessThanOrEqual(p.p90! + 1e-9);
    }
    expect(r.points[24].p90! - r.points[24].p10!).toBeGreaterThan(0);
  });

  it('même graine, même résultat', () => {
    const a = run([{ kind: 'purchase', id: 'p', amount: 1000, month: 2 }], { history, rng: mulberry32(7), runs: 200 });
    const b = run([{ kind: 'purchase', id: 'p', amount: 1000, month: 2 }], { history, rng: mulberry32(7), runs: 200 });
    expect(a.points).toEqual(b.points);
  });

  it('`seed` donne la même fourchette que le générateur de même graine (calcul hors écran)', () => {
    const viaSeed = run([], { history, seed: 2026, runs: 100 });
    const viaRng = run([], { history, rng: mulberry32(2026), runs: 100 });
    expect(viaSeed.points).toEqual(viaRng.points);
    expect(run([], { history, runs: 100 }).points).toEqual(run([], { history, seed: 1, runs: 100 }).points);
  });

  it('un historique constant donne une fourchette serrée sur ce montant', () => {
    const r = run([], { history: [500, 500, 500], runs: 50 });
    expect(r.points[24].p10).toBeCloseTo(r.baselineEnd, 6);
    expect(r.points[24].p90).toBeCloseTo(r.baselineEnd, 6);
  });

  it('band: false : courbes seules, mêmes valeurs', () => {
    const full = run([{ kind: 'pause', id: 'z', month: 2, months: 2 }], { history, runs: 20 });
    const lines = run([{ kind: 'pause', id: 'z', month: 2, months: 2 }], { history, band: false });
    expect(lines.band).toBeNull();
    expect(lines.bandUnavailable).toBeUndefined();
    expect(lines.points.map(p => p.scenario)).toEqual(full.points.map(p => p.scenario));
  });

  it('moins de 3 mois passés : pas de fourchette, et on dit pourquoi', () => {
    const r = run([], { history: [400, 500] });
    expect(r.band).toBeNull();
    expect(r.bandUnavailable).toMatch(/2 mois/);
    expect(r.points[0].p10).toBeUndefined();
  });

  it("objectif : mois où chaque courbe l'atteint", () => {
    const r = run([{ kind: 'purchase', id: 'p', amount: 3000, month: 1 }], {
      target: 12000,
      history: [500, 500, 500],
      runs: 20,
    });
    expect(r.goal).toEqual({ target: 12000, baselineMonth: 8, scenarioMonth: 14, p50Month: 14 });
  });
});

describe("rembourser le prêt d'avance ou garder placé", () => {
  // 6 000 € à 1,2 % en 24 fois, 256,14 € assurance comprise ; aujourd'hui, le 1er janvier 2027.
  const loan = { monthly: 256.14, nextOn: '2027-01-05', count: 24, capital: 6000, rate: 1.2 };
  const loanOut = { pay: [0, ...Array.from({ length: 24 }, () => 256.14)], reserve: [], until: '2028-12-05' };
  const prepay = (amount: number, month = 2): Scenario[] => [{ kind: 'prepay', id: 'r', amount, month }];

  it("épargne sans intérêts : l'écart est exactement ce que le prêt ne coûte plus", () => {
    const r = run(prepay(1000), { loan, loanOut });
    expect(r.prepay).toMatchObject({
      repaid: 1000,
      endsOn: '2028-08-05',
      previousEndsOn: '2028-12-05',
      removed: 4,
      endMonth: 24,
      shortfall: 0,
    });
    expect(r.prepay!.gapAtEnd).toBeCloseTo(r.prepay!.costSaved, 6);
    // Horizon de 24 mois : la courbe va jusqu'à la fin du prêt et dit le même écart.
    expect(r.gap).toBeCloseTo(r.prepay!.gapAtEnd, 6);
    expect(r.points[2].scenario - r.points[2].baseline).toBeCloseTo(-1000, 6);
  });

  it("même écart quel que soit l'horizon, même plus court que le mois du remboursement", () => {
    const at = (horizon: number, more: Scenario[] = []) =>
      run([...prepay(1000), ...more], { loan, loanOut, horizon }).prepay!.gapAtEnd;
    expect(at(12)).toBeCloseTo(at(24), 6);
    expect(at(60, [{ kind: 'purchase', id: 'a', amount: 500, month: 3 }])).toBeCloseTo(at(24), 6);
    // Horizon de 12 mois, remboursement dans 18 : le prêt n'est pas fini pour autant.
    expect(run(prepay(1000, 18), { loan, loanOut, horizon: 12 }).prepay).toMatchObject({
      repaid: 1000,
      previousEndsOn: '2028-12-05',
      endMonth: 24,
    });
  });

  it('un achat avant : ce qui est annoncé est ce que la courbe rembourse vraiment', () => {
    const accounts = [acc({ id: 'la', name: 'Livret A', type: AccountType.LIVRET_A, ownedAmount: 5000 })];
    const r = run([{ kind: 'purchase', id: 'a', amount: 5000, month: 1 }, ...prepay(3000)], {
      accounts,
      loan,
      loanOut,
    });
    // 5 000 € + 243,86 € par mois, moins l'achat : 487,72 € dans deux mois.
    expect(r.prepay).toMatchObject({ endsOn: '2028-11-05', endMonth: 24 });
    expect([r.prepay!.repaid, r.prepay!.shortfall].map(v => Math.round(v * 100) / 100)).toEqual([487.72, 2512.28]);
    // Face au même achat sans remboursement, la courbe dit le même écart.
    const without = run([{ kind: 'purchase', id: 'a', amount: 5000, month: 1 }], { accounts, loan, loanOut });
    expect(r.gap - without.gap).toBeCloseTo(r.prepay!.gapAtEnd, 6);
  });

  it('livret mieux rémunéré que le prêt : garder placé rapporte plus ; intérêts pas encore versés compris', () => {
    const accounts = [
      acc({ id: 'la', name: 'Livret A', type: AccountType.LIVRET_A, ownedAmount: 9000, interestRate: 3 }),
    ];
    const p = simulate({
      accounts,
      fiscal: CFG,
      monthlyPlan: 500,
      horizon: 24,
      today: '2027-01-01',
      scenarios: prepay(1000),
      loan: { ...loan, monthly: 253.14 },
      loanOut,
      band: false,
    }).prepay!;
    expect(p.gapAtEnd).toBeLessThan(-20);
    expect(p.gapAtEnd).toBeGreaterThan(-60);
  });

  it("pas assez d'argent : seul le disponible est remboursé ; prêt déjà fini, ou sans capital noté : rien", () => {
    const poor = [acc({ id: 'la', name: 'Livret A', type: AccountType.LIVRET_A, ownedAmount: 300 })];
    const p = run(prepay(1000, 1), { accounts: poor, loan, loanOut: undefined, monthlyPlan: 0 }).prepay!;
    expect([p.repaid, p.shortfall].map(v => Math.round(v * 100) / 100)).toEqual([300, 700]);
    expect(run(prepay(1000, 25), { loan, loanOut, horizon: 36 }).prepay).toBeUndefined();
    expect(run(prepay(1000), { loan: { ...loan, capital: undefined }, loanOut }).prepay).toBeUndefined();
    expect(run([], { loan, loanOut }).prepay).toBeUndefined();
  });
});

describe('mois passés', () => {
  const mv = (id: string, date: string, amount: number, type: 'IN' | 'OUT' = 'IN'): AccountMovement => ({
    id,
    date,
    amount,
    type,
    label: 'x',
  });
  it('mois civils terminés, sans le mois en cours ni le compte courant', () => {
    const accounts = [
      acc({
        id: 'la',
        name: 'LA',
        type: AccountType.LIVRET_A,
        ownedAmount: 0,
        movements: [
          mv('1', '2026-07-03', 300),
          mv('2', '2026-08-10', 400),
          mv('3', '2026-09-02', 500),
          mv('4', '2026-09-20', 50, 'OUT'),
          mv('5', '2026-10-02', 999),
        ],
      }),
      acc({
        id: 'cc',
        name: 'CC',
        type: AccountType.COMPTE_COURANT,
        ownedAmount: 0,
        movements: [mv('6', '2026-09-05', 1000)],
      }),
    ];
    const p = pastMonthlySavings({ pays: undefined, accounts, today: '2026-10-07', trackingStartDate: '2026-07-01' });
    expect(p.source).toBe('calendar');
    expect(p.amounts).toEqual([300, 400, 450]);
  });
  it('mois d’avant le premier versement : absents de la fourchette ; un mois suivi sans versement y reste (AUDIT-FIN-19)', () => {
    const accounts = [
      acc({
        id: 'la',
        name: 'LA',
        type: AccountType.LIVRET_A,
        ownedAmount: 0,
        movements: [mv('1', '2026-07-03', 300), mv('2', '2026-09-10', 400)],
      }),
    ];
    expect(pastMonthlySavings({ pays: undefined, accounts, today: '2026-10-07' }).amounts).toEqual([300, 0, 400]);
    expect(pastMonthlySavings({ pays: undefined, accounts: [], today: '2026-10-07' }).amounts).toEqual([]);
  });
  it("paie arrivée en avance : son versement compte dans le mois qu'elle ouvre, comme sur l'Accueil (AUDIT-TIME-10)", () => {
    // Paie de janvier 2027 reçue le 23 décembre au lieu du 27, 600 € placés le jour même.
    const pays: PayRecord[] = [
      { id: 'dec', receivedOn: '2026-11-27', savingsMonth: '2026-12', amount: 2000, lines: [], done: {} },
      { id: 'jan', receivedOn: '2026-12-23', savingsMonth: '2027-01', amount: 2000, lines: [], done: {} },
    ];
    const accounts = [
      acc({
        id: 'la',
        name: 'LA',
        type: AccountType.LIVRET_A,
        ownedAmount: 0,
        movements: [
          mv('1', '2026-10-28', 200),
          mv('2', '2026-11-28', 500),
          { ...mv('3', '2026-12-23', 600), payId: 'jan' },
        ],
      }),
    ];
    const input = { accounts, pays, paydayDay: 27, trackingStartDate: '2026-10-27' };
    expect(pastMonthlySavings({ ...input, today: '2027-01-28' }).amounts).toEqual([200, 500, 600]);
    const home = savingsByMonth({
      accounts,
      pays,
      paydayDay: 27,
      trackingStartISO: '2026-10-27',
      today: '2027-01-28',
      fromKey: '2026-11',
      toKey: '2027-01',
    });
    expect(home.map(m => [m.key, m.saved])).toEqual([
      ['2026-11', 200],
      ['2026-12', 500],
      ['2027-01', 600],
    ]);
  });
  it('prêt étudiant : déjà remboursé, il est rajouté aux mois passés ; à venir, retiré de chaque trajectoire', () => {
    const accounts = [
      acc({
        id: 'la',
        name: 'LA',
        type: AccountType.LIVRET_A,
        ownedAmount: 0,
        movements: [mv('1', '2026-07-03', 300), mv('2', '2026-08-10', 90)],
      }),
    ];
    const past = pastMonthlySavings({
      pays: undefined,
      accounts,
      today: '2026-09-07',
      trackingStartDate: '2026-07-01',
      loan: { monthly: 310, nextOn: '2026-08-05', count: 3 },
    });
    expect(past.amounts).toEqual([300, 400]);
    // Montant fixe d'épargne par paie : la paie a payé le prêt sans rien placer de moins, rien n'est rajouté.
    expect(
      pastMonthlySavings({
        pays: undefined,
        accounts,
        today: '2026-09-07',
        trackingStartDate: '2026-07-01',
        loan: { monthly: 310, nextOn: '2026-08-05', count: 3 },
        fixedSavings: true,
      }).amounts,
    ).toEqual([300, 90]);
    const loanOut = { pay: [0, 0, 310, 310], reserve: [], until: '2027-03-05' };
    const pause: Scenario[] = [{ kind: 'pause', id: 'p', month: 3, months: 1 }];
    const without = run(pause),
      withLoan = run(pause, { loanOut });
    expect(withLoan.baselineEnd).toBeCloseTo(without.baselineEnd - 620, 6);
    // Mois en pause : rien n'est placé, et la paie paie la mensualité sans toucher à l'épargne. La réserve, elle, en sort.
    expect(withLoan.scenarioEnd).toBeCloseTo(without.scenarioEnd - 310, 6);
    expect(run(pause, { loanOut: { ...loanOut, pay: [], reserve: loanOut.pay } }).scenarioEnd).toBeCloseTo(
      without.scenarioEnd - 620,
      6,
    );
    const band = run([], { loanOut, history: [500, 500, 500], runs: 5 });
    expect(band.points[24].p50).toBeCloseTo(withLoan.baselineEnd, 6);
  });
});

describe('simulateur : argent bloqué, impôt et surplus non placé', () => {
  const base = { fiscal: CFG, monthlyPlan: 0, horizon: 6, today: '2027-01-01', restitution: { done: true } } as const;

  it("un achat n'est jamais payé avec un PER ou un PEE bloqué", () => {
    const accounts = [
      acc({ id: 'cc', name: 'CC', type: AccountType.COMPTE_COURANT, ownedAmount: 500 }),
      acc({ id: 'la', name: 'Livret A', type: AccountType.LIVRET_A, ownedAmount: 1000 }),
      acc({ id: 'pee', name: 'PEE', type: AccountType.PEE, ownedAmount: 5000, openingDate: '2025-01-01' }),
      acc({ id: 'per', name: 'PER', type: AccountType.PER, ownedAmount: 20000 }),
    ];
    const out = simulate({ ...base, accounts, scenarios: [{ kind: 'purchase', id: 'p', amount: 8000, month: 1 }] })
      .purchases[0];
    expect(out.takenFrom.map(t => t.accountId)).toEqual(['cc', 'la']);
    expect(out.shortfall).toBeCloseTo(6500, 2);
  });

  it('compte à terme avant son échéance, ou marqué bloqué : pas proposé non plus (AUDIT-FIN-26)', () => {
    const taken = (over: Partial<SavingsAccount> & Pick<SavingsAccount, 'type'>, month = 1) =>
      simulate({
        ...base,
        accounts: [
          acc({ id: 'la', name: 'Livret A', type: AccountType.LIVRET_A, ownedAmount: 1000 }),
          acc({ id: 'x', name: 'X', ownedAmount: 5000, ...over }),
        ],
        scenarios: [{ kind: 'purchase', id: 'p', amount: 3000, month }],
      }).purchases[0].takenFrom.map(t => t.accountId);
    const term = { type: AccountType.COMPTE_A_TERME, contractEndDate: '2027-04-15' };
    expect(taken(term)).toEqual(['la']);
    expect(taken(term, 6)).toEqual(['la', 'x']);
    expect(taken({ type: AccountType.AUTRE, blocked: true })).toEqual(['la']);
    expect(taken({ type: AccountType.AUTRE })).toEqual(['la', 'x']);
    expect(taken({ type: AccountType.IMMOBILIER })).toEqual(['la']);
    expect(taken({ type: AccountType.PEL, openingDate: '2025-06-01' })).toEqual(['la']);
  });

  it("vendre un placement imposable coûte l'impôt sur la part de gains", () => {
    const accounts = [
      acc({ id: 'cc', name: 'CC', type: AccountType.COMPTE_COURANT, ownedAmount: 1000 }),
      acc({
        id: 'av',
        name: 'AV',
        type: AccountType.ASSURANCE_VIE,
        ownedAmount: 3000,
        totalDeposits: 1500,
        openingDate: '2025-01-01',
      }),
    ];
    const out = simulate({ ...base, accounts, scenarios: [{ kind: 'purchase', id: 'p', amount: 2000, month: 1 }] })
      .purchases[0];
    const fromAv = out.takenFrom.find(t => t.accountId === 'av')!.amount;
    expect(fromAv).toBeGreaterThan(1100);
    expect(out.tax).toBeCloseTo(fromAv - 1000, 2);
    expect(out.shortfall).toBe(0);
  });

  it('livrets pleins sans AV ni PEA : le surplus reste sur le compte courant (pas perdu, pas sur le PEE)', () => {
    const accounts = [
      acc({ id: 'la', name: 'Livret A', type: AccountType.LIVRET_A, ownedAmount: 22950, ceiling: 22950 }),
      acc({ id: 'ldds', name: 'LDDS', type: AccountType.LDDS, ownedAmount: 12000, ceiling: 12000 }),
      acc({ id: 'pee', name: 'PEE', type: AccountType.PEE, ownedAmount: 1000 }),
    ];
    const r = simulate({ ...base, accounts, monthlyPlan: 500 });
    expect(r.baselineEnd).toBeCloseTo(22950 + 12000 + 1000 + 500 * 6, 2);
  });
});

describe('positionInBand : le chiffre mis en avant face à la fourchette', () => {
  const point = { p10: 35753, p90: 39543 };
  it('au-dessus, dedans, en dessous (à 50 centimes près)', () => {
    expect(positionInBand(46658, point)).toBe('above');
    expect(positionInBand(37000, point)).toBe('inside');
    expect(positionInBand(39543.4, point)).toBe('inside');
    expect(positionInBand(35753.2, point)).toBe('inside');
    expect(positionInBand(30000, point)).toBe('below');
  });
  it('sans fourchette, rien à dire', () => {
    expect(positionInBand(1000, {})).toBeNull();
    expect(positionInBand(1000, { p10: 10 })).toBeNull();
  });
});
