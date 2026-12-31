// Capture d'écran des soldes (app de la banque) et facture d'un abonnement, lues par Gemini
// (services/captureReader) : filtrage des réponses et mise en forme pour les écrans, qui
// attendent toujours votre validation. Fonctions pures.
import type { SavingsAccount, SubscriptionFrequency } from '../types';
import { toInputAmount } from './format';
import { round2 } from './money';
import { maskAccountNumbers, proposeMapping, sanitizeStatement, type StatementData } from './statementImport';
import { isValidDay } from './wishes';

/** Réponse de Gemini → comptes et soldes, avec les mêmes garde-fous qu'un relevé (numéros masqués). */
export const sanitizeBalances = (raw: unknown): StatementData => {
  const r = raw && typeof raw === 'object' ? (raw as { bank?: unknown; accounts?: unknown }) : {};
  const accounts = Array.isArray(r.accounts) ? r.accounts : [];
  return sanitizeStatement({
    bank: r.bank,
    accounts: accounts.map(a => {
      const x = (a ?? {}) as Record<string, unknown>;
      return { name: x.name, numberEnd: x.numberEnd, closingBalance: x.balance };
    }),
  });
};

export interface CapturedBalance {
  accountId: string;
  total: number;
}
/** Solde lu pour chacun de vos comptes reconnus ; les autres gardent leur nom, pour le dire. */
export const matchBalances = (
  data: StatementData,
  accounts: SavingsAccount[],
): { found: CapturedBalance[]; unknown: string[] } => {
  const mapping = proposeMapping(data, accounts);
  const found: CapturedBalance[] = [],
    unknown: string[] = [];
  data.accounts.forEach((s, i) => {
    const id = mapping[i];
    if (id && s.closingBalance !== undefined) found.push({ accountId: id, total: s.closingBalance });
    else unknown.push(s.name);
  });
  return { found, unknown };
};

export interface BillData {
  name?: string;
  amount?: number;
  frequency?: SubscriptionFrequency;
  date?: string;
}
const FREQUENCIES: readonly SubscriptionFrequency[] = ['weekly', 'monthly', 'quarterly', 'semiannual', 'yearly'];
const MAX_BILL = 20_000;
/** Facture : nom, montant d'un prélèvement, régularité, date. Ce qui est illisible reste vide. */
export const sanitizeBill = (raw: unknown): BillData => {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const name = typeof r.name === 'string' ? maskAccountNumbers(r.name).slice(0, 60) : '';
  const frequency =
    typeof r.frequency === 'string' ? FREQUENCIES.find(f => f === String(r.frequency).toLowerCase()) : undefined;
  return {
    ...(name ? { name } : {}),
    ...(typeof r.amount === 'number' && Number.isFinite(r.amount) && round2(r.amount) > 0 && r.amount <= MAX_BILL
      ? { amount: round2(r.amount) }
      : {}),
    ...(frequency ? { frequency } : {}),
    ...(isValidDay(r.date) ? { date: r.date } : {}),
  };
};
/** Champs du formulaire d'abonnement remplis par la facture. */
export const billToForm = (
  b: BillData,
): { name?: string; amount?: string; frequency?: SubscriptionFrequency; anchorDate?: string } => ({
  ...(b.name ? { name: b.name } : {}),
  ...(b.amount !== undefined ? { amount: toInputAmount(b.amount) } : {}),
  ...(b.frequency ? { frequency: b.frequency } : {}),
  ...(b.date ? { anchorDate: b.date } : {}),
});
