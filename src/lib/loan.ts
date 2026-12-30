// Prêt étudiant : l'échéancier part du prochain prélèvement et du nombre de mensualités qui restent,
// puis avance tout seul avec le calendrier. Les premières peuvent être payées par vos parents. Une
// part de votre épargne peut être réservée aux vôtres : elle reste votre argent, sur vos comptes, et
// rien ici ne change un solde. Calculs en centimes entiers.
import { AccountType, type LoanPayer, type LoanPayment, type SavingsAccount, type StudentLoan } from '../types';
import { parseISODate } from './dates';
import { formatEUR, formatMonth } from './format';
import { round2, sumEuros } from './money';
import { currentSavingsMonth, shiftMonth, type PayCalendarData } from './payCalendar';
import { sameContent } from './sameContent';
import { isISODay } from './statementDates';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const cents = (euros: number) => Math.round(round2(euros) * 100);
/** Quarante ans de mensualités : au-delà, c'est une faute de frappe. */
export const MAX_PAYMENTS = 480;

const isCount = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const isMoney = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const PAYERS: readonly LoanPayer[] = ['parents', 'pay', 'reserve'];

/** Mensualités passées lisibles, dans l'ordre, une par jour. */
const sanitizePast = (raw: unknown, before: string): LoanPayment[] => {
  if (!Array.isArray(raw)) return [];
  const byDate = new Map<string, LoanPayment>();
  for (const p of raw) {
    const by = isObj(p) ? PAYERS.find(x => x === p.by) : undefined;
    if (!isObj(p) || !by || !isISODay(p.date) || p.date >= before || !isMoney(p.amount) || cents(p.amount) <= 0) continue;
    byDate.set(p.date, { date: p.date, amount: round2(p.amount), by });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-MAX_PAYMENTS);
};

/** Prêt lu dans un fichier : `undefined` s'il est absent ou illisible ; un champ facultatif abîmé est écarté seul. */
export const sanitizeLoan = (raw: unknown): StudentLoan | undefined => {
  if (!isObj(raw)) return undefined;
  const { monthly, nextOn, day, count, parents, reserve, fromReserve, past, ...rest } = raw;
  if (!isMoney(monthly) || cents(monthly) <= 0 || !isISODay(nextOn) || !isCount(count, 1, MAX_PAYMENTS)) return undefined;
  const months = Array.isArray(fromReserve) ? [...new Set(fromReserve.filter((m): m is string => typeof m === 'string' && MONTH.test(m)))].sort() : [];
  const paid = sanitizePast(past, nextOn);
  return {
    ...rest, monthly: round2(monthly), nextOn, count,
    ...(isCount(day, 1, 31) ? { day } : {}),
    ...(isCount(parents, 1, count) ? { parents } : {}),
    ...(isMoney(reserve) && cents(reserve) > 0 ? { reserve: round2(reserve) } : {}),
    ...(months.length > 0 ? { fromReserve: months } : {}),
    ...(paid.length > 0 ? { past: paid } : {}),
  };
};

const dayOf = (loan: StudentLoan) => loan.day ?? parseISODate(loan.nextOn).getDate();
/** Même jour chaque mois ; le 31 devient le dernier jour d'un mois plus court, sans décaler les suivants. */
const paymentDate = (loan: StudentLoan, index: number): string => {
  if (index === 0) return loan.nextOn;
  const d = parseISODate(loan.nextOn);
  const last = new Date(d.getFullYear(), d.getMonth() + index + 1, 0);
  const day = Math.min(dayOf(loan), last.getDate());
  return `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

/**
 * L'échéancier à partir de `nextOn`. Un mois choisi « avec la réserve » que la réserve ne couvre plus
 * (somme baissée ou vidée) revient à la paie.
 */
export const loanPayments = (loan: StudentLoan): LoanPayment[] => {
  const monthly = cents(loan.monthly);
  let left = cents(loan.reserve ?? 0);
  return Array.from({ length: loan.count }, (_, i) => {
    const date = paymentDate(loan, i);
    if (i < (loan.parents ?? 0)) return { date, amount: monthly / 100, by: 'parents' as const };
    // Chaque mensualité à votre charge consomme sa part de la réserve, ou la libère.
    const covered = left >= monthly;
    left = Math.max(0, left - monthly);
    return { date, amount: monthly / 100, by: covered && loan.fromReserve?.includes(date.slice(0, 7)) ? 'reserve' as const : 'pay' as const };
  });
};

/** Les mensualités gardées d'avant la dernière modification de la fiche, puis l'échéancier. */
export const allLoanPayments = (loan: StudentLoan): LoanPayment[] => [...(loan.past ?? []), ...loanPayments(loan)];

/** Mois d'épargne dont la paie doit couvrir un prélèvement : celui qui court ce jour-là (lib/payCalendar). */
export const loanPayMonth = (date: string, calendar: PayCalendarData): string => currentSavingsMonth(calendar, date).key;

/**
 * Vos mensualités prélevées pendant le mois d'épargne `month` ('AAAA-MM'), d'une paie à la suivante :
 * celles que la paie couvre, et celles que la réserve couvre. Deux quand une paie avancée par un
 * week-end passe devant le prélèvement. Rien pour celles de vos parents : leur virement arrive sur le
 * même compte.
 */
export const loanMonthOf = (loan: StudentLoan | undefined, month: string, calendar: PayCalendarData): { pay: number; reserve: number } => {
  const sum = { pay: 0, reserve: 0 };
  const from = shiftMonth(month, -1);
  const to = shiftMonth(month, 1);
  for (const p of loan ? allLoanPayments(loan) : []) {
    const civil = p.date.slice(0, 7);
    if (p.by === 'parents' || civil < from || civil > to || loanPayMonth(p.date, calendar) !== month) continue;
    sum[p.by] += cents(p.amount);
  }
  return { pay: sum.pay / 100, reserve: sum.reserve / 100 };
};
/** Ce que la paie du mois d'épargne `month` laisse sur le compte courant pour le prêt. */
export const loanChargeOf = (loan: StudentLoan | undefined, month: string, calendar: PayCalendarData): number => loanMonthOf(loan, month, calendar).pay;

/** Le relais avec vos parents : votre première mensualité après la dernière des leurs, si elle est à venir. */
export const loanHandover = (loan: StudentLoan, today: string): LoanPayment | undefined => {
  const all = allLoanPayments(loan);
  return all.filter((p, i) => i > 0 && p.by !== 'parents' && all[i - 1].by === 'parents' && p.date >= today).at(-1);
};

/** Argent qu'on peut réserver au prêt : votre part, hors immobilier, épargne retraite ou salariale et dépôts à récupérer. */
export const reservableOf = (accounts: readonly Pick<SavingsAccount, 'type' | 'ownedAmount'>[]): number =>
  sumEuros(accounts.filter(a => ![AccountType.IMMOBILIER, AccountType.PER, AccountType.PEE, AccountType.A_RECUPERER].includes(a.type)).map(a => Math.max(0, a.ownedAmount)));

/**
 * Réservé aujourd'hui : à ne proposer pour aucun autre besoin. Rien si vous n'avez plus rien à payer,
 * et jamais plus que l'argent encore là (`savings`, reservableOf).
 */
export const loanReserveOf = (loan: StudentLoan | undefined, today: string, savings: number): number => {
  if (!loan) return 0;
  const s = loanStatus(loan, today, savings);
  return Math.min(s.reserved, s.minePay);
};

/** Payer la mensualité du mois `month` avec la réserve, ou avec la paie. */
export const withLoanPayer = (loan: StudentLoan, month: string, payer: 'pay' | 'reserve'): StudentLoan => {
  const { fromReserve = [], ...rest } = loan;
  const months = [...fromReserve.filter(m => m !== month), ...(payer === 'reserve' ? [month] : [])].sort();
  return months.length > 0 ? { ...rest, fromReserve: months } : rest;
};

/** Charge fixe ou abonnement du même montant : sans doute le prêt, déjà compté. */
export const loanAlreadyCounted = (loan: StudentLoan, charges: readonly { name: string; amount: number }[]): string | undefined =>
  charges.find(c => cents(c.amount) === cents(loan.monthly))?.name;

export interface LoanStatus {
  monthly: number;
  /** Prélèvements à venir, celui d'aujourd'hui compris. */
  ahead: LoanPayment[];
  /** Dont ceux de vos parents, puis les vôtres. */
  parentsLeft: number;
  mineLeft: number;
  /** Ce qui reste à prélever, et la part que vous paierez. */
  toPay: number;
  minePay: number;
  /** Réservé aujourd'hui : chaque mensualité que vous avez payée en a libéré ou consommé une. Jamais plus que l'argent encore là. */
  reserved: number;
  /** La somme notée, même si votre épargne est passée dessous. */
  noted: number;
  /** Réserve moins vos mensualités : ce qui restera (positif) ou manquera (négatif). */
  spare: number;
  /** Date du dernier prélèvement, même passé. */
  endsOn: string;
}

/** `savings` : l'argent encore disponible pour la réserve (reservableOf) ; absent, la somme notée fait foi. */
export const loanStatus = (loan: StudentLoan, today: string, savings = Infinity): LoanStatus => {
  const all = loanPayments(loan);
  const ahead = all.filter(p => p.date >= today);
  const mineLeft = ahead.filter(p => p.by !== 'parents').length;
  const minePaid = all.filter(p => p.by !== 'parents').length - mineLeft;
  const monthly = cents(loan.monthly);
  const noted = Math.max(0, cents(loan.reserve ?? 0) - monthly * minePaid);
  const reserved = Number.isFinite(savings) ? Math.min(noted, Math.max(0, cents(savings))) : noted;
  return {
    monthly: monthly / 100, ahead, parentsLeft: ahead.length - mineLeft, mineLeft,
    toPay: (monthly * ahead.length) / 100, minePay: (monthly * mineLeft) / 100,
    reserved: reserved / 100, noted: noted / 100, spare: (reserved - monthly * mineLeft) / 100,
    endsOn: all[all.length - 1].date,
  };
};

/**
 * Le même prêt, dit à partir d'aujourd'hui : ce que la feuille propose quand on le modifie. Les
 * mensualités déjà prélevées passent dans `past` : la paie du mois en cours les compte toujours.
 */
export const loanFromToday = (loan: StudentLoan, today: string): StudentLoan => {
  const s = loanStatus(loan, today);
  const paid = allLoanPayments(loan).filter(p => p.date < today).slice(-MAX_PAYMENTS);
  const past = paid.length > 0 ? { past: paid } : {};
  if (s.ahead.length === 0) return { ...loan, ...past };
  const { parents: _parents, reserve: _reserve, day: _day, fromReserve = [], past: _past, ...rest } = loan;
  const nextOn = s.ahead[0].date;
  const chosen = fromReserve.filter(m => m >= nextOn.slice(0, 7));
  return {
    ...rest, nextOn, count: s.ahead.length, ...past, ...(chosen.length > 0 ? { fromReserve: chosen } : {}),
    ...(dayOf(loan) !== parseISODate(nextOn).getDate() ? { day: dayOf(loan) } : {}),
    ...(s.parentsLeft > 0 ? { parents: s.parentsLeft } : {}), ...(s.noted > 0 ? { reserve: s.noted } : {}),
  };
};

/**
 * « Annuler » un ajout, une modification ou un retrait, à partir de la fiche du moment (`current`).
 * Le choix paie ou réserve fait depuis reste ; tout autre changement fait depuis bloque l'annulation.
 */
export const undoLoanChange = (current: StudentLoan | undefined, before: StudentLoan | undefined, after: StudentLoan | undefined): { ok: true; loan: StudentLoan | undefined } | { ok: false; error: string } => {
  const core = (l: StudentLoan | undefined) => l && { ...l, fromReserve: undefined };
  if (!sameContent(core(current), core(after))) return { ok: false, error: 'Le prêt a changé depuis : modifiez-le à la main.' };
  if (!before || sameContent(current?.fromReserve, after?.fromReserve)) return { ok: true, loan: before };
  const { fromReserve: _old, ...rest } = before;
  return { ok: true, loan: { ...rest, ...(current?.fromReserve ? { fromReserve: current.fromReserve } : {}) } };
};

const month = (iso: string) => formatMonth(iso.slice(0, 7), true);

/** Qui paie quoi, en une ou deux phrases ; rien quand vous payez tout. */
export const relayText = (s: LoanStatus): string | undefined => {
  if (s.parentsLeft === 0) return undefined;
  if (s.mineLeft === 0) return s.parentsLeft > 1 ? `Vos parents paient les ${s.parentsLeft} qui restent.` : 'Vos parents paient la dernière.';
  const who = s.parentsLeft > 1 ? `Vos parents paient les ${s.parentsLeft} prochaines, jusqu'en ${month(s.ahead[s.parentsLeft - 1].date)}.` : 'Vos parents paient la prochaine.';
  return `${who} Vous prenez le relais en ${month(s.ahead[s.parentsLeft].date)}.`;
};

/** Ce que la réserve couvre ; rien sans réserve. */
export const reserveText = (s: LoanStatus): string | undefined => {
  if (s.reserved <= 0) return undefined;
  if (s.mineLeft === 0) return 'Vous n\'avez plus de mensualité à payer : cette somme n\'a plus besoin d\'être réservée.';
  const cost = `${s.mineLeft > 1 ? `Vos ${s.mineLeft} mensualités font` : 'Votre dernière mensualité fait'} ${formatEUR(s.minePay)}`;
  if (s.spare > 0) return `${cost} : la réserve couvre tout, et il restera ${formatEUR(s.spare)}.`;
  return s.spare === 0 ? `${cost} : la réserve couvre tout, au centime.` : `${cost} : il manquera ${formatEUR(-s.spare)}, à prendre sur vos paies.`;
};

/** La réserve notée dépasse l'argent encore là : dire laquelle compte, et quoi faire. */
export const reserveGapText = (s: LoanStatus): string | undefined => (s.noted <= s.reserved || s.mineLeft === 0 ? undefined
  : `Vous aviez réservé ${formatEUR(s.noted)}, mais votre épargne disponible est de ${formatEUR(s.reserved)}. Corrigez la somme avec « Modifier ».`);

/** Avec la paie ou avec la réserve ? Au total c'est le même argent ; la paie évite un virement. */
export const payOrReserveText = (s: LoanStatus): string | undefined => (s.reserved <= 0 || s.mineLeft === 0 ? undefined
  : `Le prélèvement passe sur le compte où arrive votre paie : laissez-la le payer, et ${formatEUR(Math.min(s.monthly, s.reserved))} de la réserve rejoignent votre épargne. Les mois serrés, prenez-les dans la réserve.`);
