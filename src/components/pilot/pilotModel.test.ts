// Calculs de l'écran Pilotage : salaire affiché, virements fixes, livrets, charges et résumés.
import { describe, expect, it } from 'vitest';
import { DEFAULT_FISCAL_CONFIG, DEFAULT_WORK_BENEFITS } from '../../constants';
import { computeIncome } from '../../lib/finance';
import { makeAccount, makePayslip } from '../../test/factories';
import { AccountType } from '../../types';
import {
  annualFromGross,
  annualFromGrossMonth,
  annualFromNet,
  bookletStatsOf,
  duplicateExpenseIds,
  expenseProblem,
  incomeDisplay,
  incomeSummaryOf,
  payLabelOf,
  savingsSummaryOf,
  showEUR,
  shownRate,
  shownTarget,
  usualPayBudget,
  wholeEuros,
  withSavedExpense,
} from './pilotModel';

const nb = (s: string) => s.replace(/\s/g, ' ');
const auto = computeIncome(
  { grossAnnual: 36000, extraMonthlyIncome: 0, taxRateManual: 0 },
  DEFAULT_FISCAL_CONFIG,
  DEFAULT_WORK_BENEFITS,
  2026,
);
const TODAY = new Date(2026, 11, 31);

describe('salaire affiché', () => {
  it('sans fiche : la formule', () => {
    expect(incomeDisplay(undefined, auto)).toMatchObject({
      isReal: false,
      grossMonth: 3000,
      effectiveSuperNet: auto.superNet,
      autoRate: auto.autoRate,
    });
  });

  it('avec une fiche : ses montants, et le taux rapporté au net imposable', () => {
    const slip = makePayslip('2026-12');
    const extracted = { ...slip.extracted, netAmount: 2000, netTaxable: 2500, incomeTaxWithheld: 100 };
    expect(incomeDisplay({ ...slip, extracted }, auto)).toMatchObject({
      isReal: true,
      netBeforeTax: 2000,
      autoRate: 4,
    });
    const bare = { ...slip.extracted, incomeTaxWithheld: undefined };
    expect(incomeDisplay({ ...slip, extracted: bare }, auto).autoRate).toBeUndefined();
  });

  it('brut saisi jamais négatif, champs arrondis', () => {
    expect(annualFromGross(-1)).toBe(0);
    expect(annualFromGross(40000)).toBe(40000);
    expect(annualFromGrossMonth(0)).toBe(0);
    expect(annualFromGrossMonth(2500)).toBe(30000);
    expect(annualFromNet(2400, { navigoGain: 40 }, 60, 0.2)).toBe(annualFromNet(2300, { navigoGain: 0 }, 0, 0.2));
    expect(wholeEuros(1234.5)).toBe(1235);
    expect(shownTarget(-10)).toBe(0);
    expect(shownTarget(10)).toBe(10);
    expect(shownRate(4.25)).toBe(4.3);
    expect(showEUR(undefined)).toBe('—');
    expect(nb(showEUR(0))).toMatch(/^0/);
  });
});

describe('virements fixes', () => {
  const base = {
    pay: 2000,
    expenses: [{ id: 'e', name: 'Loyer', amount: 750 }],
    subscriptions: [],
    subscriptionCharges: [{ id: 's', name: 'Netflix', amount: 40 }],
    leisureBudget: 250,
    projectSavings: 100,
    paydayAmount: undefined,
    loanCharge: undefined,
    today: TODAY,
  };

  it('charges et prêt additionnés, total des abonnements à part', () => {
    const budget = usualPayBudget({ ...base, loanCharge: 310 });
    expect(budget.totalFixed).toBe(1060);
    expect(budget.subscriptionsFixed).toBe(40);
    expect(budget.allocation.computedTarget).toBe(590);
  });

  it('rien à payer : total nul', () => {
    const budget = usualPayBudget({ ...base, expenses: [], subscriptionCharges: [] });
    expect([budget.totalFixed, budget.subscriptionsFixed]).toEqual([0, 0]);
  });

  it('repère la charge qui double un abonnement, sans tenir compte de la casse', () => {
    const expenses = [
      { id: 'a', name: ' netflix ', amount: 40 },
      { id: 'b', name: 'Loyer', amount: 750 },
    ];
    expect([...duplicateExpenseIds(expenses, base.subscriptionCharges)]).toEqual(['a']);
    expect(duplicateExpenseIds(expenses, []).size).toBe(0);
  });
});

describe('livrets', () => {
  it('parts en pourcentage, plafonnées, réglementés seulement', () => {
    const ceiling = DEFAULT_FISCAL_CONFIG.ceilings.livretA;
    const stats = bookletStatsOf(
      [
        makeAccount({ type: AccountType.LIVRET_A, totalAmount: ceiling * 2, ownedAmount: ceiling * 2 }),
        makeAccount({ id: 'cc', type: AccountType.COMPTE_COURANT }),
      ],
      DEFAULT_FISCAL_CONFIG,
      undefined,
      TODAY,
    );
    expect(stats).toHaveLength(1);
    expect(stats[0]).toMatchObject({ totalPct: 100, remainingSpace: 0, monthsToFull: null });
    expect(bookletStatsOf([], DEFAULT_FISCAL_CONFIG, undefined, TODAY)).toEqual([]);
  });
});

describe('phrases', () => {
  it('libellé de la paie et résumés', () => {
    expect(payLabelOf(false, undefined)).toBe('Paie habituelle');
    expect(payLabelOf(true, undefined)).toBe('Paie habituelle (estimation)');
    expect(payLabelOf(true, 0)).toBe('Paie habituelle (fiche de paie)');
    expect(nb(incomeSummaryOf(2000, 27))).toBe('2 000 € nets · le 27 du mois');
    expect(incomeSummaryOf(undefined, undefined)).toBe('—');
    expect(nb(savingsSummaryOf(0, false, undefined))).toBe('0 € par paie');
    expect(nb(savingsSummaryOf(500, true, 'LEP'))).toBe('500 € par paie · répartition personnalisée');
    expect(nb(savingsSummaryOf(500, false, 'LEP'))).toBe("500 € par paie · LEP d'abord");
  });
});

describe('charges saisies', () => {
  it('refuse un nom vide, une saisie illisible ou un montant nul', () => {
    expect(expenseProblem(' ', 10, undefined)?.message).toMatch(/nom/);
    expect(expenseProblem('Loyer', 10, 'abc')).toEqual({});
    expect(expenseProblem('Loyer', null, undefined)?.message).toMatch(/supérieur à 0/);
    expect(expenseProblem('Loyer', 0, undefined)?.message).toMatch(/supérieur à 0/);
    expect(expenseProblem('Loyer', 0.01, undefined)).toBeNull();
  });

  it('ajoute ou modifie la charge', () => {
    const list = [{ id: 'a', name: 'Loyer', amount: 750 }];
    expect(withSavedExpense(list, null, ' Eau ', 20, () => 'n')).toEqual([
      ...list,
      { id: 'n', name: 'Eau', amount: 20 },
    ]);
    expect(withSavedExpense(list, 'a', 'Loyer', 780, () => 'n')).toEqual([{ id: 'a', name: 'Loyer', amount: 780 }]);
  });
});
