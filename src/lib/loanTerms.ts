// Ce qu'une mensualité rembourse vraiment. Il faut le capital restant dû et le taux (fiche du prêt,
// facultatifs) : la mensualité seule ne le dit pas. Ce qui dépasse la mensualité calculée est l'assurance
// et les frais, supposés fixes. Calculs en centimes ; les intérêts d'un mois sont arrondis au centime.
import type { StudentLoan } from '../types';
import { formatEUR } from './format';
import { round2 } from './money';

const cents = (euros: number) => Math.round(round2(euros) * 100);
/** Au-delà, ce n'est plus une assurance : le capital, le taux ou le nombre de mensualités est faux. */
const MAX_COST_SHARE = 0.25;
/** Taux annuel d'un prêt, en % : au-dessus, c'est une faute de frappe. */
export const MAX_LOAN_RATE = 30;

export type LoanWithTerms = StudentLoan & { capital: number; rate: number };
/** Le capital et le taux sont notés : on peut calculer un remboursement d'avance. */
export const hasLoanTerms = (loan: StudentLoan | undefined): loan is LoanWithTerms =>
  loan?.capital !== undefined && loan.rate !== undefined;

/** Mensualité qui rembourse `capital` en `count` fois à `rate` % par an, sans assurance (centimes, non arrondie). */
const annuity = (capital: number, rate: number, count: number): number => {
  const i = rate / 1200;
  return i === 0 ? capital / count : (capital * i) / (1 - (1 + i) ** -count);
};

/** Assurance et frais compris dans une mensualité, en euros ; ou pourquoi ces chiffres ne vont pas ensemble. */
export const loanMonthlyCosts = (
  loan: Pick<LoanWithTerms, 'monthly' | 'count' | 'capital' | 'rate'>,
): { ok: true; costs: number } | { ok: false; error: string } => {
  const monthly = cents(loan.monthly);
  const expected = Math.round(annuity(cents(loan.capital), loan.rate, loan.count));
  const costs = monthly - expected;
  // Une mensualité arrondie par la banque peut être quelques centimes sous le calcul.
  if (costs < -Math.max(1, monthly * 0.005) || costs > monthly * MAX_COST_SHARE) {
    return {
      ok: false,
      error: `Avec ce capital et ce taux, une mensualité ferait ${formatEUR(expected / 100)}, pas ${formatEUR(monthly / 100)}. Vérifiez ces chiffres, ou laissez-les vides.`,
    };
  }
  return { ok: true, costs: Math.max(0, costs) / 100 };
};

/** Ce que chaque mensualité prélève et le capital juste avant (centimes), avec `repaid` remboursés avant la mensualité n° `at`. */
export const amortize = (loan: LoanWithTerms, at = -1, repaid = 0): { amount: number; before: number }[] => {
  const found = loanMonthlyCosts(loan);
  const costs = found.ok ? cents(found.costs) : 0;
  const monthly = cents(loan.monthly);
  let capital = cents(loan.capital);
  return Array.from({ length: loan.count }, (_, i) => {
    const before = capital;
    if (i === at) capital = Math.max(0, capital - repaid);
    if (capital === 0) return { amount: 0, before };
    const interest = Math.round((capital * loan.rate) / 1200);
    const due = capital + interest + costs;
    // La dernière solde le prêt, au centime.
    const amount = i === loan.count - 1 ? due : Math.min(monthly, due);
    capital -= amount - interest - costs;
    return { amount, before };
  });
};

/** Capital restant dû juste avant la mensualité n° `index` (0 = la première), en euros. */
export const loanCapitalBefore = (loan: LoanWithTerms, index: number): number => {
  const rows = amortize(loan);
  return (rows[Math.min(index, rows.length - 1)]?.before ?? 0) / 100;
};
