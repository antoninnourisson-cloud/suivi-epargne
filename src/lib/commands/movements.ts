// Suppression et annulation de mouvements : le solde est recalculé par applyMovement et
// l'annulation remet les seuls mouvements retirés par cette commande (sans écraser les
// suppressions, renommages ou virements faits depuis).
import type { AccountMovement, SavingsAccount } from '../../types';
import {
  CancellingGroup,
  isRestitutionMovement,
  livePayIdsOf,
  prepareAccountsUndo,
  removeMovements,
} from '../accountOps';
import { readingLines } from '../finance';
import { EPS, signedAmount, round2 } from '../money';
import { formatEUR } from '../format';
import { CommandResult, CommandState, fail, type UndoResult } from './types';

export type MovementLeg = { accountId: string; movement: AccountMovement };

/**
 * Toutes les lignes qu'une suppression retire : un virement interne en compte deux (le OUT
 * côté source et le IN côté destination, appariés par `linkId`) ; une saisie de la clôture dont
 * les lignes se compensent (`groupId`) part en entier, sinon le solde relu deviendrait faux ; un
 * solde relu part avec ce que la clôture a repris dessus (readingLines) ; un versement part avec ses
 * corrections, et ce qui les compense, sinon elles retireraient un argent qui n'est plus là (l'inverse
 * non : une correction supprimée seule rend le versement entier). Vide si le mouvement n'existe plus.
 */
const collectMovementLegs = (accounts: SavingsAccount[], accountId: string, movementId: string): MovementLeg[] => {
  const account = accounts.find(a => a.id === accountId);
  const movement = account?.movements.find(m => m.id === movementId);
  if (!account || !movement) return [];
  const { linkId, groupId } = movement;
  if (linkId)
    return accounts.flatMap(acc =>
      acc.movements.filter(m => m.linkId === linkId).map(m => ({ accountId: acc.id, movement: m })),
    );
  const own = groupId
    ? account.movements.filter(m => m.groupId === groupId)
    : readingLines(account.movements, movement);
  const corrections = account.movements.filter(m => m.correctionOf === movement.id);
  const lines =
    corrections.length === 0
      ? own
      : account.movements.filter(
          m => own.includes(m) || corrections.some(c => c.id === m.id || (c.groupId && c.groupId === m.groupId)),
        );
  return lines.map(m => ({ accountId, movement: m }));
};

const RESTITUTION_DELETE_ERROR = "La restitution s'annule depuis Part parentale.";
const KEPT_DELETE_ERROR = "L'argent gardé s'annule depuis Part parentale.";

/** Premier compte dont la part propre deviendrait négative (et ne l'était pas déjà). */
const negativeAfter = (after: SavingsAccount[], before: SavingsAccount[]) =>
  after.find(a => a.ownedAmount < -EPS && (before.find(b => b.id === a.id)?.ownedAmount ?? 0) >= -EPS);

const negativeError = (label: string, share: string, name: string, amount: number) =>
  `Impossible de supprimer « ${label} » : ${share} sur ${name} passerait à ${formatEUR(amount, 2)}. Supprimez d'abord les retraits qui en dépendent.`;

/** Ce qu'il resterait aux parents sur un compte sans ces lignes, si c'est moins que rien (applyMovement s'arrête à 0 €). */
const parentalShortfall = (accounts: SavingsAccount[], legs: MovementLeg[]) => {
  for (const a of accounts) {
    const removed = legs.filter(l => l.accountId === a.id && l.movement.kind === 'parental');
    const left = round2(a.parentalCapital - removed.reduce((s, l) => s + signedAmount(l.movement), 0));
    if (removed.length > 0 && left < -EPS) return { name: a.name, amount: left };
  }
  return null;
};

// Versements cumulés compris : chaque ligne retirée leur rend exactement l'effet qu'elle avait eu.
const removeLegs = (state: CommandState, legs: MovementLeg[]) => {
  const accounts = state.accounts.map(acc =>
    removeMovements(acc, new Set(legs.filter(l => l.accountId === acc.id).map(l => l.movement.id))),
  );
  const undoAccounts = prepareAccountsUndo(state.accounts, accounts);
  const undo = (current: CommandState): UndoResult => {
    const r = undoAccounts(current.accounts, livePayIdsOf(current));
    return r.ok ? { accounts: r.accounts } : r;
  };
  return { accounts, undo };
};

/**
 * Ce que la suppression d'un mouvement retirerait, pour la confirmation : refus si le
 * mouvement a disparu ou si c'est une restitution (elle s'annule depuis Part parentale).
 * `balance` : solde du compte après la suppression d'un groupe de lignes, s'il change.
 * `depositsLost` : compte dont les versements cumulés deviendraient inconnus (ancien retrait qui
 * l'avait vidé, sans l'effet noté).
 * Refus aussi quand l'autre moitié d'un virement est sur un compte supprimé (`closed`) : celle qui
 * resterait dans vos bilans passerait pour un retrait ou un versement.
 */
export const planMovementDeletion = (
  accounts: SavingsAccount[],
  accountId: string,
  movementId: string,
  closed: SavingsAccount[] = [],
):
  | {
      ok: true;
      movement: AccountMovement;
      legs: MovementLeg[];
      isTransfer: boolean;
      isGroup: boolean;
      isCorrected: boolean;
      balance?: { name: string; amount: number };
      depositsLost?: string;
    }
  | { ok: false; code: 'not-found' | 'forbidden'; error: string } => {
  const movement = accounts.find(a => a.id === accountId)?.movements.find(m => m.id === movementId);
  if (!movement) return { ok: false, code: 'not-found', error: 'Mouvement introuvable.' };
  const gone = movement.linkId ? closed.find(a => a.movements.some(m => m.linkId === movement.linkId)) : undefined;
  if (gone)
    return {
      ok: false,
      code: 'forbidden',
      error: `Impossible de supprimer « ${movement.label} » : l'autre moitié de ce virement est sur « ${gone.name} », supprimé de Pécule. Si le solde est faux, corrigez-le avec « Actualiser ».`,
    };
  const legs = collectMovementLegs(accounts, accountId, movementId);
  if (legs.some(l => isRestitutionMovement(l.movement)))
    return {
      ok: false,
      code: 'forbidden',
      error: legs.some(l => l.movement.tag === 'kept') ? KEPT_DELETE_ERROR : RESTITUTION_DELETE_ERROR,
    };
  const after = removeLegs({ accounts }, legs).accounts;
  const negative = negativeAfter(after, accounts);
  if (negative)
    return {
      ok: false,
      code: 'forbidden',
      error: negativeError(movement.label, 'votre part', negative.name, negative.ownedAmount),
    };
  const parents = parentalShortfall(accounts, legs);
  if (parents)
    return {
      ok: false,
      code: 'forbidden',
      error: negativeError(movement.label, 'la part de vos parents', parents.name, parents.amount),
    };
  const isGroup = legs.length > 1 && !movement.linkId;
  const account = after.find(a => a.id === accountId);
  const changed = isGroup && !!account && Math.abs(legs.reduce((s, l) => s + signedAmount(l.movement), 0)) >= EPS;
  const depositsLost = after.find(
    (a, i) => a.totalDeposits === undefined && accounts[i]?.totalDeposits !== undefined,
  )?.name;
  return {
    ok: true,
    movement,
    legs,
    isTransfer: legs.length > 1 && !!movement.linkId,
    isGroup,
    isCorrected: legs.some(l => l.movement.correctionOf === movementId),
    ...(changed ? { balance: { name: account.name, amount: account.totalAmount } } : {}),
    ...(depositsLost !== undefined ? { depositsLost } : {}),
  };
};

/** Supprime un mouvement (et les lignes qui vont avec, voir collectMovementLegs) depuis le journal ou la fiche du compte. */
export const deleteMovement = (
  state: CommandState,
  input: { accountId: string; movementId: string },
): CommandResult<{ removed: number }> => {
  const plan = planMovementDeletion(state.accounts, input.accountId, input.movementId, state.closedAccounts);
  if (!plan.ok) return fail(plan.code, plan.error);
  const { accounts, undo } = removeLegs(state, plan.legs);
  return {
    ok: true,
    removed: plan.legs.length,
    next: { accounts },
    message: plan.isTransfer
      ? `Virement supprimé (${plan.legs.length} lignes)`
      : plan.isGroup
        ? `Mouvement supprimé (${plan.legs.length} lignes, ${plan.balance ? `solde : ${formatEUR(plan.balance.amount, 2)}` : 'solde inchangé'})`
        : 'Mouvement supprimé',
    undo,
  };
};

/**
 * Nettoyage des mouvements qui s'annulent (voir findCancellingGroups) : leur somme est
 * nulle, ils sont retirés de l'historique sans toucher aux soldes, en rétablissant aussi
 * les versements cumulés des placements suivis et sans jamais toucher aux mouvements de paie.
 */
export const removeCancellingMovements = (
  state: CommandState,
  groups: CancellingGroup[],
): CommandResult<{ removed: number }> => {
  const ids = new Set(groups.flatMap(g => g.movements.map(m => m.id)));
  if (ids.size === 0) return fail('nothing-to-do', 'Aucun mouvement à supprimer.');
  for (const a of state.accounts) {
    const removed = a.movements.filter(m => ids.has(m.id));
    if (removed.some(m => m.kind === 'parental' || isRestitutionMovement(m)))
      return fail('forbidden', 'Ces mouvements touchent la part des parents.');
    if (removed.some(m => m.payId !== undefined)) return fail('forbidden', 'Ces mouvements sont rattachés à une paie.');
    if (Math.abs(removed.reduce((s, m) => s + signedAmount(m), 0)) >= EPS)
      return fail('invalid', "Ces mouvements ne s'annulent pas : les soldes changeraient.");
  }
  const accounts = state.accounts.map(a => {
    if (!a.movements.some(m => ids.has(m.id))) return a;
    const cleaned = removeMovements(a, ids);
    return { ...a, totalDeposits: cleaned.totalDeposits ?? a.totalDeposits, movements: cleaned.movements };
  });
  const undoAccounts = prepareAccountsUndo(state.accounts, accounts);
  return {
    ok: true,
    removed: ids.size,
    next: { accounts },
    message: `${ids.size} mouvements supprimés (soldes inchangés)`,
    undo: current => {
      const r = undoAccounts(current.accounts, livePayIdsOf(current));
      return r.ok ? { accounts: r.accounts } : r;
    },
  };
};
