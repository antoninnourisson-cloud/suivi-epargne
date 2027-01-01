// Lignes du journal : mouvements, changements de taux et restitution, du plus récent au plus ancien, et ce
// qu'en gardent la recherche et les filtres. Aucun affichage ici.
import type { AccountMovement, ParentalRestitution, SavingsAccount } from '../../types';
import { isRestitutionMovement } from '../../lib/accountOps';
import { compareText } from '../../lib/compareText';
import { asksIfInterest, countsAsInterest, isInitialBalance, KEPT_LABEL } from '../../lib/finance';
import { formatRate } from '../../lib/format';
import { signedAmount } from '../../lib/money';
import { movementMatcher, type Searchable } from '../../lib/movementSearch';
import { movementTone, type MoneyTone } from '../../lib/movementTone';

export type EntryKind =
  'own' | 'interest' | 'parental' | 'valuation' | 'initial' | 'rate' | 'restitution' | 'adjustment';

export interface JournalEntry {
  key: string;
  date: string;
  account?: SavingsAccount;
  kind: EntryKind;
  title: string;
  amount?: number; // signé
  /** Ni un gain ni une perte (capital rendu aux parents) : montant sans couleur de sens. */
  tone?: MoneyTone;
  movement?: AccountMovement;
  /** Ce que la recherche lit. */
  text: Searchable;
  /** Date de l'entrée de l'historique des taux. */
  rateEntryDate?: string;
  canRevertRate?: boolean;
}

export const movementKey = (accountId: string, movementId: string) => `m-${accountId}-${movementId}`;

const kindOf = (m: AccountMovement): EntryKind => {
  if (m.kind === 'parental' || m.kind === 'valuation') return m.kind;
  if (countsAsInterest(m)) return 'interest';
  if (m.kind) return 'adjustment';
  return isInitialBalance(m) ? 'initial' : 'own';
};

export const journalEntries = (accounts: SavingsAccount[], restitution?: ParentalRestitution): JournalEntry[] => {
  const out: JournalEntry[] = [];
  for (const a of accounts) {
    for (const m of a.movements) {
      out.push({
        key: movementKey(a.id, m.id),
        date: m.date,
        account: a,
        kind: kindOf(m),
        title: m.label,
        amount: signedAmount(m),
        movement: m,
        text: m,
        tone: movementTone(m),
      });
    }
    // Historique des taux : une entrée { date, rate } = « rate » courait jusqu'à « date ».
    const hist = [...(a.rateHistory || [])].sort((x, y) => x.date.localeCompare(y.date));
    hist.forEach((h, i) => {
      const next = hist[i + 1]?.rate ?? a.interestRate ?? 0;
      const title = `Taux : ${formatRate(h.rate)} → ${formatRate(next)}`;
      out.push({
        key: `r-${a.id}-${h.date}`,
        date: h.date,
        account: a,
        kind: 'rate',
        title,
        text: { date: h.date, label: title, amount: Number.NaN },
        rateEntryDate: h.date,
        canRevertRate: i === hist.length - 1,
      });
    });
  }
  // Le relevé global décrit les mêmes sorties : une ligne seulement si aucun compte ne les porte
  // (ancien fichier, ou comptes supprimés depuis).
  if (restitution?.done && !accounts.some(a => a.movements.some(isRestitutionMovement))) {
    const total = restitution.done.accounts.reduce((s, x) => s + x.amount, 0);
    const title = restitution.done.kept ? KEPT_LABEL : 'Restitution du capital de vos parents';
    out.push({
      key: 'restitution',
      date: restitution.done.date,
      kind: 'restitution',
      title,
      text: { date: restitution.done.date, label: title, amount: total },
      amount: restitution.done.kept ? total : -total,
    });
  }
  // Comparaison directe, sans localeCompare : dates et identifiants n'ont pas d'accents, et la liste peut être longue.
  return out.sort((x, y) => compareText(y.date, x.date) || compareText(x.key, y.key));
};

export type JournalType = 'all' | 'in' | 'out' | 'own' | 'parental' | 'valuation' | 'rates';
export interface JournalFilters {
  query: string;
  type: JournalType;
  accountId: string;
  /** Début de date : « 2026 », « 2026-09 » ; vide : toutes. */
  period: string;
}
export const NO_FILTER: JournalFilters = { query: '', type: 'all', accountId: '', period: '' };
export const isFiltered = (f: JournalFilters): boolean =>
  f.query.trim() !== '' || f.type !== 'all' || f.accountId !== '' || f.period !== '';

const OF_TYPE: Record<JournalType, (e: JournalEntry) => boolean> = {
  all: () => true,
  in: e => e.movement?.type === 'IN',
  out: e => e.movement?.type === 'OUT',
  own: e => e.kind === 'own' || e.kind === 'initial' || e.kind === 'adjustment' || e.kind === 'interest',
  parental: e => e.kind === 'parental' || e.kind === 'restitution',
  valuation: e => e.kind === 'valuation',
  rates: e => e.kind === 'rate',
};

/** Les filtres se cumulent avec la recherche. */
export const filterEntries = (entries: JournalEntry[], f: JournalFilters): JournalEntry[] => {
  if (!isFiltered(f)) return entries;
  const matcher = movementMatcher(f.query);
  const byAccount = new Map<string | undefined, (m: Searchable) => boolean>();
  const found = (e: JournalEntry): boolean => {
    if (!matcher) return true;
    let test = byAccount.get(e.account?.id);
    if (!test) byAccount.set(e.account?.id, (test = matcher(e.account?.name ?? '')));
    return test(e.text);
  };
  return entries.filter(
    e =>
      (!f.accountId || e.account?.id === f.accountId) && e.date.startsWith(f.period) && OF_TYPE[f.type](e) && found(e),
  );
};

/** Mouvements dont le libellé parle d'intérêts, et que rien d'autre ne range : la question reste à poser. */
export const entriesToAsk = (entries: JournalEntry[]): JournalEntry[] =>
  entries.filter(e => e.movement && asksIfInterest(e.movement));

/** Années présentes, la plus récente d'abord. */
export const yearsOf = (entries: JournalEntry[]): string[] => [...new Set(entries.map(e => e.date.slice(0, 4)))];
