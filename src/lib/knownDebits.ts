// Prélèvements connus tombés entre l'arrivée de la paie et le solde lu. Ils ont déjà baissé ce
// solde, et le plan de la paie les compte dans ses virements fixes : sans les rendre à « ce qui
// restait avant la paie », ils seraient retirés deux fois de l'argent à répartir.
import type { GlobalAppData } from '../types';
import { formatISODay, parseISODate } from './dates';
import { lastPaymentDate, nextSubscriptionDate, subscriptionsAsExpenses } from './finance';
import { allLoanPayments, loanChargeOf } from './loan';
import { debitsAccount } from './lowPoint';
import { cents } from './money';
import { payAccountOf } from './payDistribution';

export interface KnownDebits {
  total: number;
  labels: string[];
}

/**
 * Du jour de la paie (`from`) au jour du solde (`to`), compris. Au plus ce que le plan de cette paie
 * compte : ni un abonnement annuel ou trimestriel (payé quand il tombe), ni une mensualité payée par
 * la réserve ou par vos parents n'y est.
 */
export const knownDebits = (
  data: Pick<GlobalAppData, 'accounts' | 'config' | 'subscriptions' | 'loan' | 'pays' | 'payslips'>,
  { from, to, savingsMonth }: { from: string; to: string; savingsMonth: string },
): KnownDebits => {
  if (to < from) return { total: 0, labels: [] };
  const account = payAccountOf(data) ?? { name: '', institution: '' };
  const start = parseISODate(from);
  let total = 0;
  const labels: string[] = [];
  const add = (label: string, debited: number, planned: number) => {
    const back = Math.min(debited, planned);
    if (back > 0) {
      total += back;
      labels.push(label);
    }
  };
  for (const s of data.subscriptions ?? []) {
    if (!debitsAccount(s.debitAccount ?? '', account)) continue;
    const planned = subscriptionsAsExpenses([s], start)[0]?.amount ?? 0;
    const last = lastPaymentDate(s);
    let debited = 0;
    for (
      let d = nextSubscriptionDate(s, start);
      d && formatISODay(d) <= to && (!last || d <= last) && debited < cents(planned);
    ) {
      debited += cents(s.amount);
      d = nextSubscriptionDate(s, new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1));
    }
    add(s.name, debited, cents(planned));
  }
  if (data.loan) {
    const paid = allLoanPayments(data.loan)
      .filter(p => p.by === 'pay' && p.date >= from && p.date <= to)
      .reduce((sum, p) => sum + cents(p.amount), 0);
    add(
      'Prêt étudiant',
      paid,
      cents(
        loanChargeOf(data.loan, savingsMonth, {
          paydayDay: data.config?.paydayDay,
          payslips: data.payslips,
          pays: data.pays,
        }),
      ),
    );
  }
  return { total: total / 100, labels };
};
