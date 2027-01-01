// Corriger un mouvement sans le supprimer : montant, date, libellé. Ce qui lui est attaché suit : l'autre
// moitié d'un virement, la ligne de la paie, les versements cumulés d'un placement (AUDIT-PROD-04).
import type { AccountMovement, PayRecord, SavingsAccount } from '../../types';
import {
  isRestitutionMovement,
  livePayIdsOf,
  negativeAfter,
  prepareAccountsUndo,
  replaceMovement,
} from '../accountOps';
import { ZERO, fromCents, toCents } from '../cents';
import { isISODay, parseISODate } from '../dates';
import { isBalanceReading, isStartingBalance } from '../finance';
import { formatEUR, frenchDay } from '../format';
import { CHECK_CURRENT_NOTE } from './pay';
import { fail, type CommandResult, type CommandState, type UndoResult } from './types';

export interface MovementEdit {
  accountId: string;
  movementId: string;
  amount: number;
  date: string;
  label: string;
}

const find = (accounts: SavingsAccount[], accountId: string, movementId: string) =>
  accounts.find(a => a.id === accountId)?.movements.find(m => m.id === movementId);

/**
 * Pourquoi le montant et la date de ce mouvement ne se corrigent pas à la main (le libellé, lui, se change
 * toujours) ; `null` : ils se corrigent. Un solde lu à la banque, ce que la clôture a noté dessus et un solde
 * de départ se tiennent avec d'autres lignes : les changer seuls rendrait un solde faux.
 */
export const editLock = (
  state: Pick<CommandState, 'accounts' | 'closedAccounts'>,
  accountId: string,
  movementId: string,
): string | null => {
  const account = state.accounts.find(a => a.id === accountId);
  const m = find(state.accounts, accountId, movementId);
  if (!account || !m) return null;
  if (isStartingBalance(m))
    return 'Un solde de départ ne se corrige pas ici : corrigez le solde du compte dans sa fiche.';
  if (isBalanceReading(m) || m.groupId || m.correctionOf)
    return 'Ce montant vient d’un solde lu à la banque : corrigez-le avec « Actualiser ».';
  if (account.movements.some(x => x.correctionOf === m.id || x.rereadOf?.includes(m.id)))
    return 'La clôture de l’année s’appuie sur ce mouvement : son montant et sa date ne changent plus.';
  if (m.linkId) {
    const gone = (state.closedAccounts ?? []).find(a => a.movements.some(x => x.linkId === m.linkId));
    if (gone) return `L’autre moitié de ce virement est sur « ${gone.name} », supprimé de Pécule.`;
  }
  return null;
};

/** Lignes de paie dont le versement est ce mouvement, à leur nouveau montant. */
const withPaidAmount = (pays: PayRecord[], movementId: string, from: number, to: number): PayRecord[] =>
  pays.map(p => {
    const key = Object.keys(p.done).find(k => p.done[k]?.movementId === movementId);
    const entry = key === undefined ? undefined : p.done[key];
    return key === undefined || !entry || toCents(entry.amount) !== toCents(from)
      ? p
      : { ...p, done: { ...p.done, [key]: { ...entry, amount: to } } };
  });

export const editMovement = (state: CommandState, req: MovementEdit): CommandResult => {
  const m = find(state.accounts, req.accountId, req.movementId);
  if (!m) return fail('not-found', 'Mouvement introuvable.');
  if (isRestitutionMovement(m)) return fail('forbidden', "Ce mouvement s'annule depuis Part parentale.");
  const label = req.label.trim() || m.label;
  const amount = fromCents(toCents(req.amount));
  if (!Number.isFinite(amount) || toCents(amount) <= ZERO) return fail('invalid', 'Montant invalide.');
  if (!isISODay(req.date)) return fail('invalid', 'Date invalide.');
  const sameAmount = toCents(amount) === toCents(m.amount);
  const sameDate = req.date === m.date;
  if (sameAmount && sameDate && label === m.label) return fail('nothing-to-do', 'Rien n’a changé.');
  const lock = sameAmount && sameDate ? null : editLock(state, req.accountId, req.movementId);
  if (lock) return fail('forbidden', lock);

  // Les deux moitiés d'un virement gardent le même montant et la même date ; chacune garde son nom.
  const touched = (a: SavingsAccount, x: AccountMovement) =>
    a.id === req.accountId && x.id === m.id ? true : !!m.linkId && x.linkId === m.linkId;
  const accounts: SavingsAccount[] = [];
  for (const a of state.accounts) {
    const old = a.movements.find(x => touched(a, x));
    if (!old) {
      accounts.push(a);
      continue;
    }
    const next = { ...old, amount, date: req.date, label: old.id === m.id ? label : old.label };
    const replaced = replaceMovement(a, old, next);
    if (!replaced)
      return fail(
        'forbidden',
        `Pécule ne peut pas retrouver les versements cumulés de ${a.name} d'avant ce retrait : supprimez-le, puis notez-le de nouveau.`,
      );
    if (toCents(replaced.parentalCapital) < ZERO)
      return fail('forbidden', `La part de vos parents sur ${a.name} deviendrait négative.`);
    accounts.push(replaced);
  }
  const negative = negativeAfter(accounts, state.accounts);
  if (negative)
    return fail(
      'forbidden',
      `Votre part sur ${negative.name} passerait à ${formatEUR(negative.ownedAmount, 2)} : vérifiez le montant.`,
    );

  const pays = state.pays ?? [];
  const nextPays = m.payId && !sameAmount ? withPaidAmount(pays, m.id, m.amount, amount) : pays;
  const paysChanged = nextPays.some((p, i) => p !== pays[i]);
  // « Tout est fait » a posé le compte courant d'après l'ancien montant : il est peut-être à relire.
  const checkCurrent = nextPays.some((p, i) => p !== pays[i] && !!p.currentReading);
  const undoAccounts = prepareAccountsUndo(state.accounts, accounts);
  const account = accounts.find(a => a.id === req.accountId);
  const changes = [
    ...(sameAmount ? [] : [`${formatEUR(m.amount)} → ${formatEUR(amount)}`]),
    ...(sameDate ? [] : [frenchDay(parseISODate(req.date))]),
  ];
  return {
    ok: true,
    next: { accounts, ...(paysChanged ? { pays: nextPays } : {}) },
    message: `« ${label} » corrigé${changes.length > 0 ? ` : ${changes.join(', ')}` : ''}${
      sameAmount || !account ? '' : `. Solde de ${account.name} : ${formatEUR(account.totalAmount)}`
    }${checkCurrent ? CHECK_CURRENT_NOTE : ''}`,
    undo: (current): UndoResult => {
      const r = undoAccounts(current.accounts, livePayIdsOf(current));
      if (!r.ok) return r;
      if (!paysChanged) return { accounts: r.accounts };
      const back = current.pays === nextPays ? pays : withPaidAmount(current.pays ?? [], m.id, amount, m.amount);
      return { accounts: r.accounts, pays: back };
    },
  };
};
