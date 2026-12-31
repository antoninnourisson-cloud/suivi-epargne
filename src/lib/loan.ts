// Prêt étudiant : l'échéancier part du prochain prélèvement et du nombre de mensualités qui restent,
// puis avance tout seul avec le calendrier. Les premières peuvent être payées par vos parents. Une
// part de votre épargne peut être réservée aux vôtres : elle reste votre argent, sur vos comptes, et
// rien ici ne change un solde.
import { AccountType, type LoanPayer, type LoanPayment, type SavingsAccount, type StudentLoan } from '../types';
import { type Cents, ZERO, atLeastZero, fromCents, minus, plus, scaled, smallest, toCents } from './cents';
import { formatISODay, parseISODate, isISODay, shiftMonth } from './dates';
import { formatEUR, formatMonth } from './format';
import { hasLoanTerms, loanCapitalBefore, MAX_LOAN_RATE } from './loanTerms';
import { must } from './must';
import { currentSavingsMonth, type PayCalendarData } from './payCalendar';
import { sameContent } from './sameContent';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Quarante ans de mensualités : au-delà, c'est une faute de frappe. */
export const MAX_PAYMENTS = 480;

const isCount = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const isMoney = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isPositive = (v: unknown): v is number => isMoney(v) && toCents(v) > ZERO;
/** Au centime, comme le fichier le garde. */
const stored = (euros: number): number => fromCents(toCents(euros));
const totalOf = (list: readonly { amount: number }[]): Cents => plus(...list.map(x => toCents(x.amount)));
const PAYERS: readonly LoanPayer[] = ['parents', 'pay', 'reserve'];

/** Mensualités passées lisibles, dans l'ordre, une par jour. */
const sanitizePast = (raw: unknown, before: string): LoanPayment[] => {
  if (!Array.isArray(raw)) return [];
  const byDate = new Map<string, LoanPayment>();
  for (const p of raw) {
    const by = isObj(p) ? PAYERS.find(x => x === p.by) : undefined;
    if (!isObj(p) || !by || !isISODay(p.date) || p.date >= before || !isPositive(p.amount)) continue;
    byDate.set(p.date, { date: p.date, amount: stored(p.amount), by });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-MAX_PAYMENTS);
};

/** Prêt lu dans un fichier : `undefined` s'il est absent ou illisible ; un champ facultatif abîmé est écarté seul. */
export const sanitizeLoan = (raw: unknown): StudentLoan | undefined => {
  if (!isObj(raw)) return undefined;
  const { monthly, nextOn, day, count, parents, reserve, fromReserve, past, capital, rate, ...rest } = raw;
  if (!isPositive(monthly) || !isISODay(nextOn) || !isCount(count, 1, MAX_PAYMENTS)) return undefined;
  const months = Array.isArray(fromReserve)
    ? [...new Set(fromReserve.filter((m): m is string => typeof m === 'string' && MONTH.test(m)))].sort()
    : [];
  const paid = sanitizePast(past, nextOn);
  return {
    ...rest,
    monthly: stored(monthly),
    nextOn,
    count,
    ...(isCount(day, 1, 31) ? { day } : {}),
    ...(isCount(parents, 1, count) ? { parents } : {}),
    ...(isPositive(reserve) ? { reserve: stored(reserve) } : {}),
    ...(months.length > 0 ? { fromReserve: months } : {}),
    ...(paid.length > 0 ? { past: paid } : {}),
    // L'un sans l'autre ne sert à rien.
    ...(isPositive(capital) && isMoney(rate) && rate >= 0 && rate <= MAX_LOAN_RATE
      ? { capital: stored(capital), rate }
      : {}),
  };
};

const dayOf = (loan: StudentLoan) => loan.day ?? parseISODate(loan.nextOn).getDate();
/** Même jour chaque mois ; le 31 devient le dernier jour d'un mois plus court, sans décaler les suivants. */
const paymentDate = (loan: StudentLoan, index: number): string => {
  if (index === 0) return loan.nextOn;
  const d = parseISODate(loan.nextOn);
  const last = new Date(d.getFullYear(), d.getMonth() + index + 1, 0);
  last.setDate(Math.min(dayOf(loan), last.getDate()));
  return formatISODay(last);
};

/**
 * L'échéancier à partir de `nextOn`. Un mois choisi « avec la réserve » que la réserve ne couvre plus
 * (somme baissée ou vidée) revient à la paie.
 */
export const loanPayments = (loan: StudentLoan): LoanPayment[] => {
  const monthly = toCents(loan.monthly);
  const amount = fromCents(monthly);
  let left = toCents(loan.reserve ?? 0);
  return Array.from({ length: loan.count }, (_, i) => {
    const date = paymentDate(loan, i);
    if (i < (loan.parents ?? 0)) return { date, amount, by: 'parents' as const };
    // Chaque mensualité à votre charge consomme sa part de la réserve, ou la libère.
    const covered = left >= monthly;
    left = atLeastZero(minus(left, monthly));
    return {
      date,
      amount,
      by: covered && loan.fromReserve?.includes(date.slice(0, 7)) ? ('reserve' as const) : ('pay' as const),
    };
  });
};

/** Les mensualités gardées d'avant la dernière modification de la fiche, puis l'échéancier. */
export const allLoanPayments = (loan: StudentLoan): LoanPayment[] => [...(loan.past ?? []), ...loanPayments(loan)];

/** Mois d'épargne dont la paie doit couvrir un prélèvement : celui qui court ce jour-là (lib/payCalendar). */
export const loanPayMonth = (date: string, calendar: PayCalendarData): string =>
  currentSavingsMonth(calendar, date).key;

/**
 * Vos mensualités prélevées pendant le mois d'épargne `month` ('AAAA-MM'), d'une paie à la suivante :
 * celles que la paie couvre, et celles que la réserve couvre. Deux quand une paie avancée par un
 * week-end passe devant le prélèvement. Rien pour celles de vos parents : leur virement arrive sur le
 * même compte.
 */
export const loanMonthOf = (
  loan: StudentLoan | undefined,
  month: string,
  calendar: PayCalendarData,
): { pay: number; reserve: number } => {
  const sum = { pay: ZERO, reserve: ZERO };
  const from = shiftMonth(month, -1);
  const to = shiftMonth(month, 1);
  for (const p of loan ? allLoanPayments(loan) : []) {
    const civil = p.date.slice(0, 7);
    if (p.by === 'parents' || civil < from || civil > to || loanPayMonth(p.date, calendar) !== month) continue;
    sum[p.by] = plus(sum[p.by], toCents(p.amount));
  }
  return { pay: fromCents(sum.pay), reserve: fromCents(sum.reserve) };
};
/** Ce que la paie du mois d'épargne `month` laisse sur le compte courant pour le prêt. */
export const loanChargeOf = (loan: StudentLoan | undefined, month: string, calendar: PayCalendarData): number =>
  loanMonthOf(loan, month, calendar).pay;

/** Argent déjà sorti de l'épargne pour une mensualité payée par la réserve (loanReserveMoves de ./motivation). */
export interface LoanReserveMove {
  date: string;
  amount: number;
  dueOn: string;
}

/**
 * Ce que la réserve retire de l'épargne pendant le mois d'épargne `month` : le jour où l'argent est
 * vraiment sorti (`moves`), sinon le jour du prélèvement. Viré le 26 pour un prélèvement du 29, avec une
 * paie le 27, il compte dans le mois du 26, comme le retrait lui-même.
 */
export const loanReserveOut = (
  loan: StudentLoan | undefined,
  month: string,
  calendar: PayCalendarData,
  moves: readonly LoanReserveMove[],
): number => {
  const inMonth = (date: string) =>
    date.slice(0, 7) >= shiftMonth(month, -1) &&
    date.slice(0, 7) <= shiftMonth(month, 1) &&
    loanPayMonth(date, calendar) === month;
  const moved = totalOf(moves.filter(m => inMonth(m.date)));
  const waiting = (loan ? allLoanPayments(loan) : [])
    .filter(p => p.by === 'reserve' && inMonth(p.date))
    .map(p => atLeastZero(minus(toCents(p.amount), totalOf(moves.filter(m => m.dueOn === p.date)))));
  return fromCents(plus(moved, ...waiting));
};

/**
 * Ce que le prêt enlève à l'épargne attendue du mois d'épargne `month` : ce que la paie garde, sauf
 * avec un montant fixe d'épargne par paie (`fixedSavings`), et ce qui sort de la réserve.
 */
export const loanGoalCut = (
  loan: StudentLoan | undefined,
  month: string,
  calendar: PayCalendarData,
  opts: { fixedSavings: boolean; moves: readonly LoanReserveMove[] },
): number =>
  fromCents(
    plus(
      opts.fixedSavings ? ZERO : toCents(loanChargeOf(loan, month, calendar)),
      toCents(loanReserveOut(loan, month, calendar, opts.moves)),
    ),
  );

/** Vos mensualités payées avec la paie, du jour `start` inclus au jour `end` exclu, sans dépasser `today`. */
export const loanPaidByPay = (loan: StudentLoan, start: string, end: string, today: string): number =>
  fromCents(
    totalOf(allLoanPayments(loan).filter(p => p.by === 'pay' && p.date >= start && p.date < end && p.date <= today)),
  );

/** « jusqu'en août 2028 » : la phrase des projections, la même partout. */
export const loanOutText = (out: LoanOutflows): string =>
  `vos mensualités de prêt étudiant sont déduites jusqu'en ${formatMonth(out.until.slice(0, 7), true)}`;

export interface LoanOutflows {
  /** Case m : ce que la m-ième paie à venir garde pour le prêt. Elle place d'autant moins, jamais moins que rien. */
  pay: number[];
  /** Case m : ce qui sort de la réserve, donc de l'épargne, au m-ième mois projeté (1 = le mois en cours). */
  reserve: number[];
  /** Dernière mensualité retirée. */
  until: string;
}

/**
 * Vos mensualités à venir, pour les projections (lib/projectionEngine). La réserve sort de l'épargne,
 * sauf ce qui en est déjà sorti (`moves`). La paie donne d'autant moins à placer, sauf avec un montant
 * fixe d'épargne par paie (`fixedSavings`) : c'est alors le plaisir qui baisse. La paie du mois
 * d'épargne en cours a déjà gardé sa mensualité : seules les paies suivantes comptent.
 * `undefined` : rien à retirer.
 */
export const loanOutflows = (
  loan: StudentLoan | undefined,
  today: string,
  opts: { fixedSavings: boolean; calendar: PayCalendarData; moves?: readonly LoanReserveMove[] },
): LoanOutflows | undefined => {
  const index = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7));
  const openMonth = index(loanPayMonth(today, opts.calendar));
  const payments = loan ? loanPayments(loan).filter(p => p.date >= today) : [];
  const lastAhead = payments.at(-1);
  const size = lastAhead ? index(lastAhead.date) - index(today) + 3 : 0;
  const sums = { pay: Array.from({ length: size }, () => ZERO), reserve: Array.from({ length: size }, () => ZERO) };
  let until: string | undefined;
  for (const { by, date, amount } of payments) {
    if (by === 'parents' || (by === 'pay' && opts.fixedSavings)) continue;
    const m = by === 'pay' ? index(loanPayMonth(date, opts.calendar)) - openMonth : index(date) - index(today) + 1;
    const moved = by === 'reserve' ? totalOf((opts.moves ?? []).filter(x => x.dueOn === date)) : ZERO;
    const left = minus(toCents(amount), moved);
    if (m <= 0 || left <= ZERO) continue;
    sums[by][m] = plus(sums[by][m] ?? ZERO, left);
    until = date;
  }
  return until ? { pay: sums.pay.map(fromCents), reserve: sums.reserve.map(fromCents), until } : undefined;
};

/** Vos mensualités d'une année civile qui réduisent l'épargne : case m, le m-ième mois (même règle que loanOutflows). */
export const loanYearOutflows = (
  loan: StudentLoan | undefined,
  year: number,
  fixedSavings: boolean,
): Pick<LoanOutflows, 'pay' | 'reserve'> => {
  const out = { pay: Array.from({ length: 13 }, () => 0), reserve: Array.from({ length: 13 }, () => 0) };
  for (const p of loan ? allLoanPayments(loan) : []) {
    if (!p.date.startsWith(`${year}-`) || p.by === 'parents' || (p.by === 'pay' && fixedSavings)) continue;
    const m = Number(p.date.slice(5, 7));
    out[p.by][m] = fromCents(plus(toCents(out[p.by][m] ?? 0), toCents(p.amount)));
  }
  return out;
};

/** Avancement du prêt depuis que Pécule le suit, mensualités de vos parents comprises. */
export interface LoanProgress {
  paid: number;
  total: number;
}
export const loanProgress = (loan: StudentLoan, today: string): LoanProgress => {
  const all = allLoanPayments(loan);
  return { paid: all.filter(p => p.date < today).length, total: all.length };
};

/** Mois ('AAAA-MM') de la moitié et de la dernière mensualité : les jalons du prêt (lib/motivation). */
export const loanMilestoneDates = (loan: StudentLoan): Record<string, string> => {
  const all = allLoanPayments(loan);
  const at = (n: number) => all[n - 1]?.date.slice(0, 7);
  const half = at(Math.ceil(all.length / 2));
  const done = at(all.length);
  return { ...(half ? { 'loan-half': half } : {}), ...(done ? { 'loan-done': done } : {}) };
};

/** Le relais avec vos parents : votre première mensualité après la dernière des leurs, si elle est à venir. */
export const loanHandover = (loan: StudentLoan, today: string): LoanPayment | undefined => {
  const all = allLoanPayments(loan);
  return all.filter((p, i) => i > 0 && p.by !== 'parents' && all[i - 1]?.by === 'parents' && p.date >= today).at(-1);
};

/** Argent qu'on peut réserver au prêt : votre part, hors immobilier, épargne retraite ou salariale et dépôts à récupérer. */
export const reservableOf = (accounts: readonly Pick<SavingsAccount, 'type' | 'ownedAmount'>[]): number =>
  fromCents(
    plus(
      ...accounts
        .filter(
          a => ![AccountType.IMMOBILIER, AccountType.PER, AccountType.PEE, AccountType.A_RECUPERER].includes(a.type),
        )
        .map(a => atLeastZero(toCents(a.ownedAmount))),
    ),
  );

/**
 * Réservé aujourd'hui : à ne proposer pour aucun autre besoin. Rien si vous n'avez plus rien à payer,
 * et jamais plus que l'argent encore là (`savings`, reservableOf).
 */
export const loanReserveOf = (loan: StudentLoan | undefined, today: string, savings: number): number => {
  if (!loan) return 0;
  const s = loanStatus(loan, today, savings);
  return Math.min(s.reserved, s.minePay);
};

/**
 * Ce qui reste réservé à la fin du m-ième mois projeté (1 = le mois en cours) : chaque mensualité
 * payée en libère ou en consomme une part. Jamais plus que ce qui l'est aujourd'hui (`reserved`).
 */
export const loanReserveAhead =
  (loan: StudentLoan | undefined, now: Date, reserved: number) =>
  (m: number): number =>
    loan && reserved > 0
      ? Math.min(
          reserved,
          loanReserveOf(loan, formatISODay(new Date(now.getFullYear(), now.getMonth() + m, 1)), Infinity),
        )
      : reserved;

/** Payer la mensualité du mois `month` avec la réserve, ou avec la paie. */
export const withLoanPayer = (loan: StudentLoan, month: string, payer: 'pay' | 'reserve'): StudentLoan => {
  const { fromReserve = [], ...rest } = loan;
  const months = [...fromReserve.filter(m => m !== month), ...(payer === 'reserve' ? [month] : [])].sort();
  return months.length > 0 ? { ...rest, fromReserve: months } : rest;
};

/** Charge fixe ou abonnement du même montant : sans doute le prêt, déjà compté. */
export const loanAlreadyCounted = (
  loan: StudentLoan,
  charges: readonly { name: string; amount: number }[],
): string | undefined => charges.find(c => toCents(c.amount) === toCents(loan.monthly))?.name;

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
  const monthly = toCents(loan.monthly);
  const noted = atLeastZero(minus(toCents(loan.reserve ?? 0), scaled(monthly, minePaid)));
  const reserved = Number.isFinite(savings) ? smallest(noted, atLeastZero(toCents(savings))) : noted;
  const minePay = scaled(monthly, mineLeft);
  return {
    monthly: fromCents(monthly),
    ahead,
    parentsLeft: ahead.length - mineLeft,
    mineLeft,
    toPay: fromCents(scaled(monthly, ahead.length)),
    minePay: fromCents(minePay),
    reserved: fromCents(reserved),
    noted: fromCents(noted),
    spare: fromCents(minus(reserved, minePay)),
    endsOn: must(all.at(-1), 'la dernière mensualité').date,
  };
};

/**
 * Le même prêt, dit à partir d'aujourd'hui : ce que la feuille propose quand on le modifie. Les
 * mensualités déjà prélevées passent dans `past` : la paie du mois en cours les compte toujours.
 */
export const loanFromToday = (loan: StudentLoan, today: string): StudentLoan => {
  const s = loanStatus(loan, today);
  const paid = allLoanPayments(loan)
    .filter(p => p.date < today)
    .slice(-MAX_PAYMENTS);
  const past = paid.length > 0 ? { past: paid } : {};
  const [next] = s.ahead;
  if (next === undefined) return { ...loan, ...past };
  const { parents: _parents, reserve: _reserve, day: _day, fromReserve = [], past: _past, ...rest } = loan;
  const nextOn = next.date;
  const chosen = fromReserve.filter(m => m >= nextOn.slice(0, 7));
  return {
    ...rest,
    nextOn,
    count: s.ahead.length,
    ...past,
    // Le capital restant a baissé avec les mensualités prélevées depuis.
    ...(hasLoanTerms(loan) ? { capital: loanCapitalBefore(loan, loan.count - s.ahead.length) } : {}),
    ...(chosen.length > 0 ? { fromReserve: chosen } : {}),
    ...(dayOf(loan) !== parseISODate(nextOn).getDate() ? { day: dayOf(loan) } : {}),
    ...(s.parentsLeft > 0 ? { parents: s.parentsLeft } : {}),
    ...(s.noted > 0 ? { reserve: s.noted } : {}),
  };
};

/**
 * « Annuler » un ajout, une modification ou un retrait, à partir de la fiche du moment (`current`).
 * Le choix paie ou réserve fait depuis reste ; tout autre changement fait depuis bloque l'annulation.
 */
export const undoLoanChange = (
  current: StudentLoan | undefined,
  before: StudentLoan | undefined,
  after: StudentLoan | undefined,
): { ok: true; loan: StudentLoan | undefined } | { ok: false; error: string } => {
  const core = (l: StudentLoan | undefined) => l && { ...l, fromReserve: undefined };
  if (!sameContent(core(current), core(after)))
    return { ok: false, error: 'Le prêt a changé depuis : modifiez-le à la main.' };
  if (!before || sameContent(current?.fromReserve, after?.fromReserve)) return { ok: true, loan: before };
  const { fromReserve: _old, ...rest } = before;
  return { ok: true, loan: { ...rest, ...(current?.fromReserve ? { fromReserve: current.fromReserve } : {}) } };
};

const month = (iso: string) => formatMonth(iso.slice(0, 7), true);

/** Qui paie quoi, en une ou deux phrases ; rien quand vous payez tout. */
export const relayText = (s: LoanStatus): string | undefined => {
  if (s.parentsLeft === 0) return undefined;
  if (s.mineLeft === 0)
    return s.parentsLeft > 1
      ? `Vos parents paient les ${s.parentsLeft} qui restent.`
      : 'Vos parents paient la dernière.';
  const who =
    s.parentsLeft > 1
      ? `Vos parents paient les ${s.parentsLeft} prochaines, jusqu'en ${month(must(s.ahead[s.parentsLeft - 1], 'la dernière de vos parents').date)}.`
      : 'Vos parents paient la prochaine.';
  return `${who} Vous prenez le relais en ${month(must(s.ahead[s.parentsLeft], 'votre première mensualité').date)}.`;
};

/** Ce que la réserve couvre ; rien sans réserve. */
export const reserveText = (s: LoanStatus): string | undefined => {
  if (s.reserved <= 0) return undefined;
  if (s.mineLeft === 0) return "Vous n'avez plus de mensualité à payer : cette somme n'a plus besoin d'être réservée.";
  const cost = `${s.mineLeft > 1 ? `Vos ${s.mineLeft} mensualités font` : 'Votre dernière mensualité fait'} ${formatEUR(s.minePay)}`;
  if (s.spare > 0) return `${cost} : la réserve couvre tout, et il restera ${formatEUR(s.spare)}.`;
  return s.spare === 0
    ? `${cost} : la réserve couvre tout, au centime.`
    : `${cost} : il manquera ${formatEUR(-s.spare)}, à prendre sur vos paies.`;
};

/** La réserve notée dépasse l'argent encore là : dire laquelle compte, et quoi faire. */
export const reserveGapText = (s: LoanStatus): string | undefined =>
  s.noted <= s.reserved || s.mineLeft === 0
    ? undefined
    : `Vous aviez réservé ${formatEUR(s.noted)}, mais votre épargne disponible est de ${formatEUR(s.reserved)}. Corrigez la somme avec « Modifier ».`;

/** Avec la paie ou avec la réserve ? Au total c'est le même argent ; la paie évite un virement. */
export const payOrReserveText = (s: LoanStatus): string | undefined =>
  s.reserved <= 0 || s.mineLeft === 0
    ? undefined
    : `Le prélèvement passe sur le compte où arrive votre paie : laissez-la le payer, et ${formatEUR(Math.min(s.monthly, s.reserved))} de la réserve rejoignent votre épargne. Les mois serrés, prenez-les dans la réserve.`;
