// Tableau d'amortissement lu par Gemini (services/loanReader) : on n'en croit que les lignes, contrôlées
// une à une. Le prochain prélèvement, le nombre de mensualités et le capital se calculent ici, pas là-bas.
import { parseISODate } from './dates';
import { formatEUR } from './format';
import { MAX_PAYMENTS } from './loan';
import { loanMonthlyCosts, MAX_LOAN_RATE } from './loanTerms';
import { round2 } from './money';
import { must } from './must';
import { isISODay } from './statementDates';

export interface LoanTableRow {
  date: string;
  amount: number;
  /** Capital restant dû après cette échéance. */ left?: number;
}
export interface LoanTable {
  rows: LoanTableRow[];
  borrowed?: number;
  rate?: number;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const MAX_AMOUNT = 1_000_000;
const money = (v: unknown, min: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= MAX_AMOUNT ? round2(v) : undefined;

/** Réponse de Gemini filtrée champ par champ : une ligne sans vraie date ou sans montant est écartée. */
export const sanitizeLoanTable = (raw: Record<string, unknown>): LoanTable => {
  const byDate = new Map<string, LoanTableRow>();
  for (const r of Array.isArray(raw.rows) ? raw.rows.slice(0, MAX_PAYMENTS * 2) : []) {
    if (!isObj(r) || !isISODay(r.date)) continue;
    const amount = money(r.amount, 0.01),
      left = money(r.left, 0);
    if (amount !== undefined) byDate.set(r.date, { date: r.date, amount, ...(left !== undefined ? { left } : {}) });
  }
  const borrowed = money(raw.borrowed, 0.01);
  const rate =
    typeof raw.rate === 'number' && Number.isFinite(raw.rate) && raw.rate >= 0 && raw.rate <= MAX_LOAN_RATE
      ? Math.round(raw.rate * 1000) / 1000
      : undefined;
  return {
    rows: [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)),
    ...(borrowed !== undefined ? { borrowed } : {}),
    ...(rate !== undefined ? { rate } : {}),
  };
};

export interface LoanTableReading {
  monthly: number;
  nextOn: string;
  count: number;
  capital?: number;
  rate?: number;
  /** Ce qui ne colle pas dans le tableau lu, à dire avant d'enregistrer. */
  warnings: string[];
}

const monthNumber = (iso: string) => {
  const d = parseISODate(iso);
  return d.getFullYear() * 12 + d.getMonth();
};

/** Ce que la fiche peut reprendre du tableau, vu d'aujourd'hui ; ou la raison de ne rien reprendre. */
export const readLoanTable = (
  { rows, borrowed, rate }: LoanTable,
  today: string,
): { ok: true; reading: LoanTableReading } | { ok: false; error: string } => {
  if (rows.length === 0)
    return {
      ok: false,
      error:
        "Aucune échéance lisible dans ce document. Choisissez le tableau d'amortissement, ou remplissez la fiche à la main.",
    };
  const first = rows.findIndex(r => r.date >= today);
  if (first < 0)
    return {
      ok: false,
      error: "Toutes les échéances de ce tableau sont passées. S'il manque des pages, choisissez le document complet.",
    };
  const ahead = rows.slice(first).slice(0, MAX_PAYMENTS);
  const head = must(ahead[0], 'la prochaine échéance');
  const { date: nextOn, amount: monthly } = head;
  const last = ahead.at(-1) ?? head;
  const previous = first > 0 ? rows[first - 1] : undefined;
  const warnings: string[] = [];
  // Une mensualité par mois : depuis la ligne d'avant (sinon depuis aujourd'hui) jusqu'à la dernière.
  const sincePrevious = monthNumber(nextOn) - monthNumber(previous?.date ?? today);
  const missing = monthNumber(last.date) - monthNumber(nextOn) + 1 !== ahead.length || sincePrevious > 1;
  if (missing || (last.left ?? 0) > 1)
    warnings.push(
      'Des échéances semblent manquer : vérifiez le prochain prélèvement et le nombre de mensualités sur le document.',
    );
  const other = ahead.slice(1, -1).find(r => Math.abs(r.amount - monthly) > 0.02);
  if (other)
    warnings.push(
      `La mensualité change en cours de route (${formatEUR(monthly)}, puis ${formatEUR(other.amount)}) : Pécule compte toujours la première.`,
    );
  const capital = previous ? previous.left : borrowed;
  const reading: LoanTableReading = { monthly, nextOn, count: ahead.length, warnings };
  // Capital et taux ne servent qu'ensemble, et seulement s'ils expliquent la mensualité.
  if (capital !== undefined && capital > 0 && rate !== undefined) {
    if (loanMonthlyCosts({ monthly, count: ahead.length, capital, rate }).ok) {
      reading.capital = capital;
      reading.rate = rate;
    } else
      warnings.push("Le capital restant et le taux lus n'expliquent pas la mensualité : ils n'ont pas été repris.");
  }
  return { ok: true, reading };
};
