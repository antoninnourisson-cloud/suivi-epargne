// Propriétés de la restitution aux parents (fast-check) :
// - le plan ne contient jamais NaN, infini ni négatif, et son total est la somme exacte des
//   capitaux parentaux ;
// - attendre pour rendre l'argent ne fait jamais gagner moins d'intérêts : à taux fixe, plus la
//   date est tardive, plus ils augmentent ; et près du 1er janvier, en perdre moins ;
// - après la restitution, il ne reste plus rien aux parents, votre part ne bouge pas, et le
//   mouvement de restitution vaut exactement le capital rendu ;
// - les comptes d'origine ne sont jamais modifiés.
import { DEFAULT_FISCAL_CONFIG } from '../../constants';
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { AccountType, SavingsAccount } from '../../types';
import { accountsAfterRestitution, computeRestitutionPlan, suggestedRestitutionDate } from './restitution';

const RUNS = { numRuns: 120 };
const iso = (n: number) => {
  const d = new Date(2026, 0, 1 + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const cents = (max: number) => fc.integer({ min: 0, max: max * 100 }).map(c => c / 100);
const accounts = fc
  .array(
    fc.record({
      type: fc.constantFrom(
        AccountType.LIVRET_A,
        AccountType.LDDS,
        AccountType.LEP,
        AccountType.ASSURANCE_VIE,
        AccountType.LIVRET_BANCAIRE,
      ),
      owned: cents(20_000),
      parental: cents(20_000),
      rate: fc.integer({ min: 0, max: 100 }).map(n => n / 20),
    }),
    { minLength: 1, maxLength: 4 },
  )
  .map((rows): SavingsAccount[] =>
    rows.map((r, i) => ({
      id: `a${i}`,
      name: `Compte ${i}`,
      institution: 'Banque',
      type: r.type,
      ownedAmount: r.owned,
      parentalCapital: r.parental,
      totalAmount: Math.round((r.owned + r.parental) * 100) / 100,
      interestRate: r.rate,
      movements: [],
    })),
  );
// Dates de l'année 2026 hors 1er janvier : toutes comptent les intérêts de 2026.
const day = fc.integer({ min: 31, max: 363 });

describe("retrait en janvier ou plus tard : les intérêts de l'année écoulée sont acquis", () => {
  const livret = (over: Partial<SavingsAccount> = {}): SavingsAccount => ({
    id: 'la',
    name: 'Livret A',
    institution: 'Banque',
    type: AccountType.LIVRET_A,
    ownedAmount: 5000,
    parentalCapital: 10000,
    totalAmount: 15000,
    interestRate: 2.4,
    movements: [],
    ...over,
  });
  const offered = (date: string, a = livret()) =>
    computeRestitutionPlan([a], date, DEFAULT_FISCAL_CONFIG).interests.map(i => ({
      year: i.year,
      amount: Math.round(i.amount * 100) / 100,
    }));

  it("1er, 2, 4, 16 janvier et 3 mars 2027 : toute l'année 2026, plus 2027 jusqu'au retrait", () => {
    for (const date of ['2027-01-01', '2027-01-02', '2027-01-04', '2027-01-15'])
      expect(offered(date)).toEqual([{ year: 2026, amount: 240 }]);
    expect(offered('2027-01-16')).toEqual([
      { year: 2026, amount: 240 },
      { year: 2027, amount: 10 },
    ]);
    expect(offered('2027-03-03')).toEqual([
      { year: 2026, amount: 240 },
      { year: 2027, amount: 40 },
    ]);
  });

  it("aucun conseil d'attendre un 1er janvier lointain ; le prochain, tout proche, reste conseillé", () => {
    for (const date of ['2027-01-01', '2027-01-02', '2027-01-16', '2027-03-03', '2027-07-01']) {
      const plan = computeRestitutionPlan([livret()], date, DEFAULT_FISCAL_CONFIG);
      expect(plan.bestDate).toBeUndefined();
      expect(plan.totalLost).toBe(0);
    }
    const early = computeRestitutionPlan([livret()], '2026-12-31', DEFAULT_FISCAL_CONFIG);
    expect(early.bestDate).toBe('2027-01-01');
    expect(early.totalLost).toBeCloseTo(10, 6);
    expect(suggestedRestitutionDate(new Date(2026, 11, 24))).toBe('2027-01-01');
    for (const d of [new Date(2027, 0, 1), new Date(2027, 0, 2), new Date(2027, 5, 30)])
      expect(suggestedRestitutionDate(d)).toBeUndefined();
  });

  it("une année où l'app ne suivait pas encore le compte n'est pas inventée", () => {
    const recent = livret({
      movements: [{ id: 'i', date: '2026-03-10', amount: 5000, label: 'Solde initial', type: 'IN', tag: 'initial' }],
    });
    expect(offered('2026-12-31', recent).map(i => i.year)).toEqual([2026]);
  });

  it('au hasard : les intérêts de 2026 sont les mêmes quelle que soit la date de 2027', () => {
    fc.assert(
      fc.property(accounts, fc.integer({ min: 366, max: 700 }), (accs, d) => {
        const y2026 = (date: string) =>
          computeRestitutionPlan(accs, date, DEFAULT_FISCAL_CONFIG).interests.find(i => i.year === 2026)?.amount ?? 0;
        expect(y2026(iso(d))).toBeCloseTo(y2026('2027-01-01'), 6);
      }),
      RUNS,
    );
  });
});

describe('restitution aux parents : propriétés', () => {
  it('rien de négatif ni de NaN, total = somme exacte des capitaux parentaux', () => {
    fc.assert(
      fc.property(accounts, day, (accs, d) => {
        const plan = computeRestitutionPlan(accs, iso(d), DEFAULT_FISCAL_CONFIG);
        for (const r of plan.rows) {
          for (const v of [r.amount, r.interest, r.lostVsBest]) {
            expect(Number.isFinite(v)).toBe(true);
            expect(v).toBeGreaterThanOrEqual(0);
          }
        }
        const toCents = (n: number) => Math.round(n * 100);
        expect(toCents(plan.total)).toBe(accs.reduce((s, a) => s + toCents(a.parentalCapital), 0));
        expect(plan.totalInterest).toBeCloseTo(
          plan.rows.reduce((s, r) => s + r.interest, 0),
          6,
        );
      }),
      RUNS,
    );
  });

  it("attendre ne fait jamais gagner moins d'intérêts ni en perdre davantage", () => {
    fc.assert(
      fc.property(accounts, day, day, (accs, a, b) => {
        const [early, late] = a <= b ? [a, b] : [b, a];
        const first = computeRestitutionPlan(accs, iso(early), DEFAULT_FISCAL_CONFIG);
        const second = computeRestitutionPlan(accs, iso(late), DEFAULT_FISCAL_CONFIG);
        expect(second.totalInterest).toBeGreaterThanOrEqual(first.totalInterest - 1e-9);
        // Comptés seulement quand le 1er janvier est proche (bestDate) : loin de lui, rien n'est « perdu ».
        if (first.bestDate) expect(second.totalLost).toBeLessThanOrEqual(first.totalLost + 1e-9);
        else expect(first.totalLost).toBe(0);
      }),
      RUNS,
    );
  });

  it('après la restitution : plus rien aux parents, votre part intacte, mouvement exact', () => {
    fc.assert(
      fc.property(accounts, day, (accs, d) => {
        const copy = JSON.parse(JSON.stringify(accs)) as SavingsAccount[];
        const after = accountsAfterRestitution(accs, iso(d));
        expect(accs).toEqual(copy); // jamais modifié en place
        after.forEach((a, i) => {
          expect(a.parentalCapital).toBe(0);
          expect(a.ownedAmount).toBe(accs[i].ownedAmount);
          expect(a.totalAmount).toBe(Math.round(accs[i].ownedAmount * 100) / 100);
          if (accs[i].parentalCapital > 0) {
            const out = a.movements.at(-1)!;
            expect(out).toMatchObject({
              type: 'OUT',
              kind: 'parental',
              tag: 'restitution',
              date: iso(d),
              amount: Math.round(accs[i].parentalCapital * 100) / 100,
            });
          } else {
            expect(a.movements).toEqual(accs[i].movements);
          }
        });
      }),
      RUNS,
    );
  });
});
