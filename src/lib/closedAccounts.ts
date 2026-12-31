// Comptes supprimés de Pécule : ce qu'il en reste pour les bilans (AUDIT-FIN-16). Sans eux, l'autre
// moitié d'un virement interne passait pour un versement ou un retrait, et l'argent qu'ils ont
// contenu disparaissait des soldes passés. Aucun écran de comptes ne les montre : seuls les calculs
// qui racontent le PASSÉ les lisent (withClosedAccounts).
import type { AccountMovement, GlobalAppData, SavingsAccount } from '../types';
import { accountStart } from './finance/balanceAt';
import { isSavingsAccount } from './finance/savings';
import { type Cents, ZERO, fromCents, minus, opposite, plus, signedCents, smallest, toCents } from './cents';

type WithClosed = Partial<Pick<GlobalAppData, 'accounts' | 'closedAccounts'>>;

/** Comptes d'aujourd'hui et comptes supprimés : pour l'épargne d'un mois passé, un solde passé, une série. */
export const withClosedAccounts = ({ accounts = [], closedAccounts }: WithClosed): SavingsAccount[] =>
  closedAccounts && closedAccounts.length > 0 ? [...accounts, ...closedAccounts] : accounts;

/**
 * Ce qu'on garde d'un compte qu'on supprime, à 0 €, ou `null` s'il n'y a rien à garder.
 * - Vidé : tout son historique. Ses versements et ses retraits ont eu lieu, les mois passés ne changent pas.
 * - Avec de l'argent dessus : le supprimer efface cet argent et ses versements, comme la confirmation
 *   le dit. Restent ses virements avec vos autres comptes (`others`), pour qu'ils ne deviennent ni
 *   épargne ni retrait : l'argent parti d'ici y était avant, celui qui y est resté part ce jour-là.
 *   Seulement d'un compte d'épargne à un autre : un virement entre un livret et le compte courant EST
 *   un versement ou un retrait, il s'efface avec le livret et ne gêne pas les bilans de l'autre côté.
 */
export const closedRecord = (
  account: SavingsAccount,
  others: readonly SavingsAccount[],
  today: string,
): SavingsAccount | null => {
  if (account.movements.length === 0) return null;
  if (toCents(account.ownedAmount) === ZERO && toCents(account.parentalCapital) === ZERO) return account;
  if (!isSavingsAccount(account.type)) return null;
  const links = new Set(
    others.filter(a => isSavingsAccount(a.type)).flatMap(a => a.movements.flatMap(m => (m.linkId ? [m.linkId] : []))),
  );
  const legs = account.movements
    .filter(m => m.linkId && links.has(m.linkId))
    .sort((a, b) => a.date.localeCompare(b.date));
  const [firstLeg] = legs;
  if (!firstLeg) return null;
  let sum = ZERO,
    lowest = ZERO;
  for (const m of legs) {
    sum = plus(sum, signedCents(m));
    lowest = smallest(lowest, sum);
  }
  const left = minus(sum, lowest);
  const firstDay =
    accountStart(account) ?? account.movements.reduce((first, m) => (m.date < first ? m.date : first), firstLeg.date);
  const line = (
    id: string,
    date: string,
    amount: Cents,
    over: Pick<AccountMovement, 'label' | 'type'> & Partial<AccountMovement>,
  ): AccountMovement[] =>
    amount <= ZERO ? [] : [{ id: `${account.id}:${id}`, date, amount: fromCents(amount), ...over }];
  return {
    id: account.id,
    name: account.name,
    type: account.type,
    institution: account.institution,
    openingDate: firstDay,
    totalAmount: 0,
    ownedAmount: 0,
    parentalCapital: 0,
    movements: [
      ...line('before', firstDay, opposite(lowest), { label: 'Solde avant ces virements', type: 'IN', tag: 'initial' }),
      ...legs,
      ...line('closed', today, left, { label: 'Compte supprimé', type: 'OUT', kind: 'adjustment' }),
    ],
  };
};
