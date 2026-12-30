// Solde le plus bas avant la paie : le dernier solde noté du compte courant, moins ce qui est
// déjà prévu d'ici la prochaine paie (abonnements prélevés dessus, virements de la paie pas
// encore faits, versements automatiques). Les achats par carte ne sont pas connus : c'est le
// mieux qui puisse arriver, et l'écran le dit. Fonction pure, partagée avec le serveur.
import { type GlobalAppData, type SavingsAccount } from '../types';
import { MS_PER_DAY, daysBetween, formatISODay, parseISODate } from './dates';
import { isPayTodoLine, isSubscriptionRunning, lastPaymentDate, nextSubscriptionDate } from './finance';
import { CURRENT_ACCOUNT_FRESH_DAYS, lastBalanceCheck } from './freshness';
import { round2 } from './money';
import { currentSavingsMonth } from './payCalendar';
import { payAccountOf } from './payDistribution';
import { liveDone } from './payRecords';
import { allLoanPayments } from './loan';

export interface LowPointLine { date: string; label: string; amount: number }
export interface LowPoint {
  account: SavingsAccount;
  /** Dernier solde noté, son jour et son âge. */
  balance: number;
  checkedOn: string;
  ageDays: number;
  /** Solde trop ancien : le calcul n'est pas montré, on demande le solde. */
  stale: boolean;
  low: number;
  lowOn: string;
  payOn: string;
  daysBeforePay: number;
  /** Ce qui est compté, dans l'ordre des dates (sorties en négatif). */
  lines: LowPointLine[];
  /** Abonnements prélevés sur un autre compte : pas comptés. */
  elsewhere: string[];
}

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const ANY_CARD = /^(cb|carte|carte bancaire|ma carte|prelevement)$/;

/** « Compte prélevé » est un texte libre : vide, « carte », ou qui nomme ce compte ou sa banque. */
export const debitsAccount = (text: string, account: Pick<SavingsAccount, 'name' | 'institution'>): boolean => {
  const t = plain(text);
  if (!t || ANY_CARD.test(t)) return true;
  return [account.name, account.institution].map(plain).some(n => n.length >= 2 && (` ${t} `.includes(` ${n} `) || ` ${n} `.includes(` ${t} `)));
};

const nextDay = (iso: string) => formatISODay(new Date(parseISODate(iso).getTime() + MS_PER_DAY * 1.5));

type LowPointData = Pick<GlobalAppData, 'accounts' | 'config' | 'subscriptions' | 'recurringMovements' | 'pays' | 'payslips' | 'loan'>;

/** `null` : pas de compte courant, pas de solde noté, ou jour de paie inconnu. */
export const computeLowPoint = (data: LowPointData, today: string): LowPoint | null => {
  const account = payAccountOf(data);
  const checkedOn = account && lastBalanceCheck(account, today);
  if (!account || !checkedOn) return null;
  const period = currentSavingsMonth({ paydayDay: data.config?.paydayDay, payslips: data.payslips, pays: data.pays }, today);
  if (period.source === 'calendar' || period.end <= today) return null;

  // Un prélèvement du jour même du constat est réputé déjà dans le solde.
  const from = nextDay(checkedOn);
  const lines: LowPointLine[] = [];
  const add = (date: string, label: string, amount: number) => { if (date >= from && date < period.end && Math.abs(amount) >= 0.005) lines.push({ date, label, amount: round2(amount) }); };

  const elsewhere: string[] = [];
  for (const s of data.subscriptions ?? []) {
    if (!s.anchorDate || !isSubscriptionRunning(s, parseISODate(from))) continue;
    const last = lastPaymentDate(s);
    for (let d = nextSubscriptionDate(s, parseISODate(from)), n = 0; formatISODay(d) < period.end && (!last || d <= last) && n < 60; n++) {
      if (!debitsAccount(s.debitAccount ?? '', account)) { elsewhere.push(s.name); break; }
      add(formatISODay(d), s.name, -s.amount);
      d = nextSubscriptionDate(s, new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1));
    }
  }

  // Versement automatique vers un autre compte : il part du compte courant.
  for (const r of data.recurringMovements ?? []) {
    if (!r.active || !(data.accounts ?? []).some(a => a.id === r.accountId)) continue;
    const own = r.accountId === account.id;
    if (!own && r.type === 'OUT') continue;
    for (let k = 0; k < 3; k++) {
      const start = parseISODate(from);
      const y = start.getFullYear(), m = start.getMonth() + k;
      const day = Math.min(Math.max(1, Math.round(r.dayOfMonth)), new Date(y, m + 1, 0).getDate());
      add(formatISODay(new Date(y, m, day)), r.label, own && r.type === 'IN' ? r.amount : -r.amount);
    }
  }

  // Prêt étudiant : prélevé ici. Vos parents virent leur mensualité sur ce même compte : elle n'y change
  // rien. Avec la réserve, le virement reste à faire : le compte est montré sans lui.
  for (const p of data.loan ? allLoanPayments(data.loan) : []) if (p.by !== 'parents') add(p.date, 'Prêt étudiant', -p.amount);

  // Virements de la paie déclarée pas encore faits. La ligne des abonnements est déjà comptée ci-dessus.
  const pay = period.payId ? (data.pays ?? []).find(p => p.id === period.payId) : undefined;
  if (pay) {
    const done = liveDone(pay.done, data.accounts ?? []);
    const when = today > from ? today : from;
    for (const l of pay.lines) if (isPayTodoLine(l) && l.key !== 't:subscriptions' && l.amount > 0 && !done[l.key]) add(when, l.label, -l.amount);
  }

  lines.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.amount - b.amount));
  const balance = round2(account.totalAmount);
  let running = balance, low = balance, lowOn = checkedOn;
  for (const l of lines) {
    running = round2(running + l.amount);
    if (running < low) { low = running; lowOn = l.date; }
  }
  const ageDays = daysBetween(parseISODate(checkedOn), parseISODate(today));
  return {
    account, balance, checkedOn, ageDays, stale: ageDays > CURRENT_ACCOUNT_FRESH_DAYS || checkedOn < period.start,
    low, lowOn, payOn: period.end, daysBeforePay: daysBetween(parseISODate(lowOn), parseISODate(period.end)), lines, elsewhere,
  };
};

/** Plancher choisi (« Me prévenir sous ») ; absent : 0 €, le découvert. */
export const lowPointFloor = (config: GlobalAppData['config'] | undefined): number => {
  const v = config?.lowPointFloor;
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;
};
