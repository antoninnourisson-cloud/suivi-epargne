// Plafonds (AUDIT-FIN-14, AUDIT-FIN-21) : un seul calcul, et une hausse légale qui atteint tous les comptes.
// Les 25 000 € d'ici sont un exemple inventé, pas un plafond annoncé.
import { describe, expect, it } from 'vitest';
import { DEFAULT_FISCAL_CONFIG } from '../../constants';
import { AccountType, type FiscalConfig, type SavingsAccount } from '../../types';
import { diffFiscalWatch } from '../fiscalWatch';
import { findCeilingAlerts } from '../homeAlerts';
import { projectSavings } from '../projection';
import { accrueMonth, placeDeposit, prepareProjection, startProjection } from '../projectionEngine';
import {
  accountCeiling,
  ceilingsOn,
  CEL_DEPOSIT_CEILING,
  computePlacementStrategy,
  depositRoom,
  legalCeiling,
  PEA_DEPOSIT_CEILING,
  PEL_DEPOSIT_CEILING,
  personalCeiling,
  withNewCeiling,
} from '../finance';

const CFG: FiscalConfig = { ...DEFAULT_FISCAL_CONFIG, ceilings: { livretA: 22950, ldds: 12000, lep: 10000 } };
const RAISED: FiscalConfig = { ...CFG, ceilings: { ...CFG.ceilings, livretA: 25000 } };
const acc = (type: AccountType, over: Partial<SavingsAccount> = {}): SavingsAccount => {
  const totalAmount = over.totalAmount ?? 0;
  return {
    id: type,
    name: type,
    institution: 'B',
    type,
    totalAmount,
    ownedAmount: totalAmount,
    parentalCapital: 0,
    movements: [],
    ...over,
  };
};
const plan = (amount: number, accounts: SavingsAccount[], cfg = CFG) =>
  computePlacementStrategy(amount, accounts, cfg)
    .filter(s => !s.infoOnly)
    .map(s => [s.accountName, s.fillAmount]);

describe('plafond légal et plafond personnel', () => {
  it('plafond légal par type, 0 sans plafond ; un réglage nul reprend la valeur livrée', () => {
    expect(
      [
        AccountType.LIVRET_A,
        AccountType.LDDS,
        AccountType.LEP,
        AccountType.PEL,
        AccountType.CEL,
        AccountType.LIVRET_BANCAIRE,
        AccountType.PEA,
        AccountType.COMPTE_COURANT,
      ].map(t => legalCeiling(t, CFG)),
    ).toEqual([22950, 12000, 10000, 61200, 15300, 0, 0, 0]);
    expect([PEL_DEPOSIT_CEILING, CEL_DEPOSIT_CEILING, PEA_DEPOSIT_CEILING]).toEqual([61200, 15300, 150000]);
    for (const bad of [0, -1, NaN])
      expect(legalCeiling(AccountType.LIVRET_A, { ceilings: { ...CFG.ceilings, livretA: bad } })).toBe(
        DEFAULT_FISCAL_CONFIG.ceilings.livretA,
      );
  });

  it('seul un plafond différent de la loi est personnel ; une copie de l’ancien plafond suit la loi', () => {
    expect(personalCeiling(acc(AccountType.LIVRET_A, { ceiling: 20000 }), CFG)).toBe(20000);
    for (const ceiling of [22950, 22950.004, 0, -5, NaN, undefined])
      expect(personalCeiling(acc(AccountType.LIVRET_A, { ceiling }), CFG)).toBeUndefined();
    expect(personalCeiling(acc(AccountType.LIVRET_BANCAIRE, { ceiling: 3000 }), CFG)).toBe(3000);
    // Copie d'avant, loi changée depuis : 22 950 € n'était pas un choix.
    expect(accountCeiling(acc(AccountType.LIVRET_A, { ceiling: 22950 }), RAISED)).toBe(25000);
    expect(accountCeiling(acc(AccountType.LIVRET_A, { ceiling: 20000 }), RAISED)).toBe(20000);
    expect(accountCeiling(acc(AccountType.LEP, { ceiling: 5000 }), CFG)).toBe(5000);
  });

  // Changer le type d'un compte gardait son ancien plafond, invisible ensuite dans la fiche.
  it('un plafond resté d’un autre type ne bloque rien : assurance vie, PEA, compte-titres', () => {
    for (const type of [AccountType.PEA, AccountType.ASSURANCE_VIE, AccountType.CTO, AccountType.PER])
      expect(accountCeiling(acc(type, { ceiling: 22950 }), CFG)).toBe(0);
    const av = acc(AccountType.ASSURANCE_VIE, { totalAmount: 23000, totalDeposits: 23000, ceiling: 22950 });
    expect(
      plan(500, [acc(AccountType.LIVRET_A, { totalAmount: 22950 }), acc(AccountType.LDDS, { totalAmount: 12000 }), av]),
    ).toEqual([[av.name, 500]]);
    expect(findCeilingAlerts([{ ...av, totalAmount: 22000 }], CFG)).toEqual([]);
  });

  it('un plafond personnel ne dépasse jamais la loi', () => {
    const ldds = acc(AccountType.LDDS, { totalAmount: 12000, ceiling: 22950 });
    expect(personalCeiling(ldds, CFG)).toBeUndefined();
    expect(depositRoom(ldds, CFG)).toBe(0);
    expect(depositRoom(acc(AccountType.LIVRET_A, { totalAmount: 22950, ceiling: 30000 }), CFG)).toBe(0);
    // Sans plafond légal, le vôtre est le seul.
    expect(accountCeiling(acc(AccountType.AUTRE, { ceiling: 1e6 }), CFG)).toBe(1e6);
  });

  it('PEL : les intérêts notés ne prennent pas de place, ni dans la répartition ni sur l’Accueil', () => {
    const interest = {
      id: 'i',
      date: '2025-12-31',
      amount: 6500,
      label: 'Intérêts 2025',
      type: 'IN' as const,
      kind: 'adjustment' as const,
      tag: 'interest' as const,
    };
    const pel = acc(AccountType.PEL, { totalAmount: 61500, movements: [interest] });
    expect(depositRoom(pel, CFG)).toBe(6200);
    expect(findCeilingAlerts([pel], CFG)).toEqual([]);
    expect(findCeilingAlerts([{ ...pel, totalAmount: 66700 }], CFG)).toEqual([
      { id: pel.id, name: pel.name, pct: expect.closeTo(98.4, 1), remaining: 1000 },
    ]);
    expect(depositRoom({ ...pel, movements: [] }, CFG)).toBe(0);
    // Un livret, lui, se compare toujours à son solde.
    expect(depositRoom(acc(AccountType.LIVRET_A, { totalAmount: 22950, movements: [interest] }), CFG)).toBe(0);
  });

  it('place restante : solde pour les livrets, versements pour le PEA, sans limite si inconnus', () => {
    expect(depositRoom(acc(AccountType.LIVRET_A, { totalAmount: 22000 }), CFG)).toBe(950);
    expect(depositRoom(acc(AccountType.LIVRET_A, { totalAmount: 23100 }), CFG)).toBe(0);
    expect(depositRoom(acc(AccountType.PEA, { totalAmount: 180000, totalDeposits: 100000 }), CFG)).toBe(50000);
    expect(depositRoom(acc(AccountType.PEA, { totalAmount: 180000, totalDeposits: 151000 }), CFG)).toBe(0);
    expect(depositRoom(acc(AccountType.PEA, { totalAmount: 180000 }), CFG)).toBe(Infinity);
    expect(depositRoom(acc(AccountType.ASSURANCE_VIE, { totalAmount: 1e6 }), CFG)).toBe(Infinity);
  });
});

describe('hausse légale acceptée dans la veille (AUDIT-FIN-14)', () => {
  const full = acc(AccountType.LIVRET_A, { totalAmount: 22950, ceiling: 22950 });
  const av = acc(AccountType.ASSURANCE_VIE, { totalAmount: 5000, totalDeposits: 5000 });
  const ldds = acc(AccountType.LDDS, { totalAmount: 12000 });
  const accept = (accounts: SavingsAccount[]) => {
    const [p] = diffFiscalWatch(
      { livretACeiling: { value: 25000, source: 'https://www.service-public.gouv.fr/x' } },
      CFG,
      accounts,
    );
    return p.apply({ fiscal: CFG, accounts });
  };

  it('le livret plein retrouve 2 050 € de place, la suite va ailleurs', () => {
    const accounts = [full, ldds, av];
    expect(plan(500, accounts)).toEqual([[av.name, 500]]);
    const next = accept(accounts);
    expect(next.accounts).toBe(accounts); // rien d'écrit dans les comptes
    expect(plan(500, accounts, next.fiscal)).toEqual([[full.name, 500]]);
    expect(plan(3000, accounts, next.fiscal)).toEqual([
      [full.name, 2050],
      [av.name, 950],
    ]);
  });

  it('un plafond personnel reste le vôtre', () => {
    const mine = { ...full, totalAmount: 20000, ownedAmount: 20000, ceiling: 20000 };
    expect(plan(500, [mine, ldds, av], accept([mine]).fiscal)).toEqual([[av.name, 500]]);
  });
});

describe('plafonds dans la projection', () => {
  const now = new Date(2027, 0, 1);
  const project = (accounts: SavingsAccount[], monthly: number, years: number) =>
    Object.fromEntries(
      projectSavings(accounts, CFG, monthly, years, undefined, undefined, now).byAccount.map(b => [
        b.accountId,
        Math.round(b.amount),
      ]),
    );

  it('PEA à 149 000 € de versements, 24 fois 500 € : 1 000 € au PEA, 11 000 € au compte courant, malgré les gains', () => {
    const pea = acc(AccountType.PEA, {
      totalAmount: 149000,
      totalDeposits: 149000,
      openingDate: '2015-01-01',
      interestRate: 0,
    });
    const cc = acc(AccountType.COMPTE_COURANT);
    expect(project([pea, cc], 500, 2)).toEqual({ [pea.id]: 150000, [cc.id]: 11000 });
    // Avec 5 % de gains par an, le plan n'accepte toujours que 1 000 €.
    expect(project([{ ...pea, interestRate: 5 }, cc], 500, 2)[cc.id]).toBe(11000);
  });

  it('PEL : ses intérêts projetés ne prennent pas la place des versements', () => {
    const pel = acc(AccountType.PEL, { totalAmount: 60000, openingDate: '2016-01-01', interestRate: 3 });
    const cc = acc(AccountType.COMPTE_COURANT);
    const state = startProjection(prepareProjection([pel, cc], now, () => () => 3));
    accrueMonth(state, 1);
    expect(state.accounts[0].netGains).toBeGreaterThan(100);
    // 1 200 € de place, même si les premiers intérêts sont déjà là ; ensuite plus rien.
    const all = [{ accountId: pel.id, pct: 100 }];
    placeDeposit(state, 1200, CFG, all);
    placeDeposit(state, 300, CFG, all);
    expect(state.accounts[0].totalAmount - state.accounts[0].netGains).toBeCloseTo(61200, 6);
    expect(state.accounts[1].totalAmount).toBeCloseTo(300, 6);
  });
});

describe('PEA et PEL dans la répartition (AUDIT-FIN-21)', () => {
  const pea = (totalDeposits?: number, over: Partial<SavingsAccount> = {}) =>
    acc(AccountType.PEA, { totalAmount: 160000, totalDeposits, interestRate: 5, ...over });
  const av = acc(AccountType.ASSURANCE_VIE, { totalAmount: 5000, totalDeposits: 5000, interestRate: 2 });
  const livrets = [acc(AccountType.LIVRET_A, { totalAmount: 22950 }), acc(AccountType.LDDS, { totalAmount: 12000 })];

  it('PEA à 149 800 € de versements : 200 € au PEA, le reste à l’assurance vie', () => {
    const steps = computePlacementStrategy(1000, [...livrets, pea(149800), av], CFG);
    expect(steps.map(s => [s.type, s.fillAmount, s.isFullAfter])).toEqual([
      [AccountType.PEA, 200, true],
      [AccountType.ASSURANCE_VIE, 800, false],
    ]);
  });

  it("parts qui ne tombent pas juste : chaque compte s'arrête à sa place, au centime", () => {
    // 491,16 € au PEA et 595,44 € au Livret A ; le LDDS est plein. Arrondi après coup, le PEA recevait 491,17 €.
    const accounts = [
      acc(AccountType.PEA, { totalAmount: 149508.84, totalDeposits: 149508.84 }),
      acc(AccountType.LIVRET_A, { totalAmount: 22354.56 }),
      acc(AccountType.LDDS, { totalAmount: 12046.16 }),
    ];
    const steps = computePlacementStrategy(
      1240.98,
      accounts,
      CFG,
      accounts.map((a, i) => ({ accountId: a.id, pct: [22, 46, 20][i] })),
    );
    expect(steps.filter(s => !s.infoOnly).map(s => [s.accountName, s.fillAmount])).toEqual([
      [AccountType.PEA, 491.16],
      [AccountType.LIVRET_A, 595.44],
      ['Ouvrir une Assurance Vie', 154.38],
    ]);
  });

  it('versements inconnus : aucune limite inventée', () => {
    expect(plan(1000, [...livrets, pea(), av])).toEqual([[AccountType.PEA, 1000]]);
  });

  it('PEA plein, sans assurance vie : on ne propose pas un second PEA', () => {
    const [step] = computePlacementStrategy(1000, [...livrets, pea(150000)], CFG);
    expect(step).toMatchObject({ accountName: 'Ouvrir une Assurance Vie', fillAmount: 1000, alert: true });
    expect(step.hint).toMatch(/ils restent sur votre compte courant\. Ouvrez une Assurance Vie\.$/);
  });

  it('pas de LDDS et 200 € de place au PEA : le LDDS n’est proposé que pour les 800 € qui manquent', () => {
    const steps = computePlacementStrategy(1000, [livrets[0], pea(149800)], CFG);
    expect(steps.map(s => [s.accountName, s.fillAmount, !!s.infoOnly])).toEqual([
      ['Ouvrir un LDDS', 800, false],
      [AccountType.PEA, 200, false],
    ]);
    // Assez de place au PEA : simple information, rien n'est retenu.
    expect(
      computePlacementStrategy(1000, [livrets[0], pea(100000)], CFG).map(s => [
        s.accountName,
        s.fillAmount,
        !!s.infoOnly,
      ]),
    ).toEqual([
      ['Ouvrir un LDDS', 1000, true],
      [AccountType.PEA, 1000, false],
    ]);
  });

  it('répartition personnalisée : PEA et PEL limités, l’excédent va où il tient', () => {
    const split = (rows: [AccountType, number][]) => rows.map(([accountId, pct]) => ({ accountId, pct }));
    const pel = acc(AccountType.PEL, { totalAmount: 61000 });
    const steps = computePlacementStrategy(
      1000,
      [...livrets, pea(149900), pel, av],
      CFG,
      split([
        [AccountType.PEA, 50],
        [AccountType.PEL, 50],
      ]),
    );
    // 500 € chacun : 100 € au PEA, 200 € au PEL, 700 € à l'assurance vie.
    expect(steps.filter(s => !s.infoOnly).map(s => [s.type, s.fillAmount])).toEqual([
      [AccountType.PEA, 100],
      [AccountType.PEL, 200],
      [AccountType.ASSURANCE_VIE, 700],
    ]);
    expect(steps.at(-1)!.hint).toMatch(
      /^PEA, PEL sont pleins : 700\s€ de votre répartition vont sur les autres comptes\.$/,
    );
    // Un livret plein ne déverse pas dans un PEA qui n'a pas la place.
    const toAv = computePlacementStrategy(
      1000,
      [...livrets, pea(149900), av],
      CFG,
      split([
        [AccountType.LIVRET_A, 90],
        [AccountType.PEA, 5],
        [AccountType.ASSURANCE_VIE, 5],
      ]),
    );
    expect(toAv.filter(s => !s.infoOnly).map(s => [s.type, s.fillAmount])).toEqual([
      [AccountType.PEA, 50],
      [AccountType.ASSURANCE_VIE, 950],
    ]);
    // Nulle part où aller : dit, sans promettre un virement.
    const stuck = computePlacementStrategy(1000, [...livrets, pea(150000)], CFG, split([[AccountType.PEA, 100]]));
    expect(stuck.at(-1)!.hint).toMatch(/1\s000\s€ de votre répartition restent sur votre compte courant\.$/);
  });
});

describe('plafonds passés (AUDIT-FIN-36)', () => {
  const law = (livretA: number): FiscalConfig => ({
    ...DEFAULT_FISCAL_CONFIG,
    ceilings: { ...DEFAULT_FISCAL_CONFIG.ceilings, livretA },
  });

  it('deux hausses : chaque jour retrouve son plafond, les autres livrets ne bougent pas', () => {
    const twice = withNewCeiling(
      withNewCeiling(law(20_000), 'livretA', 22_000, '2026-03-10'),
      'livretA',
      25_000,
      '2027-02-01',
    );
    const on = (day: string) => ceilingsOn(twice, day).ceilings;
    expect(twice.ceilings.livretA).toBe(25_000);
    expect(['2026-03-09', '2026-03-10', '2027-01-31', '2027-02-01'].map(d => on(d).livretA)).toEqual([
      20_000, 22_000, 22_000, 25_000,
    ]);
    expect(on('2020-01-01').ldds).toBe(DEFAULT_FISCAL_CONFIG.ceilings.ldds);
  });

  it('deux remplacements le même jour : avant ce jour, c’est le premier plafond', () => {
    const fixed = withNewCeiling(
      withNewCeiling(law(20_000), 'livretA', 26_000, '2027-02-01'),
      'livretA',
      25_000,
      '2027-02-01',
    );
    expect(ceilingsOn(fixed, '2027-01-31').ceilings.livretA).toBe(20_000);
    expect(ceilingsOn(fixed, '2027-02-01').ceilings.livretA).toBe(25_000);
  });

  it('accepté dans la veille, l’ancien plafond est gardé', () => {
    const [proposal] = diffFiscalWatch(
      { livretACeiling: { value: 25_000, source: 'https://www.service-public.gouv.fr/x' } },
      law(22_950),
      [],
    );
    const { fiscal } = proposal!.apply({ fiscal: law(22_950), accounts: [] });
    expect(fiscal.ceilings.livretA).toBe(25_000);
    expect(fiscal.ceilingsHistory).toMatchObject([{ key: 'livretA', amount: 22_950 }]);
  });
});
