// Prélèvements connus tombés entre l'arrivée de la paie et le solde lu. Ils ont déjà baissé ce
// solde, et le plan de la paie les compte dans ses virements fixes : sans les rendre à « ce qui
// restait avant la paie », ils seraient retirés deux fois de l'argent à répartir.
import type { GlobalAppData } from '../types';
import { formatISODay, parseISODate } from './dates';
import { lastPaymentDate, nextSubscriptionDate, subscriptionsAsExpenses } from './finance';
import { allLoanPayments, loanChargeOf } from './loan';
import { debitsAccount } from './lowPoint';
import { type Cents, ZERO, fromCents, plus, smallest, toCents } from './cents';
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
  let total = ZERO;
  const labels: string[] = [];
  const add = (label: string, debited: Cents, planned: Cents) => {
    const back = smallest(debited, planned);
    if (back > ZERO) {
      total = plus(total, back);
      labels.push(label);
    }
  };
  for (const s of data.subscriptions ?? []) {
    if (!debitsAccount(s.debitAccount ?? '', account)) continue;
    const planned = toCents(subscriptionsAsExpenses([s], start)[0]?.amount ?? 0);
    const last = lastPaymentDate(s);
    let debited = ZERO;
    for (
      let d = nextSubscriptionDate(s, start);
      d && formatISODay(d) <= to && (!last || d <= last) && debited < planned;
    ) {
      debited = plus(debited, toCents(s.amount));
      d = nextSubscriptionDate(s, new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1));
    }
    add(s.name, debited, planned);
  }
  if (data.loan) {
    const paid = plus(
      ...allLoanPayments(data.loan)
        .filter(p => p.by === 'pay' && p.date >= from && p.date <= to)
        .map(p => toCents(p.amount)),
    );
    add(
      'Prêt étudiant',
      paid,
      toCents(
        loanChargeOf(data.loan, savingsMonth, {
          paydayDay: data.config?.paydayDay,
          payslips: data.payslips,
          pays: data.pays,
        }),
      ),
    );
  }
  return { total: fromCents(total), labels };
};
