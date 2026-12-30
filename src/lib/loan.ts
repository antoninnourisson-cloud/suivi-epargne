// Prêt étudiant : l'échéancier part du prochain prélèvement et du nombre de mensualités qui restent,
// puis avance tout seul avec le calendrier. Les premières peuvent être payées par vos parents. Une
// part de votre épargne peut être réservée aux vôtres : elle reste votre argent, sur vos comptes, et
// rien ici ne change un solde. Calculs en centimes entiers.
import type { StudentLoan } from '../types';
import { parseISODate } from './dates';
import { formatEUR, formatMonth } from './format';
import { round2 } from './money';
import { isISODay } from './statementDates';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const cents = (euros: number) => Math.round(round2(euros) * 100);
/** Quarante ans de mensualités : au-delà, c'est une faute de frappe. */
export const MAX_PAYMENTS = 480;

const isCount = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isMoney = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Prêt lu dans un fichier : `undefined` s'il est absent ou illisible ; un champ facultatif abîmé est écarté seul. */
export const sanitizeLoan = (raw: unknown): StudentLoan | undefined => {
  if (!isObj(raw)) return undefined;
  const { monthly, nextOn, day, count, parents, reserve, ...rest } = raw;
  if (!isMoney(monthly) || cents(monthly) <= 0 || !isISODay(nextOn) || !isCount(count, 1, MAX_PAYMENTS)) return undefined;
  return {
    ...rest, monthly: round2(monthly), nextOn, count,
    ...(isCount(day, 1, 31) ? { day } : {}),
    ...(isCount(parents, 1, count) ? { parents } : {}),
    ...(isMoney(reserve) && cents(reserve) > 0 ? { reserve: round2(reserve) } : {}),
  };
};

export interface LoanPayment { date: string; amount: number; by: 'parents' | 'me' }

const dayOf = (loan: StudentLoan) => loan.day ?? parseISODate(loan.nextOn).getDate();
/** Même jour chaque mois ; le 31 devient le dernier jour d'un mois plus court, sans décaler les suivants. */
const paymentDate = (loan: StudentLoan, index: number): string => {
  if (index === 0) return loan.nextOn;
  const d = parseISODate(loan.nextOn);
  const last = new Date(d.getFullYear(), d.getMonth() + index + 1, 0);
  const day = Math.min(dayOf(loan), last.getDate());
  return `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

export const loanPayments = (loan: StudentLoan): LoanPayment[] => Array.from({ length: loan.count }, (_, i) => ({
  date: paymentDate(loan, i), amount: round2(loan.monthly), by: i < (loan.parents ?? 0) ? 'parents' : 'me',
}));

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
  /** Réservé aujourd'hui : chaque mensualité que vous avez payée en a libéré ou consommé une. */
  reserved: number;
  /** Réserve moins vos mensualités : ce qui restera (positif) ou manquera (négatif). */
  spare: number;
  /** Date du dernier prélèvement, même passé. */
  endsOn: string;
}

export const loanStatus = (loan: StudentLoan, today: string): LoanStatus => {
  const all = loanPayments(loan);
  const ahead = all.filter(p => p.date >= today);
  const mineLeft = ahead.filter(p => p.by === 'me').length;
  const minePaid = all.filter(p => p.by === 'me').length - mineLeft;
  const monthly = cents(loan.monthly);
  const reserved = Math.max(0, cents(loan.reserve ?? 0) - monthly * minePaid);
  return {
    monthly: monthly / 100, ahead, parentsLeft: ahead.length - mineLeft, mineLeft,
    toPay: (monthly * ahead.length) / 100, minePay: (monthly * mineLeft) / 100,
    reserved: reserved / 100, spare: (reserved - monthly * mineLeft) / 100,
    endsOn: all[all.length - 1].date,
  };
};

/** Le même prêt, dit à partir d'aujourd'hui : ce que la feuille propose quand on le modifie. */
export const loanFromToday = (loan: StudentLoan, today: string): StudentLoan => {
  const s = loanStatus(loan, today);
  if (s.ahead.length === 0) return loan;
  const { parents: _parents, reserve: _reserve, day: _day, ...rest } = loan;
  const nextOn = s.ahead[0].date;
  return {
    ...rest, nextOn, count: s.ahead.length,
    ...(dayOf(loan) !== parseISODate(nextOn).getDate() ? { day: dayOf(loan) } : {}),
    ...(s.parentsLeft > 0 ? { parents: s.parentsLeft } : {}), ...(s.reserved > 0 ? { reserve: s.reserved } : {}),
  };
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

/** Avec la paie ou avec la réserve ? Au total c'est le même argent ; la paie évite un virement. */
export const payOrReserveText = (s: LoanStatus): string | undefined => (s.reserved <= 0 || s.mineLeft === 0 ? undefined
  : `Le prélèvement passe sur le compte où arrive votre paie : laissez-la le payer, et ${formatEUR(Math.min(s.monthly, s.reserved))} de la réserve rejoignent votre épargne. Les mois serrés, prenez-les dans la réserve.`);
