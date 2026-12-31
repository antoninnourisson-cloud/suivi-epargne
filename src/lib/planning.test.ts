import { describe, it, expect } from 'vitest';
import { computeEmergencyFund, survivalLabel } from './planning';
import { buildSoloPlan } from './soloPlan';
import { reviewSubscriptions } from './subscriptionReview';
import { benefitsFromPayslips } from './payslipBenefits';
import { buildTaxReturnChecklist } from './taxReturn';
import { DEFAULT_FISCAL_CONFIG as CFG } from '../constants';
import { AccountType } from '../types';
import { makeAccount as acc, makeDonation, makePayslip as slip } from '../test/factories';
import { projectSavings } from './projection';
import { simulate } from './simulator';

describe('épargne de précaution', () => {
  it('ne compte que votre part sur les comptes disponibles', () => {
    const f = computeEmergencyFund(
      [
        acc({ id: 'la', name: 'LA', type: AccountType.LIVRET_A, ownedAmount: 2000, parentalCapital: 5000 }),
        acc({ id: 'av', name: 'AV', type: AccountType.ASSURANCE_VIE, ownedAmount: 9000 }),
      ],
      1000,
      3,
    )!;
    expect(f.current).toBe(2000);
    expect(f.target).toBe(3000);
    expect(f.missing).toBe(1000);
    expect(f.reached).toBe(false);
  });
  it("la somme réservée au prêt étudiant n'est ni une précaution, ni des mois de survie ; jamais sous zéro", () => {
    const accounts = [acc({ id: 'la', name: 'LA', type: AccountType.LIVRET_A, ownedAmount: 4000 })];
    const f = computeEmergencyFund(accounts, 1000, 3, 500, 1500)!;
    expect(f).toMatchObject({ current: 2500, missing: 500, reached: false, reserved: 1500 });
    expect(f.survival).toEqual({ fixedCharges: 500, savings: 2500, months: 5 });
    expect(computeEmergencyFund(accounts, 1000, 3, 500, 9000)).toMatchObject({ current: 0, missing: 3000 });
    expect(computeEmergencyFund(accounts, 1000, 3, 500, 0)).not.toHaveProperty('reserved');
  });
  it('rien sans dépenses connues', () => {
    expect(computeEmergencyFund([], 0)).toBeNull();
  });
  it('durée de survie : le chiffre de l’ancienne carte du Pilotage (épargne disponible, placements compris), en mois de charges fixes seules', () => {
    const accounts = [acc({ id: 'la', name: 'LA', type: AccountType.LIVRET_A, ownedAmount: 14700 })];
    // Charges fixes 1 050 € + solde de départ 400 € : la jauge compte 1 450 € par mois.
    const f = computeEmergencyFund(accounts, 1450, 3, 1050)!;
    expect(f.current).toBe(14700);
    expect(f.survival).toEqual({ fixedCharges: 1050, savings: 14700, months: 14 });
    expect(survivalLabel(f.survival!.months)).toBe('1 an et 2 mois');
    // Comme l'ancienne carte : PEA, assurance vie et tout le compte courant comptent ; pas
    // l'immobilier, le PER, le PEE ni un contrat à échéance. La jauge, elle, garde sa base.
    const mixed = [
      ...accounts,
      acc({ id: 'pea', name: 'PEA', type: AccountType.PEA, ownedAmount: 6000 }),
      acc({ id: 'av', name: 'AV', type: AccountType.ASSURANCE_VIE, ownedAmount: 2100 }),
      acc({ id: 'cc', name: 'CC', type: AccountType.COMPTE_COURANT, ownedAmount: 1000 }),
      acc({ id: 'per', name: 'PER', type: AccountType.PER, ownedAmount: 5000 }),
      acc({ id: 'pee', name: 'PEE', type: AccountType.PEE, ownedAmount: 5000 }),
      acc({ id: 'immo', name: 'Immo', type: AccountType.IMMOBILIER, ownedAmount: 90000 }),
      acc({
        id: 'cat',
        name: 'CAT',
        type: AccountType.LIVRET_BANCAIRE,
        ownedAmount: 3000,
        contractEndDate: '2027-06-30',
      }),
    ];
    const g = computeEmergencyFund(mixed, 1450, 3, 1050)!;
    expect(g.survival).toEqual({ fixedCharges: 1050, savings: 23800, months: 23800 / 1050 });
    expect(survivalLabel(g.survival!.months)).toBe('1 an et 10 mois');
    expect(g.current).toBeLessThan(23800);
    // Sans charge fixe (ou non fournie) : pas de durée.
    expect(computeEmergencyFund(accounts, 400, 3, 0)!.survival).toBeUndefined();
    expect(computeEmergencyFund(accounts, 400, 3)!.survival).toBeUndefined();
  });
  it('durée en toutes lettres', () => {
    expect(survivalLabel(0.4)).toBe("moins d'un mois");
    expect(survivalLabel(1)).toBe('1 mois');
    expect(survivalLabel(7.9)).toBe('7 mois');
    expect(survivalLabel(12)).toBe('1 an');
    expect(survivalLabel(26)).toBe('2 ans et 2 mois');
    expect(survivalLabel(36)).toBe('3 ans');
    expect(survivalLabel(130)).toBe('plus de 10 ans');
    expect(survivalLabel(Infinity)).toBe('plus de 10 ans');
  });
});

describe('plan solo', () => {
  it('retire le capital des parents puis remplit les livrets et note les étapes', () => {
    const accounts = [
      acc({
        id: 'la',
        name: 'Livret A',
        type: AccountType.LIVRET_A,
        ownedAmount: 10000,
        parentalCapital: 9000,
        interestRate: 0,
      }),
      acc({ id: 'av', name: 'AV', type: AccountType.ASSURANCE_VIE, ownedAmount: 0, interestRate: 0 }),
    ];
    const plan = buildSoloPlan(accounts, CFG, 1000, '2027-01-01', {
      years: 2,
      emergencyTarget: 12000,
      now: new Date(2027, 0, 1),
    });
    expect(plan.startTotal).toBe(10000);
    expect(plan.years[0].year).toBe(2027);
    expect(plan.years[0].total).toBe(22000);
    expect(plan.milestones.map(m => m.label)).toContain('Épargne de précaution atteinte');
    expect(plan.milestones.some(m => m.label === 'Livret A plein')).toBe(true);
    expect(plan.unplaced).toBe(0);
  });

  it('paie du mois déjà placée : l’année en cours compte un versement de moins', () => {
    const accounts = [
      acc({ id: 'av', name: 'AV', type: AccountType.ASSURANCE_VIE, ownedAmount: 1000, interestRate: 0 }),
    ];
    const total = (depositLeft?: number) =>
      buildSoloPlan(accounts, CFG, 500, '2027-01-01', { years: 1, now: new Date(2027, 0, 28), depositLeft }).years[0]
        .total;
    expect(total()! - total(0)!).toBeCloseTo(500, 6);
    expect(total()! - total(120)!).toBeCloseTo(380, 6);
  });

  it('plafond de 0 € dans le fichier : le livret suit la loi, il n’est pas « plein »', () => {
    const accounts = [
      acc({ id: 'la', name: 'Livret A', type: AccountType.LIVRET_A, ownedAmount: 1000, interestRate: 0, ceiling: 0 }),
    ];
    const plan = buildSoloPlan(accounts, CFG, 500, '2027-01-01', { years: 1, now: new Date(2027, 0, 1) });
    expect(plan.milestones).toEqual([]);
    expect(plan.unplaced).toBe(0);
  });

  it('compte, et signale, ce qui ne trouve aucun compte où aller', () => {
    // Livret A plein (part propre au plafond), ni LDDS, ni AV, ni PEA : tout reste sur le compte courant.
    const accounts = [
      acc({ id: 'la', name: 'Livret A', type: AccountType.LIVRET_A, ownedAmount: 22950, interestRate: 0 }),
    ];
    const plan = buildSoloPlan(accounts, CFG, 500, '2027-01-01', { years: 1, now: new Date(2027, 0, 1) });
    expect(plan.unplaced).toBe(6000);
    expect(plan.years[0].total).toBe(22950 + 6000);
  });

  const shared = () => [
    acc({
      id: 'la',
      name: 'Livret A',
      type: AccountType.LIVRET_A,
      ownedAmount: 20000,
      parentalCapital: 9500,
      interestRate: 1.7,
    }),
  ];
  const christmas = new Date(2026, 11, 24);

  it("vu le 24 décembre : intérêts de l'année et versements d'ici la restitution comptés, comme dans « Et si… »", () => {
    const plan = buildSoloPlan(shared(), CFG, 500, '2027-01-01', { now: christmas });
    // 29 500 € à 1,7 % = 501,50 € au 31 décembre, plus les 500 € du mois.
    expect(plan.startTotal).toBe(21002);
    expect(plan.years.map(y => y.year)).toEqual([2027, 2028, 2029, 2030]);
    const same = projectSavings(shared(), CFG, 500, 1, undefined, 1, christmas).total;
    const simulated = simulate({
      accounts: shared(),
      fiscal: CFG,
      today: '2026-12-24',
      monthlyPlan: 500,
      horizon: 24,
      restitution: { plannedDate: '2027-01-01' },
    });
    expect(plan.years[0].total).toBe(Math.round(simulated.points[13].baseline));
    expect(plan.years[0].total).toBeGreaterThan(same);
  });

  it("restitution au 1er juillet : quatre fins d'année entières, aucune ligne arrêtée en cours d'année", () => {
    const plan = buildSoloPlan(shared(), CFG, 500, '2027-07-01', { now: christmas });
    expect(plan.years.map(y => y.year)).toEqual([2027, 2028, 2029, 2030]);
    expect(new Set(plan.years.map(y => y.total)).size).toBe(4);
    // Sept mois de versement avant la restitution (décembre à juin).
    expect(plan.startTotal).toBeGreaterThan(23500);
  });
});

describe('aide à la déclaration', () => {
  it('somme les nets imposables et reporte les dons', () => {
    const payslips = Array.from({ length: 12 }, (_, i) =>
      slip(`2026-${String(i + 1).padStart(2, '0')}`, { netTaxable: 2000, incomeTaxWithheld: 50 }),
    );
    const lines = buildTaxReturnChecklist(
      { payslips, donations: [makeDonation({ amount: 100, rate: 75, receiptReceived: false })], accounts: [] },
      2026,
      { allowanceRate: 0.1, allowanceCap: 14555 },
    );
    const box = (b: string) => lines.find(l => l.box === b);
    expect(box('1AJ')?.amount).toBe(24000);
    expect(box('1AJ')?.confidence).toBe('exact');
    expect(box('8HV')?.amount).toBe(600);
    expect(box('7UD')?.amount).toBe(100);
    expect(lines.some(l => l.label === 'Reçus manquants')).toBe(true);
  });
});

describe('revue des abonnements', () => {
  it('trie par coût annuel, repère hausses, revue et préavis', () => {
    const rows = reviewSubscriptions(
      [
        {
          id: 'a',
          name: 'Musique',
          amount: 12,
          debitAccount: '',
          frequency: 'monthly',
          anchorDate: '2026-01-05',
          active: true,
          priceHistory: [{ date: '2026-06-01', amount: 10 }],
          reviewedAt: '2026-09-01',
        },
        {
          id: 'b',
          name: 'Assurance',
          amount: 300,
          debitAccount: '',
          frequency: 'yearly',
          anchorDate: '2025-12-15',
          active: true,
          noticeDays: 30,
        },
      ],
      2000,
      new Date('2026-10-02'),
    );
    expect(rows[0].sub.id).toBe('b');
    expect(rows[0].cancel).toEqual({ by: '2026-11-15' });
    expect(rows[0].reviewDue).toBe(true);
    expect(rows[1].priceIncrease).toEqual({ from: 10, to: 12, date: '2026-06-01' });
    expect(rows[1].reviewDue).toBe(false);
  });
});

describe('avantages salariaux depuis les fiches de paie', () => {
  const cur = {
    navigo: { active: true, basePrice: 90.8, refundRate: 67.24 },
    mutuelle: { active: true, totalCost: 50, employerRate: 50 },
    mealVouchers: { active: true, faceValue: 10, employerRate: 60, daysPerMonth: 20 },
  };
  it('moyenne des 3 dernières fiches, Navigo et tickets à 50 %', () => {
    const r = benefitsFromPayslips(
      [
        slip('2026-07', { navigoRefund: 40, mealVouchers: 100, mutuelleCost: 20 }),
        slip('2026-08', { navigoRefund: 44, mealVouchers: 90 }),
        slip('2026-09', { navigoRefund: 42, mealVouchers: 110, mutuelleCost: 22 }),
        slip('2026-01', { navigoRefund: 999 }),
      ],
      cur,
    )!;
    expect(r.months).toBe(3);
    expect(r.benefits.navigo).toEqual({ active: true, basePrice: 84, refundRate: 50 });
    expect(r.benefits.mealVouchers.daysPerMonth).toBe(20);
    expect(r.benefits.mealVouchers.employerRate).toBe(50);
    expect(r.benefits.mutuelle).toEqual({ active: true, totalCost: 21, employerRate: 0 });
  });
  it('deux fiches le même mois comptent pour un mois, pas pour deux (AUDIT-FIN-31)', () => {
    const r = benefitsFromPayslips(
      [
        slip('2026-07', { navigoRefund: 40 }),
        slip('2026-08', { navigoRefund: 42 }),
        slip('2026-09', { navigoRefund: 44 }),
        slip('2026-09', { netPaid: 420 }, { id: 'rappel', addsToPeriod: true }),
      ],
      cur,
    )!;
    expect(r).toMatchObject({ months: 3, navigoRefund: 42 });
  });
  it('désactive ce qui ne figure sur aucune fiche', () => {
    const r = benefitsFromPayslips([slip('2026-09', { navigoRefund: 42 })], cur)!;
    expect(r.benefits.mutuelle.active).toBe(false);
    expect(r.benefits.mealVouchers.active).toBe(false);
  });
});
