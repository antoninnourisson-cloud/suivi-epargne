import { describe, expect, it } from 'vitest';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { AccountType, type PayslipRecord, type SavingsAccount } from '../types';
import { buildHomeTodos } from './home';
import { occasionalTodos, RIGHTS_SIMULATOR_URL } from './occasionalTodos';

const nb = (s?: string) => s?.replace(/\s/g, ' ');
const account = (type: AccountType, ownedAmount: number, extra: Partial<SavingsAccount> = {}) =>
  ({
    id: type,
    name: type,
    institution: 'B',
    type,
    totalAmount: ownedAmount,
    ownedAmount,
    parentalCapital: 0,
    interestRate: 1,
    movements: [],
    ...extra,
  }) as unknown as SavingsAccount;
const slips = (withheld: number, months = 4): PayslipRecord[] =>
  Array.from({ length: months }, (_, k) => {
    const period = `2027-0${k + 1}`;
    return {
      id: period,
      fileId: '',
      fileName: '',
      addedAt: `${period}-28`,
      reviewed: true,
      extracted: { period, netTaxable: 2200, incomeTaxWithheld: withheld },
    };
  });
const data = (over: Partial<Parameters<typeof occasionalTodos>[0]> = {}) => ({
  accounts: [],
  payslips: [],
  donations: [],
  fiscalConfig: DEFAULT_FISCAL_CONFIG,
  ...over,
});
const APRIL = new Date(2027, 3, 20),
  JULY = new Date(2027, 6, 10),
  OCTOBER = new Date(2027, 9, 5);

describe('tâches rares', () => {
  it('impôt à la source : au printemps et à l’automne, quand l’écart compte', () => {
    const [t] = occasionalTodos(data({ payslips: slips(0) }), APRIL);
    expect(t).toMatchObject({
      key: 'withholding-2027-spring',
      snoozeUntil: '2027-06-01',
      primary: { action: { type: 'show-withholding' } },
    });
    expect(nb(t.text)).toMatch(
      /^Impôt à la source : il manquera environ [\d ]+ €, à payer à partir de septembre 2028\.$/,
    );
    expect(t.detail).toMatch(/4 fiches de paie.*augmenter votre taux/);
    const [autumn] = occasionalTodos(data({ payslips: slips(300) }), OCTOBER);
    expect(autumn).toMatchObject({ key: 'withholding-2027-autumn', snoozeUntil: '2027-12-01' });
    expect(nb(autumn.text)).toMatch(/de trop retenus, rendus à l'été 2028\.$/);
    expect(autumn.detail).toMatch(/Le taux de 2028 s'ajuste sur impots\.gouv\.fr à partir de fin novembre/);
    expect(occasionalTodos(data({ payslips: slips(300) }), APRIL)[0].detail).toMatch(/un taux plus bas/);
    expect(occasionalTodos(data({ payslips: slips(0) }), JULY)).toEqual([]);
    expect(occasionalTodos(data({ payslips: slips(0, 2) }), APRIL)).toEqual([]);
  });

  it('dates du PEA et de l’assurance vie : livrets bien remplis, plus d’argent des parents, une seule fois', () => {
    const full = account(AccountType.LIVRET_A, 20000);
    const [t] = occasionalTodos(data({ accounts: [full] }), JULY);
    expect(t).toMatchObject({ key: 'early-dates', snoozeUntil: '2028-07-10' });
    expect(t.detail).toMatch(/^Un PEA.*juillet 2032 ; une assurance vie.*juillet 2035\./);
    expect(t.detail).toContain('pas un conseil');
    const withAv = occasionalTodos(data({ accounts: [full, account(AccountType.ASSURANCE_VIE, 100)] }), JULY)[0];
    expect(withAv.text).toContain('un PEA compte');
    expect(withAv.detail).not.toContain('assurance vie');
    expect(occasionalTodos(data({ accounts: [full, account(AccountType.PEA, 1)] }), JULY)[0].text).toContain(
      'une assurance vie compte',
    );
    for (const accounts of [
      [full, account(AccountType.ASSURANCE_VIE, 100), account(AccountType.PEA, 1)],
      [account(AccountType.LIVRET_A, 5000)],
      [account(AccountType.LIVRET_A, 20000, { parentalCapital: 100 })],
      [],
    ])
      expect(occasionalTodos(data({ accounts }), JULY)).toEqual([]);
  });

  it('aides : en octobre seulement, vers le simulateur officiel', () => {
    const [t] = occasionalTodos(data(), OCTOBER);
    expect(t).toMatchObject({
      key: 'rights-2027',
      snoozeUntil: '2027-11-01',
      primary: { action: { type: 'open-url', url: RIGHTS_SIMULATOR_URL } },
    });
    expect(new URL(RIGHTS_SIMULATOR_URL).hostname).toMatch(/\.gouv\.fr$/);
    expect(occasionalTodos(data(), APRIL)).toEqual([]);
  });

  it('elles rejoignent la liste « À faire » de l’Accueil', () => {
    const [t] = occasionalTodos(data(), OCTOBER);
    const list = buildHomeTodos({
      now: OCTOBER,
      accounts: [],
      fiscalConfig: DEFAULT_FISCAL_CONFIG,
      daysSinceUpdate: null,
      dueRecurring: [],
      lepTimeline: null,
      staleRates: null,
      dismissedRateRevision: null,
      ratesEditorOpen: false,
      parentalYearEnd: null,
      inactiveEmpty: [],
      fiscalReview: {} as never,
      taxReturnAlert: null,
      taxReturnFiled: null,
      payRaise: null,
      avRatesDue: [],
      ceilingAlerts: [],
      alerts: [],
      emergency: null,
      occasional: [t],
      can: {
        navigate: true,
        recordRecurring: true,
        deleteAccount: true,
        updateFiscalConfig: true,
        updateAccounts: true,
        openSettings: true,
        acceptPayRaise: true,
        dismissPayRaise: true,
        exportData: true,
      },
    });
    expect(list).toContain(t);
  });
});
