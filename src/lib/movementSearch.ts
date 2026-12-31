// Recherche dans les mouvements de tous les comptes : par libellé ou nom du compte (sans tenir
// compte des accents ni des majuscules), par montant (« 250 », « 13,50 ») ou par date
// (« 2026-09 », « 09/2026 », « 15/09/2026 »). Du plus récent au plus ancien.
import type { AccountMovement, SavingsAccount } from '../types';
import { must } from './must';
import { parseFrenchNumber } from './numbers';

export const normalizeSearch = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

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
  return accounts
    .flatMap(a => a.movements.map(m => ({ account: a, m })))
    .filter(({ m }) => direction === 'all' || m.type === direction)
    .filter(({ account, m }) => {
      if (isoFragment) return m.date.startsWith(isoFragment);
      if (amount !== null)
        return Math.abs(m.amount - amount) < 0.005 || String(m.amount).startsWith(q.replace(',', '.'));
      return normalizeSearch(m.label).includes(text) || normalizeSearch(account.name).includes(text);
    })
    .sort((x, y) => y.m.date.localeCompare(x.m.date));
};
