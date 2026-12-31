// Ce que Pécule remarque dans un relevé lu : prélèvements qui reviennent sans être suivis, prix
// d'un abonnement qui a changé, frais de la banque, virement de la paie. Calculs sur l'appareil,
// à partir des opérations déjà lues ; tout reste une proposition.
import type { BankFee, Expense, PayRecord, Subscription } from '../types';
import { daysBetween, parseISODate } from './dates';
import { isSubscriptionRunning } from './finance';
import { round2 } from './money';
import { must } from './must';
import { savingsMonthOf, savingsMonthOfPay } from './payCalendar';
import { type StatementData, type StatementMovement } from './statementImport';
import { isValidDay } from './wishes';
import { normalizeLabel } from './labels';

// Mots des banques, qui ne disent pas chez qui l'argent part.
const NOISE = new Set(
  (
    'cb carte card prlv prelevement prelevements sepa paiement achat facture fact recurrent vers des les par num ref mandat emetteur ' +
    'europe sas sarl com www net bis echeance internet france payment paypal europeen core rcur frst ics rum motif pour chez mensuel mensuelle abonnement'
  ).split(' '),
);
const significantWords = (label: string): string[] =>
  normalizeLabel(label)
    .split(' ')
    .filter(w => w.length >= 3 && !/\d/.test(w) && !NOISE.has(w));
/** Deux premiers mots utiles : « PRLV SEPA SALLE DE SPORT 0042 » → « salle sport ». */
const merchantKey = (label: string): string => significantWords(label).slice(0, 2).join(' ');
const hasCommonWord = (a: string, b: string): boolean => {
  const x = new Set(significantWords(a));
  return significantWords(b).some(w => x.has(w));
};
const isDirectDebit = (label: string): boolean => /\b(prlv|prelevement)\b/.test(normalizeLabel(label));

// Ni abonnement, ni frais : impôts, épargne, virements, retraits, échéances de prêt.
const NOT_A_SUBSCRIPTION = /\b(dgfip|impots?|tresor|urssaf|vir|virement|epargne|livret|retrait|dab|pret|credit)\b/;
const FEE = new RegExp(
  [
    '\\bagios\\b',
    '\\btenue de compte\\b',
    '\\binterets debiteurs\\b',
    '\\bcommissions?( d)? (intervention|change|mouvement|retrait)',
    '\\bfrais (bancaires?|banque|carte|cb|compte|tenue|gestion|rejet|change|retraits?|virements?|incident|op|prlv|sur|d (intervention|irregularites?))\\b',
    '\\bcotis(ation)?s? (carte|cb|visa|mastercard|compte|formule|offre|esprit|pack|bancaire)\\b',
  ].join('|'),
);
export const isBankFeeLabel = (label: string): boolean => FEE.test(normalizeLabel(label));

const outs = (data: StatementData): StatementMovement[] =>
  data.accounts.flatMap(a => a.movements.filter(m => m.type === 'OUT'));
const byDate = (a: { date: string }, b: { date: string }) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

export interface FoundSubscription {
  key: string;
  name: string;
  amount: number;
  /** Dernier prélèvement vu. */
  date: string;
  /** Vu plusieurs mois de suite ; sinon, un prélèvement vu une seule fois. */
  repeated: boolean;
}
export interface FoundPriceChange {
  sub: Subscription;
  from: number;
  to: number;
  date: string;
}

/** Nom lisible : « PRLV SEPA SALLE DE SPORT 0042 » → « Salle de sport ». */
const merchantName = (label: string): string => {
  const kept = normalizeLabel(label)
    .split(' ')
    .filter(w => !/\d/.test(w) && !NOISE.has(w))
    .slice(0, 4);
  while (kept.length > 1 && must(kept.at(-1), 'le dernier mot').length < 3) kept.pop();
  return kept.join(' ').replace(/^./, c => c.toUpperCase());
};
/** Un mois d'intervalle, week-ends et jours fériés compris. */
const isMonthApart = (a: string, b: string) => {
  const d = daysBetween(parseISODate(a), parseISODate(b));
  return d >= 25 && d <= 36;
};
const CLOSE_AMOUNT = 0.25;

const merchants = (data: StatementData): { key: string; ops: StatementMovement[] }[] => {
  const groups = new Map<string, StatementMovement[]>();
  for (const m of outs(data)) {
    const key = merchantKey(m.label);
    if (!key || isBankFeeLabel(m.label) || NOT_A_SUBSCRIPTION.test(normalizeLabel(m.label))) continue;
    groups.set(key, [...(groups.get(key) ?? []), m]);
  }
  return [...groups].map(([key, ops]) => ({ key, ops: ops.sort(byDate) }));
};

/**
 * Prélèvements qui reviennent sans être suivis : vus à un mois d'intervalle pour un montant
 * proche, ou un « prélèvement » vu une fois (relevé d'un seul mois). Écartés : ce qui porte le
 * nom d'un abonnement ou d'une charge connue, ou son montant exact.
 */
export const findUntrackedCharges = (
  data: StatementData,
  known: { subscriptions: Subscription[]; expenses: Expense[] },
): FoundSubscription[] => {
  const tracked = [...known.subscriptions, ...known.expenses];
  return merchants(data)
    .flatMap(({ key, ops }): FoundSubscription[] => {
      const last = ops.at(-1);
      if (!last) return [];
      const regular =
        ops.length >= 2 &&
        ops.every((m, i) => {
          const before = ops[i - 1];
          return (
            !before ||
            (isMonthApart(before.date, m.date) && Math.abs(m.amount - before.amount) <= CLOSE_AMOUNT * m.amount)
          );
        });
      if (!regular && !(ops.length === 1 && isDirectDebit(last.label))) return [];
      if (tracked.some(t => hasCommonWord(t.name, last.label) || Math.abs(t.amount - last.amount) < 0.005)) return [];
      return [{ key, name: merchantName(last.label), amount: last.amount, date: last.date, repeated: regular }];
    })
    .sort((a, b) => b.amount - a.amount);
};

/** Abonnement reconnu par son nom, prélevé pour un autre montant (hausse ou baisse, jamais du simple au double). */
export const findPriceChanges = (data: StatementData, subscriptions: Subscription[]): FoundPriceChange[] => {
  const groups = merchants(data);
  return subscriptions.flatMap((sub): FoundPriceChange[] => {
    const op = groups
      .filter(g => g.ops.slice(0, 1).some(first => hasCommonWord(sub.name, first.label)))
      .flatMap(g => g.ops)
      .sort(byDate)
      .at(-1);
    if (!op || !isSubscriptionRunning(sub, parseISODate(op.date)) || Math.abs(op.amount - sub.amount) < 0.1) return [];
    const ratio = op.amount / sub.amount;
    // Déjà corrigé depuis ce prélèvement : l'ancien prix du relevé n'est pas une nouvelle.
    if (ratio < 0.5 || ratio > 2 || (sub.priceHistory ?? []).some(h => h.date >= op.date)) return [];
    return [{ sub, from: sub.amount, to: op.amount, date: op.date }];
  });
};

// ---------------------------------------------------------------------------
// Frais de la banque
// ---------------------------------------------------------------------------

const feeKey = (f: Pick<BankFee, 'date' | 'label' | 'amount'>) => `${f.date}|${f.amount}|${normalizeLabel(f.label)}`;
export const findBankFees = (data: StatementData): Omit<BankFee, 'id'>[] =>
  outs(data)
    .filter(m => isBankFeeLabel(m.label))
    .sort(byDate)
    .map(m => ({ date: m.date, label: m.label, amount: m.amount }));
/** Frais du relevé pas encore notés (le même relevé lu deux fois ne compte qu'une fois). */
export const newBankFees = (found: Omit<BankFee, 'id'>[], noted: BankFee[] = []): Omit<BankFee, 'id'>[] => {
  const left = new Map<string, number>();
  for (const f of noted) left.set(feeKey(f), (left.get(feeKey(f)) ?? 0) + 1);
  return found.filter(f => {
    const n = left.get(feeKey(f)) ?? 0;
    if (n > 0) left.set(feeKey(f), n - 1);
    return n === 0;
  });
};
export const feesOfYear = (fees: Pick<BankFee, 'date' | 'amount'>[], year: number): number =>
  round2(fees.filter(f => f.date.startsWith(`${year}-`)).reduce((s, f) => s + f.amount, 0));
export const sanitizeBankFees = (raw: unknown): BankFee[] | undefined => {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  return raw.flatMap((e): BankFee[] => {
    const f = e as Partial<BankFee> | null;
    if (!f || typeof f !== 'object' || typeof f.id !== 'string' || !f.id || seen.has(f.id) || !isValidDay(f.date))
      return [];
    if (typeof f.amount !== 'number' || !Number.isFinite(f.amount) || !(f.amount > 0)) return [];
    seen.add(f.id);
    return [
      {
        ...f,
        id: f.id,
        date: f.date,
        amount: round2(f.amount),
        label: typeof f.label === 'string' && f.label.trim() ? f.label.trim() : 'Frais',
      },
    ];
  });
};

// ---------------------------------------------------------------------------
// Paie
// ---------------------------------------------------------------------------

export interface FoundPay {
  date: string;
  amount: number;
  label: string;
  /** Écart avec la paie habituelle, s'il sort de l'ordinaire. */
  unusual?: number;
}
const SALARY = /\b(salaires?|paie|paye|remuneration|traitement)\b/;
const OWN_TRANSFER = /\b(epargne|livret|remboursement|remb|cpam|caf|ameli|mutuelle)\b/;
/** Écart qui mérite une question : 50 € et 5 % de la paie habituelle. */
const isUnusual = (gap: number, expected: number) => Math.abs(gap) >= Math.max(50, expected * 0.05);

/** Dernier virement de salaire du relevé, s'il n'est pas déjà noté : par son libellé, sinon par son montant. */
export const findPay = (
  data: StatementData,
  input: { pays: PayRecord[]; expected: number; today: string; paydayDay?: number },
): FoundPay | null => {
  const { pays, expected, today } = input;
  const declared = pays.filter(p => p.kind !== 'extra');
  const candidates = data.accounts
    .flatMap(a => a.movements)
    .filter(m => {
      if (m.type !== 'IN' || m.date > today) return false;
      const label = normalizeLabel(m.label);
      const named = SALARY.test(label) && (expected <= 0 || m.amount >= expected * 0.3);
      const sameAmount =
        expected > 0 &&
        /\b(vir|virement)\b/.test(label) &&
        !OWN_TRANSFER.test(label) &&
        Math.abs(m.amount - expected) <= expected * 0.15;
      return (
        (named || sameAmount) && !declared.some(p => savingsMonthOfPay(p) === savingsMonthOf(m.date, input.paydayDay))
      );
    })
    .sort(byDate);
  const m = candidates.at(-1);
  if (!m) return null;
  const gap = round2(m.amount - expected);
  return {
    date: m.date,
    amount: m.amount,
    label: m.label,
    ...(expected > 0 && isUnusual(gap, expected) ? { unusual: gap } : {}),
  };
};
