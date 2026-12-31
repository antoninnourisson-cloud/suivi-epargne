// Rembourser le prêt d'avance, ou garder l'argent placé : ce qu'un remboursement change, en mois et en
// euros. Un écart, jamais un conseil : les conditions et la décision restent à voir avec la banque.
// Après un remboursement, la mensualité reste la même et les dernières disparaissent (lib/loanTerms).
//
// Règles de l'emprunteur (crédit à la consommation) : remboursement possible en partie ou en totalité ;
// indemnité seulement au-delà de 10 000 € remboursés en 12 mois, 1 % au plus (0,5 % la dernière année).
// Source : https://www.service-public.gouv.fr/particuliers/vosdroits/F2451, lue le 30 décembre 2026.
import { type Cents, ZERO, atLeastZero, fromCents, minus, plus, smallest, toCents } from './cents';
import { elideDe, formatEUR, formatMonth } from './format';
import { loanPayments } from './loan';
import { amortize, type LoanWithTerms } from './loanTerms';
import { must } from './must';

/** Au-dessus de ce montant remboursé en 12 mois, la banque peut demander une indemnité. */
export const PREPAY_FEE_FROM = 10_000;

export interface LoanPrepay {
  /** Vraiment remboursé : jamais plus que le capital restant dû ce jour-là. */
  repaid: number;
  /** Ce que vos mensualités ne prélèvent plus, à leur date ; celles de vos parents n'y sont pas. */
  relief: { date: string; amount: number }[];
  /** Dernière mensualité, avant et après ; `undefined` : plus aucune. */
  previousEndsOn: string;
  endsOn?: string;
  /** Mensualités en moins, dont celles de vos parents. */
  removed: number;
  parentsRemoved: number;
  /** Intérêts et assurance que le prêt ne prend plus. */
  costSaved: number;
}

/** Rembourser `amount` € le jour `date`, avant la mensualité du même jour. `undefined` : le prêt est déjà fini. */
export const prepayLoan = (loan: LoanWithTerms, date: string, amount: number): LoanPrepay | undefined => {
  const payments = loanPayments(loan);
  const at = payments.findIndex(p => p.date >= date);
  if (at < 0) return undefined;
  const base = amortize(loan);
  const repaid = smallest(atLeastZero(toCents(amount)), must(base[at], 'la mensualité remboursée').before);
  const next = amortize(loan, at, repaid);
  // Chaque mensualité, avant et après le remboursement.
  const rows = payments.map((p, i) => ({
    ...p,
    was: must(base[i], 'la mensualité prévue').amount,
    now: must(next[i], 'la mensualité recalculée').amount,
  }));
  const gone = rows.filter(r => r.was > ZERO && r.now === ZERO);
  const lastKept = rows.filter(r => r.date >= date && r.now > ZERO).at(-1);
  const total = (rows: { amount: Cents }[]) => plus(...rows.map(r => r.amount));
  return {
    repaid: fromCents(repaid),
    relief: rows.flatMap(r =>
      r.by !== 'parents' && r.was !== r.now ? [{ date: r.date, amount: fromCents(minus(r.was, r.now)) }] : [],
    ),
    previousEndsOn: must(payments.at(-1), 'la dernière mensualité').date,
    ...(lastKept ? { endsOn: lastKept.date } : {}),
    removed: gone.length,
    parentsRemoved: gone.filter(p => p.by === 'parents').length,
    costSaved: fromCents(minus(total(base), total(next), repaid)),
  };
};

/** Ce que l'écran « Et si… » dit d'un remboursement d'avance : ce qu'il change, l'écart, et ce qui n'est pas compté. */
export const prepayTexts = (
  p: LoanPrepay & { month: number; gapAtEnd: number; endMonth: number },
  horizon: number,
): { effect: string; gap: string; notes: string[] } => {
  const month = (iso: string) => formatMonth(iso.slice(0, 7), true);
  const when = p.month === 1 ? 'dans un mois' : `dans ${p.month} mois`;
  const end = !p.endsOn
    ? `le prêt serait fini, au lieu ${elideDe(month(p.previousEndsOn))}`
    : p.endsOn === p.previousEndsOn
      ? `la dernière mensualité, en ${month(p.endsOn)}, serait plus petite`
      : `dernière mensualité en ${month(p.endsOn)} au lieu ${elideDe(month(p.previousEndsOn))}`;
  if (p.repaid < 0.01)
    return { effect: `Rien à rembourser ${when} : il n'y aurait plus d'argent disponible.`, gap: '', notes: [] };
  const gap = Math.round(p.gapAtEnd);
  const lost = Math.round(p.costSaved - p.gapAtEnd);
  // Des mensualités de vos parents en moins : leur part de l'écart ne vous revient pas, le détail serait faux.
  const detail =
    p.parentsRemoved > 0
      ? ''
      : ` : ${formatEUR(p.costSaved, 0)} d'intérêts et d'assurance en moins sur le prêt${lost >= 1 ? `, ${formatEUR(lost, 0)} de moins gagnés sur votre épargne` : ''}`;
  return {
    effect: `${formatEUR(p.repaid)} remboursés ${when} : ${end}.`,
    gap:
      gap === 0
        ? `Une fois le prêt fini, vous auriez autant qu'en gardant cet argent placé, à 1 € près${detail}.`
        : `Une fois le prêt fini, vous auriez ${formatEUR(Math.abs(gap), 0)} de ${gap > 0 ? 'plus' : 'moins'} qu'en gardant cet argent placé${detail}.`,
    notes: [
      ...(p.parentsRemoved > 0
        ? [`Vos parents paieraient aussi ${p.parentsRemoved} mensualité${p.parentsRemoved > 1 ? 's' : ''} de moins.`]
        : []),
      ...(p.endMonth > horizon ? ["La courbe s'arrête avant la fin du prêt : c'est cet écart-ci qui compte."] : []),
      ...(p.repaid > PREPAY_FEE_FROM
        ? [
            `Au-delà de ${formatEUR(PREPAY_FEE_FROM, 0)} remboursés en 12 mois, la banque peut demander une indemnité, 1 % au plus. Elle n'est pas comptée ici.`,
          ]
        : []),
      'Calcul fait en mettant de côté les mensualités évitées. Les conditions sont à demander à votre banque.',
    ],
  };
};
