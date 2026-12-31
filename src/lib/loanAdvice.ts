// Prêt étudiant, la prochaine mensualité à votre charge : avec la paie, ou avec la réserve ? La paie
// d'abord (elle arrive sur le compte prélevé, et le même montant de la réserve devient votre épargne) ;
// la réserve quand la paie ne suffit pas sans rogner sur le reste. Même règle de répartition que « Ma
// paie » (lib/payDistribution).
import type { GlobalAppData } from '../types';
import { daysBetween, parseISODate } from './dates';
import { elideDe, formatEUR, formatMonth, frenchDay } from './format';
import type { LoanPayment } from '../types';
import { allLoanPayments, loanHandover, loanPayMonth, loanStatus, reservableOf, withLoanPayer } from './loan';
import { round2, sumEuros } from './money';
import { payBalanceBefore, recommendPayDistribution, usualPayDistribution } from './payDistribution';
import { savingsMonthOfPay } from './payCalendar';
import { liveDone, payCalendarOf } from './payRecords';

export interface LoanAdvice {
  payment: LoanPayment;
  /** Mois du prélèvement, 'AAAA-MM' (la paie qui le couvre peut ouvrir un autre mois d'épargne). */
  month: string;
  /** La réserve suffit pour cette mensualité. */
  canReserve: boolean;
  /** Conseil du mois ; absent sans paie connue. */
  advised?: 'pay' | 'reserve';
  text: string;
}

/** `null` : la prochaine mensualité n'est pas à votre charge, ou il n'y en a plus. */
export const loanAdvice = (data: GlobalAppData, today: string): LoanAdvice | null => {
  const loan = data.loan;
  const status = loan && loanStatus(loan, today, reservableOf(data.accounts ?? []));
  const payment = status?.ahead[0];
  if (!loan || !status || !payment || payment.by === 'parents') return null;
  const month = payment.date.slice(0, 7);
  const canReserve = status.reserved >= status.monthly;
  const base = { payment, month, canReserve };

  if (payment.by === 'reserve' && !canReserve) {
    return {
      ...base,
      advised: 'pay',
      text: 'Votre épargne ne couvre plus cette mensualité : choisissez « Avec ma paie ».',
    };
  }

  // Ce que donnerait la paie qui couvre ce prélèvement si elle payait la mensualité.
  const savingsMonth = loanPayMonth(payment.date, payCalendarOf(data));
  const withPay = { ...data, loan: withLoanPayer(loan, month, 'pay') };
  const pay = (data.pays ?? []).find(p => p.kind !== 'extra' && savingsMonthOfPay(p) === savingsMonth);
  const usual = usualPayDistribution(withPay, parseISODate(today));
  const plan = pay
    ? recommendPayDistribution(withPay, {
        amount: pay.amount,
        bonus: pay.bonus,
        toSave: pay.toSave,
        before: payBalanceBefore(pay),
        receivedOn: pay.receivedOn,
        savingsMonth,
      })
    : recommendPayDistribution(withPay, { amount: usual.expectedPay, receivedOn: today, savingsMonth });
  if (!(plan.allocation.received > 0)) {
    return {
      ...base,
      text: canReserve
        ? 'Payée avec votre paie, elle libère le même montant de la réserve : il devient votre épargne.'
        : '',
    };
  }

  // L'épargne est déjà partie sans compter la mensualité : la reprendre dans la réserve la compense.
  const placed = sumEuros(
    Object.entries(pay ? liveDone(pay.done, data.accounts ?? []) : {})
      .filter(([key]) => key.startsWith('s:'))
      .map(([, d]) => d.amount),
  );
  if (canReserve && placed >= plan.toSave + 1) {
    return {
      ...base,
      advised: 'reserve',
      text: `Vous avez déjà placé ${formatEUR(placed)} avec cette paie : prenez la mensualité dans la réserve.`,
    };
  }

  // Serré : une fois tout payé, il ne resterait pas de quoi tenir le plaisir, les projets et le montant
  // fixe d'épargne prévus. L'épargne calculée, elle, peut baisser : la réserve libère autant.
  const { available, fixed, plannedProjects, startBalance, fixedSavings = 0 } = plan.allocation;
  const short = round2(sumEuros([fixed, plannedProjects, startBalance, fixedSavings]) - available);
  if (short >= 1) {
    const why = `Avec la paie ${pay ? 'reçue' : 'habituelle'}, il manquerait ${formatEUR(short)} à votre plan du mois.`;
    return canReserve
      ? { ...base, advised: 'reserve', text: `Mois serré : prenez-la dans la réserve. ${why}` }
      : {
          ...base,
          advised: 'pay',
          text: `Mois serré. ${why} ${status.reserved > 0 ? `La réserve (${formatEUR(status.reserved)}) ne couvre pas une mensualité entière.` : ''}`.trim(),
        };
  }
  const freed = Math.min(status.monthly, status.reserved);
  return {
    ...base,
    advised: 'pay',
    text: `Votre paie peut la payer : il reste ${formatEUR(plan.toSave)} à épargner${freed > 0 ? `, et ${formatEUR(freed)} de la réserve deviennent votre épargne` : ''}.`,
  };
};

/** Le geste à faire quand la réserve paie : la banque prélève le compte courant. */
export const reserveTransferText = (p: LoanPayment): string =>
  `Avant le ${frenchDay(parseISODate(p.date))}, virez ${formatEUR(p.amount)} de votre réserve vers votre compte courant.`;

/** `before` : date à partir de laquelle il ne sert plus (absente : il reste vrai). Le texte porte des dates, jamais « aujourd'hui » : un téléphone éteint le reçoit plus tard. */
export interface LoanReminder {
  key: string;
  title: string;
  body: string;
  before?: string;
}

/**
 * Rappels du serveur : le relais avec vos parents (une semaine avant), le virement à faire depuis la
 * réserve (trois jours avant) et la dernière mensualité (le jour même). Rien quand la paie s'en charge.
 * `late` : jours de rattrapage si l'envoi du jour a manqué ; la clé garantit un seul envoi.
 */
export const loanReminders = (
  data: Pick<GlobalAppData, 'loan' | 'accounts'>,
  today: string,
  late = 0,
): LoanReminder[] => {
  if (!data.loan) return [];
  const { ahead, reserved, monthly } = loanStatus(data.loan, today, reservableOf(data.accounts));
  const out: LoanReminder[] = [];
  const mine = ahead.find(p => p.by !== 'parents');
  const relay = loanHandover(data.loan, today);
  const last = allLoanPayments(data.loan).at(-1);
  const sinceLast = last ? daysBetween(parseISODate(last.date), parseISODate(today)) : -1;
  const within = (iso: string, days: number) => {
    const d = daysBetween(parseISODate(today), parseISODate(iso));
    return d <= days && d >= Math.max(0, days - 1 - late);
  };
  if (relay && within(relay.date, 7))
    out.push({
      key: `loan-relay:${relay.date}`,
      before: relay.date,
      title: 'Prêt étudiant : vous prenez le relais',
      body: `${formatEUR(relay.amount)} seront prélevés le ${frenchDay(parseISODate(relay.date))} sur votre compte courant : ${reserved >= monthly ? "avec votre paie ou avec la réserve, l'app vous conseille" : 'votre paie doit les couvrir'}.`,
    });
  if (mine?.by === 'reserve' && reserved >= monthly && within(mine.date, 3))
    out.push({
      key: `loan-reserve:${mine.date}`,
      before: mine.date,
      title: 'Prêt étudiant : virement à faire',
      body: reserveTransferText(mine),
    });
  if (last && sinceLast >= 0 && sinceLast <= late)
    out.push({
      key: `loan-end:${last.date}`,
      title: 'Prêt étudiant : dernière mensualité',
      body: `${formatEUR(last.amount)} prélevés le ${frenchDay(parseISODate(last.date))}, puis plus rien : votre prêt est remboursé.`,
    });
  return out;
};

/** « de mars », ou « de mars 2028 » une autre année. */
export const loanMonthLabel = (month: string, today: string): string =>
  elideDe(formatMonth(month, month.slice(0, 4) !== today.slice(0, 4)));
