// Recherche dans les mouvements de tous les comptes : par libellé ou nom du compte (sans tenir
// compte des accents ni des majuscules), par montant (« 250 », « 13,50 ») ou par date
// (« 2026-09 », « 09/2026 », « 15/09/2026 »). Du plus récent au plus ancien.
import type { AccountMovement, SavingsAccount } from '../types';
import { must } from './must';
import { signedAmount, sumEuros } from './money';
import { compareText } from './compareText';
import { parseFrenchNumber } from './numbers';

export const normalizeSearch = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/** Libellé prêt à comparer, préparé une fois par mouvement : une frappe ne relit pas des milliers d'accents. */
const labels = new WeakMap<AccountMovement, string>();
const searchableLabel = (m: AccountMovement): string => {
  let label = labels.get(m);
  if (label === undefined) labels.set(m, (label = normalizeSearch(m.label)));
  return label;
};

/** « 15/09/2026 » → « 2026-09-15 », « 09/2026 » → « 2026-09 » ; sinon tel quel. */
const toIsoFragment = (q: string): string | null => {
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(q);
  if (m)
    return `${m[3]}-${must(m[2], 'le mois saisi').padStart(2, '0')}-${must(m[1], 'le jour saisi').padStart(2, '0')}`;
  m = /^(\d{1,2})\/(\d{4})$/.exec(q);
  if (m) return `${m[2]}-${must(m[1], 'le mois saisi').padStart(2, '0')}`;
  if (/^\d{4}(-\d{2}){0,2}$/.test(q)) return q;
  return null;
};

export type MovementDirection = 'all' | 'IN' | 'OUT';
export interface MovementHit {
  account: SavingsAccount;
  m: AccountMovement;
}

export const searchMovements = (
  accounts: SavingsAccount[],
  query: string,
  direction: MovementDirection = 'all',
): MovementHit[] => {
  const q = query.trim();
  if (!q) return [];
  const text = normalizeSearch(q);
  const isoFragment = toIsoFragment(q);
  const amount = isoFragment ? null : parseFrenchNumber(q);
  const digits = q.replace(',', '.');
  const matches = (m: AccountMovement): boolean => {
    if (isoFragment) return m.date.startsWith(isoFragment);
    if (amount !== null) return Math.abs(m.amount - amount) < 0.005 || String(m.amount).startsWith(digits);
    return searchableLabel(m).includes(text);
  };
  return accounts
    .flatMap(account => {
      // Le nom du compte répond pour tous ses mouvements : comparé une fois, pas une fois par ligne.
      const all = !isoFragment && amount === null && normalizeSearch(account.name).includes(text);
      return account.movements
        .filter(m => (direction === 'all' || m.type === direction) && (all || matches(m)))
        .map(m => ({ account, m }));
    })
    .sort((x, y) => compareText(y.m.date, x.m.date));
};

/** Solde net de VOTRE part : les mouvements de la part des parents n'y entrent pas. */
export const ownNet = (found: readonly { m: AccountMovement }[]): number =>
  sumEuros(found.filter(f => f.m.kind !== 'parental').map(f => signedAmount(f.m)));
