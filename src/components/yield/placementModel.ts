// Calculs des placements de « Rendement » : performance mesurée et plus-values latentes.
import type { FiscalConfig, SavingsAccount } from '../../types';
import { computeWithdrawalTax, depositRoom, tracksDeposits, PEA_DEPOSIT_CEILING } from '../../lib/finance';
import { accountPerformance, livretAOverPeriod } from '../../lib/performance';

// Comparaison au Livret A sur la même période que chaque mesure (taux datés du Livret A).
export const buildPerformanceRows = (accounts: SavingsAccount[], today: Date) =>
  accounts
    .filter(a => tracksDeposits(a.type) && a.totalAmount > 0)
    .map(a => {
      const perf = accountPerformance(a, today);
      return { account: a, perf, livretA: perf ? livretAOverPeriod(perf, accounts, today) : null };
    });

export type PerfRow = ReturnType<typeof buildPerformanceRows>[number];

// Impôt si l'on retirait TOUT le compte aujourd'hui : c'est la plus-value entière qui est
// imposée (versements rendus sans impôt), selon l'ancienneté du compte.
export const buildLatentRows = (
  accounts: SavingsAccount[],
  fiscalConfig: FiscalConfig,
  cryptoSold: number,
  today: Date,
) =>
  accounts
    .filter(a => tracksDeposits(a.type) && a.totalAmount > 0 && a.totalDeposits !== undefined)
    .map(a => {
      const tax = computeWithdrawalTax(a, a.totalAmount, fiscalConfig, today, {
        cryptoDisposalsThisYear: cryptoSold,
      });
      const gain = a.totalAmount - (a.totalDeposits || 0);
      return {
        account: a,
        gain,
        tax,
        netGain: gain - tax.socialCharges - tax.incomeTax,
        totalTax: tax.socialCharges + tax.incomeTax,
      };
    });

export type LatentRow = ReturnType<typeof buildLatentRows>[number];

/** Placements dont les versements cumulés restent à renseigner. */
export const accountsMissingDeposits = (accounts: SavingsAccount[]) =>
  accounts.filter(a => tracksDeposits(a.type) && a.totalAmount > 0 && a.totalDeposits === undefined);

/** Versements encore possibles sur un PEA, signalés sous 10 % du plafond. */
export const peaRoom = (account: SavingsAccount, fiscalConfig: FiscalConfig) => {
  const room = depositRoom(account, fiscalConfig);
  return { room, low: room <= PEA_DEPOSIT_CEILING * 0.1 };
};
