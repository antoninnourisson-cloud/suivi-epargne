// Solde le plus bas avant la paie : le dernier solde noté du compte courant, moins ce qui est
// déjà prévu d'ici la prochaine paie (abonnements prélevés dessus, virements de la paie pas
// encore faits, versements automatiques). Les achats par carte ne sont pas connus : c'est le
// mieux qui puisse arriver, et l'écran le dit. Fonction pure, partagée avec le serveur.
import { type GlobalAppData, type PayChecklistLine, type PayRecord, type SavingsAccount } from '../types';
import { MS_PER_DAY, daysBetween, formatISODay, parseISODate } from './dates';
import {
  isBalanceReading,
  isPayTodoLine,
  isSubscriptionRunning,
  lastPaymentDate,
  nextSubscriptionDate,
  recordedRecurring,
} from './finance';
import { CURRENT_ACCOUNT_FRESH_DAYS, lastBalanceCheck } from './freshness';
import { EPS, round2 } from './money';
import { currentSavingsMonth } from './payCalendar';
import { payAccountOf } from './payDistribution';
import { findMovement, isCurrentReadingLive, liveDone } from './payRecords';
import { allLoanPayments } from './loan';

export interface LowPointLine {
  date: string;
  label: string;
  amount: number;
  /** Virement de la paie déjà fait, ce jour-là, mais après le solde noté : il n'y est pas encore. */
  doneOn?: string;
  /** L'ordre des deux gestes reste incertain (même jour) : ce virement est peut-être déjà dans le solde. */
  unsure?: true;
}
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

const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const ANY_CARD = /^(cb|carte|carte bancaire|ma carte|prelevement)$/;

/** « Compte prélevé » est un texte libre : vide, « carte », ou qui nomme ce compte ou sa banque. */
export const debitsAccount = (text: string, account: Pick<SavingsAccount, 'name' | 'institution'>): boolean => {
  const t = plain(text);
  if (!t || ANY_CARD.test(t)) return true;
  return [account.name, account.institution]
    .map(plain)
    .some(n => n.length >= 2 && (` ${t} `.includes(` ${n} `) || ` ${n} `.includes(` ${t} `)));
};

const nextDay = (iso: string) => formatISODay(new Date(parseISODate(iso).getTime() + MS_PER_DAY * 1.5));

/**
 * Ligne cochée dont l'argent n'avait pas encore quitté le dernier solde noté ; `undefined` s'il est déjà
 * dedans. Le même jour, c'est l'ordre des gestes qui tranche : coché après le solde, le virement en est
 * retiré, mais il a pu être fait avant (`unsure`) : noter le solde de nouveau lève le doute. Coche
 * d'avant ces dates : réputée dans le solde.
 */
const leftAfterBalance = (
  accounts: SavingsAccount[],
  current: SavingsAccount,
  checkedOn: string,
  pay: PayRecord,
  line: PayChecklistLine,
  d: PayRecord['done'][string],
): { on: string; unsure?: true; movementId?: string } | undefined => {
  // « Tout est fait » a noté lui-même ce qui reste sur le compte, coches suivantes comprises.
  if (pay.currentReading?.accountId === current.id && isCurrentReadingLive(accounts, pay.currentReading))
    return undefined;
  const deposit = d.alreadyRecorded
    ? accounts
        .find(a => a.id === (d.accountId ?? line.accountId))
        ?.movements.find(
          m =>
            m.type === 'IN' && !m.kind && !m.payId && m.date >= pay.receivedOn && Math.abs(m.amount - d.amount) < EPS,
        )
    : d.movementId
      ? findMovement(accounts, d.movementId)?.movement
      : undefined;
  if (d.alreadyRecorded) {
    // Un virement enregistré depuis le compte courant en est déjà sorti ; un simple versement, non.
    if (!deposit || (deposit.linkId && current.movements.some(m => m.linkId === deposit.linkId))) return undefined;
  }
  const on = deposit?.date ?? d.on;
  if (!on || on < checkedOn) return undefined;
  // Une hausse lue sur le livret porte le jour de cette lecture : le virement a pu partir plus tôt.
  const unsure = on === checkedOn || (!!deposit && isBalanceReading(deposit));
  if (on === checkedOn && !(d.at && current.balanceNotedAt && d.at > current.balanceNotedAt)) return undefined;
  return { on, ...(unsure ? { unsure: true } : {}), ...(deposit ? { movementId: deposit.id } : {}) };
};

type LowPointData = Pick<
  GlobalAppData,
  'accounts' | 'config' | 'subscriptions' | 'recurringMovements' | 'pays' | 'payslips' | 'loan'
>;

/** `null` : pas de compte courant, pas de solde noté, ou jour de paie inconnu. */
export const computeLowPoint = (data: LowPointData, today: string): LowPoint | null => {
  const account = payAccountOf(data);
  const checkedOn = account && lastBalanceCheck(account, today);
  if (!account || !checkedOn) return null;
  const period = currentSavingsMonth(
    { paydayDay: data.config?.paydayDay, payslips: data.payslips, pays: data.pays },
    today,
  );
  if (period.source === 'calendar' || period.end <= today) return null;

  // Un prélèvement du jour même du constat est réputé déjà dans le solde.
  const from = nextDay(checkedOn);
  const lines: LowPointLine[] = [];
  const add = (
    date: string,
    label: string,
    amount: number,
    done?: Pick<LowPointLine, 'doneOn' | 'unsure'>,
  ): boolean => {
    const counted = date >= from && date < period.end && Math.abs(amount) >= EPS;
    if (counted) lines.push({ date, label, amount: round2(amount), ...done });
    return counted;
  };

  const elsewhere: string[] = [];
  for (const s of data.subscriptions ?? []) {
    if (!isSubscriptionRunning(s, parseISODate(from))) continue;
    const last = lastPaymentDate(s);
    for (
      let d = nextSubscriptionDate(s, parseISODate(from)), n = 0;
      d && formatISODay(d) < period.end && (!last || d <= last) && n < 60;
      n++
    ) {
      if (!debitsAccount(s.debitAccount ?? '', account)) {
        elsewhere.push(s.name);
        break;
      }
      add(formatISODay(d), s.name, -s.amount);
      d = nextSubscriptionDate(s, new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1));
    }
  }

  // Versement automatique vers un autre compte : il part du compte courant. Sur le compte courant
  // lui-même, une échéance déjà enregistrée est dans son solde.
  const months = [0, 1, 2].map(k => {
    const month = new Date(parseISODate(from).getFullYear(), parseISODate(from).getMonth() + k, 1);
    return { month, recorded: recordedRecurring(data.recurringMovements ?? [], data.accounts ?? [], month) };
  });
  /** Mouvements d'échéances déjà retirées ci-dessous : cochées « Déjà enregistré », elles ne partent pas deux fois. */
  const counted = new Set<string>();
  for (const r of data.recurringMovements ?? []) {
    if (!r.active || !(data.accounts ?? []).some(a => a.id === r.accountId)) continue;
    const own = r.accountId === account.id;
    if (!own && r.type === 'OUT') continue;
    for (const { month, recorded } of months) {
      if (own && recorded.has(r.id)) continue;
      const y = month.getFullYear(),
        m = month.getMonth();
      const day = Math.min(Math.max(1, Math.round(r.dayOfMonth)), new Date(y, m + 1, 0).getDate());
      const taken = add(formatISODay(new Date(y, m, day)), r.label, own && r.type === 'IN' ? r.amount : -r.amount);
      const movementId = recorded.get(r.id);
      if (taken && movementId) counted.add(movementId);
    }
  }

  // Prêt étudiant : prélevé ici. Vos parents virent leur mensualité sur ce même compte : elle n'y change
  // rien. Avec la réserve, le virement reste à faire : le compte est montré sans lui.
  for (const p of data.loan ? allLoanPayments(data.loan) : [])
    if (p.by !== 'parents') add(p.date, 'Prêt étudiant', -p.amount);

  // Virements de la paie déclarée pas encore faits, ou faits après le solde noté : dans les deux cas
  // l'argent est encore dans ce solde. La ligne des abonnements est déjà comptée ci-dessus.
  const pay = period.payId ? (data.pays ?? []).find(p => p.id === period.payId) : undefined;
  if (pay) {
    const done = liveDone(pay.done, data.accounts ?? []);
    const when = today > from ? today : from;
    for (const l of pay.lines) {
      if (!isPayTodoLine(l) || l.key === 't:subscriptions') continue;
      const d = done[l.key];
      if (!d) {
        if (l.amount > 0) add(when, l.label, -l.amount);
        continue;
      }
      const left = leftAfterBalance(data.accounts ?? [], account, checkedOn, pay, l, d);
      if (left && !(left.movementId && counted.has(left.movementId)))
        add(when, l.label, -d.amount, { doneOn: left.on, ...(left.unsure ? { unsure: true } : {}) });
    }
  }

  lines.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.amount - b.amount));
  const balance = round2(account.totalAmount);
  let running = balance,
    low = balance,
    lowOn = checkedOn;
  for (const l of lines) {
    running = round2(running + l.amount);
    if (running < low) {
      low = running;
      lowOn = l.date;
    }
  }
  const ageDays = daysBetween(parseISODate(checkedOn), parseISODate(today));
  return {
    account,
    balance,
    checkedOn,
    ageDays,
    stale: ageDays > CURRENT_ACCOUNT_FRESH_DAYS || checkedOn < period.start,
    low,
    lowOn,
    payOn: period.end,
    daysBeforePay: daysBetween(parseISODate(lowOn), parseISODate(period.end)),
    lines,
    elsewhere,
  };
};

/** Plancher choisi (« Me prévenir sous ») ; absent : 0 €, le découvert. */
export const lowPointFloor = (config: GlobalAppData['config'] | undefined): number => {
  const v = config?.lowPointFloor;
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;
};
