// Correction d'un écart trouvé par « Vérifier mes données » (lib/audit/auditDocument). Elle remet
// l'historique d'accord avec le solde, jamais l'inverse : AUCUN solde ne change, d'aucune part, à
// l'aller comme au retour. Seul point de passage des écritures qui ne sont pas des mouvements d'argent.
import type { AccountMovement, SavingsAccount } from '../../types';
import { auditAccounts, isStartOf, type BalancePart, type DataGap } from '../audit/auditDocument';
import { accountStart } from '../finance/balanceAt';
import { ZERO, fromCents, plus, toCents } from '../cents';
import { sameContent } from '../sameContent';
import { fail, type CommandPatch, type CommandResult, type CommandState, type UndoResult } from './types';
import { must } from '../must';

export type RepairableGap = Exclude<DataGap, { kind: 'unreadable' }>;
/** Une date ou un montant illisible ne se devine pas : il se corrige dans son écran. */
export const isRepairable = (g: DataGap): g is RepairableGap => g.kind !== 'unreadable';
/** « Tout corriger » laisse les versements cumulés : ils ont pu être recopiés de la banque, à la main. */
export const isRepairedInBulk = (g: DataGap): g is RepairableGap => isRepairable(g) && g.kind !== 'deposits';

const OLDEST_DAY = '2000-01-01';
export const GAP_LINE_LABEL: Record<BalancePart, string> = {
  own: "Écart avec l'historique",
  parental: "Écart avec l'historique, part des parents",
};

/**
 * Solde et historique remis d'accord sans changer un seul solde du compte depuis son premier jour (ils
 * se lisent en remontant depuis celui d'aujourd'hui) : son ouverture, ou son premier mouvement si elle
 * est inconnue. Avant ce premier mouvement, le solde lu était l'écart lui-même ; il devient 0 €.
 * Le solde de départ noté absorbe l'écart. S'il devait devenir négatif, il manque une sortie dont la date
 * est inconnue : une ligne à ce premier jour la note, ni retrait ni épargne.
 */
const absorb = (a: SavingsAccount, part: BalancePart, amount: number, firstDay: string): SavingsAccount => {
  const start = a.movements.find(m => isStartOf(part)(m) && m.type === 'IN');
  const next = start ? plus(toCents(start.amount), toCents(amount)) : ZERO;
  if (start && next > ZERO)
    return { ...a, movements: a.movements.map(m => (m.id === start.id ? { ...m, amount: fromCents(next) } : m)) };
  if (start && next === ZERO) return { ...a, movements: a.movements.filter(m => m.id !== start.id) };
  const line: AccountMovement = {
    // Un mouvement ne se date pas avant 2000 (isISODay) ; aucun écran ne remonte si loin.
    id: crypto.randomUUID(),
    date: firstDay < OLDEST_DAY ? OLDEST_DAY : firstDay,
    amount: Math.abs(amount),
    label: GAP_LINE_LABEL[part],
    type: amount > 0 ? 'IN' : 'OUT',
    kind: part === 'parental' ? 'parental' : 'adjustment',
  };
  return { ...a, movements: [line, ...a.movements] };
};

const without = (a: SavingsAccount, key: 'linkId' | 'payId', value: string): SavingsAccount =>
  !a.movements.some(m => m[key] === value)
    ? a
    : {
        ...a,
        movements: a.movements.map(m => {
          if (m[key] !== value) return m;
          const { [key]: _gone, ...rest } = m;
          return rest;
        }),
      };

/** Premier jour du compte, lu avant toute correction : la première peut retirer le solde de départ. */
const firstDayOf = (a: SavingsAccount): string =>
  accountStart(a) ??
  a.movements.reduce((first, m) => (m.date < first ? m.date : first), must(a.movements[0], 'mouvement du compte').date);

const repairOne = (a: SavingsAccount, g: RepairableGap, before: SavingsAccount): SavingsAccount => {
  if (g.kind === 'transfer') return without(a, 'linkId', g.linkId);
  if (g.accountId !== a.id) return a;
  if (g.kind === 'pay') return without(a, 'payId', g.payId);
  if (g.kind === 'deposits') return { ...a, totalDeposits: g.noted };
  return absorb(a, g.part, g.amount, firstDayOf(before));
};

/** Compte du moment sans la correction, ou `null` si ce qu'elle a changé a bougé depuis. */
const revert = (current: SavingsAccount, before: SavingsAccount, after: SavingsAccount): SavingsAccount | null => {
  if (current === after) return before;
  const beforeById = new Map(before.movements.map(m => [m.id, m])),
    afterById = new Map(after.movements.map(m => [m.id, m]));
  let movements = current.movements;
  for (const m of after.movements) {
    const old = beforeById.get(m.id);
    if (old && sameContent(old, m)) continue;
    const now = movements.find(x => x.id === m.id);
    if (!now || !sameContent(now, m)) return null;
    movements = old ? movements.map(x => (x.id === m.id ? old : x)) : movements.filter(x => x.id !== m.id);
  }
  for (const [i, m] of before.movements.entries()) {
    if (afterById.has(m.id)) continue;
    if (movements.some(x => x.id === m.id)) return null;
    movements = [...movements.slice(0, i), m, ...movements.slice(i)];
  }
  if (sameContent(before.totalDeposits, after.totalDeposits)) return { ...current, movements };
  return sameContent(current.totalDeposits, after.totalDeposits)
    ? { ...current, movements, totalDeposits: before.totalDeposits }
    : null;
};

interface TouchedHistory {
  list: 'accounts' | 'closedAccounts';
  before: SavingsAccount;
  after: SavingsAccount;
}

/** Rend l'historique d'avant une correction qui n'a changé aucun solde, ou refuse s'il a bougé depuis. */
export const undoHistory =
  (touched: TouchedHistory[]) =>
  (current: CommandState): UndoResult => {
    const patch: CommandPatch = {
      accounts: current.accounts,
      ...(touched.some(t => t.list === 'closedAccounts') ? { closedAccounts: current.closedAccounts } : {}),
    };
    for (const { list, before, after } of touched) {
      const now = (patch[list] ?? []).find(a => a.id === before.id);
      if (!now) return fail('forbidden', `Annulation impossible : « ${before.name} » a été supprimé depuis.`);
      const back = revert(now, before, after);
      if (!back)
        return fail(
          'forbidden',
          `Annulation impossible : l'historique de « ${before.name} » a changé depuis cette correction.`,
        );
      patch[list] = (patch[list] ?? []).map(a => (a.id === back.id ? back : a));
    }
    return patch;
  };

/**
 * Corrige les écarts dont la clé est dans `keys`, recherchés dans l'état du moment : un écart disparu
 * depuis l'affichage est ignoré.
 */
export const repairGaps = (
  state: CommandState,
  input: { keys: readonly string[] },
): CommandResult<{ repaired: string[] }> => {
  const wanted = new Set(input.keys);
  const gaps = auditAccounts(state)
    .gaps.filter(isRepairable)
    .filter(g => wanted.has(g.key));
  if (gaps.length === 0) return fail('nothing-to-do', "Cet écart n'existe plus : rien à corriger.");
  const repair = (list: SavingsAccount[]) => list.map(a => gaps.reduce((acc, g) => repairOne(acc, g, a), a));
  const accounts = repair(state.accounts);
  const closedAccounts = state.closedAccounts && repair(state.closedAccounts);
  const touched = (['accounts', 'closedAccounts'] as const).flatMap(list =>
    (state[list] ?? []).flatMap((before, i) => {
      const after = must((list === 'accounts' ? accounts : (closedAccounts ?? []))[i], 'compte corrigé');
      return after === before ? [] : [{ list, before, after }];
    }),
  );
  const closedTouched = touched.some(t => t.list === 'closedAccounts');
  return {
    ok: true,
    repaired: gaps.map(g => g.key),
    next: { accounts, ...(closedTouched ? { closedAccounts } : {}) },
    message:
      gaps.length === 1
        ? "Écart corrigé, vos soldes n'ont pas bougé"
        : `${gaps.length} écarts corrigés, vos soldes n'ont pas bougé`,
    undo: undoHistory(touched),
  };
};
