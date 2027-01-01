// ================================================
// FILE: src/lib/accountOps.ts
// Toutes les opérations qui modifient les soldes d'un compte passent par ici : ajouter ou
// retirer un mouvement, et l'annuler exactement dans n'importe quel ordre. Ce calcul (part
// propre, part des parents, total, versements cumulés, arrondis) n'existe qu'ici : recopié,
// il dériverait d'un écran à l'autre. Tout se calcule en centimes entiers (lib/cents) : les euros du fichier
// sont convertis à l'entrée de chaque fonction et rendus à sa sortie.
// ================================================
import { AccountMovement, SavingsAccount } from '../types';
import { depositsAfterCashFlow, isBalanceReading, isInitialBalance, tracksDeposits } from './finance';
import {
  type Cents,
  ZERO,
  atLeastZero,
  fromCents,
  minus,
  opposite,
  plus,
  proportion,
  signedCents,
  smallest,
  toCents,
} from './cents';
import { revertFields, sameContent } from './sameContent';
import type { CommandError } from './commands/types';
import { must } from './must';

/**
 * Mouvements qui expliquent le passage d'un solde à un autre (fiche du compte modifiée) :
 * - variation de VOTRE part : un mouvement « {ownLabel} » (de nature `ownKind`, par exemple
 *   `adjustment` pour une correction qui n'est pas de l'épargne) ; sur un placement qui suit
 *   ses versements, l'argent versé/retiré (`cashFlow`) et la variation de valeur
 *   (`valuation`) sont séparés ;
 * - variation de la part des parents : un mouvement `parental` à part.
 */
export const balanceChangeMovements = (
  old: SavingsAccount,
  next: SavingsAccount,
  date: string,
  opts: {
    ownLabel: string;
    ownKind?: 'adjustment';
    cashFlow?: number;
    splitValuation?: boolean;
    /** Baisse des versements cumulés due au retrait. */ depositsDelta?: number;
  },
): AccountMovement[] => {
  const out: AccountMovement[] = [];
  const push = (
    amount: Cents,
    label: string,
    kind?: AccountMovement['kind'],
    tag?: AccountMovement['tag'],
    depositsDelta?: number,
  ) => {
    if (amount === ZERO) return;
    out.push({
      id: crypto.randomUUID(),
      date,
      amount: Math.abs(fromCents(amount)),
      label: `${label} (${amount > ZERO ? '+' : '-'})`,
      type: amount > ZERO ? 'IN' : 'OUT',
      ...(kind ? { kind } : {}),
      ...(tag ? { tag } : {}),
      ...(depositsDelta !== undefined ? { depositsDelta } : {}),
    });
  };
  const ownDiff = minus(toCents(next.ownedAmount), toCents(old.ownedAmount));
  if (opts.splitValuation) {
    const cash = toCents(opts.cashFlow ?? 0);
    push(
      cash,
      cash > ZERO ? 'Versement' : 'Retrait',
      undefined,
      undefined,
      cash < ZERO ? opts.depositsDelta : undefined,
    );
    push(minus(ownDiff, cash), 'Valorisation', 'valuation', 'reading');
  } else {
    push(ownDiff, opts.ownLabel, opts.ownKind, 'reading');
  }
  push(minus(toCents(next.parentalCapital), toCents(old.parentalCapital)), 'Part des parents', 'parental');
  return out;
};

/** Fin de la part des parents, rendue ou gardée : ne se supprime ni ne se renomme à la main. */
export const isRestitutionMovement = (m: AccountMovement) =>
  m.tag === 'restitution' || m.tag === 'kept' || (m.kind === 'parental' && m.label === 'Restitution aux parents');

/**
 * Règle du capital des parents : un retrait ne peut porter que sur la part propre. Seule
 * source de cette règle pour l'interface (ajout rapide, virements) comme pour les
 * commandes : `true` si `amount` peut sortir de la part propre, au centime.
 */
export const canWithdrawOwn = (acc: Pick<SavingsAccount, 'ownedAmount'>, amount: number): boolean =>
  Number.isFinite(amount) && amount > 0 && toCents(amount) <= toCents(acc.ownedAmount);

/** Part propre passée sous zéro entre ces deux états d'un compte (elle ne l'était pas déjà). */
export const turnsNegative = (
  after: Pick<SavingsAccount, 'ownedAmount'>,
  before: Pick<SavingsAccount, 'ownedAmount'> | undefined,
): boolean => toCents(after.ownedAmount) < ZERO && toCents(before?.ownedAmount ?? 0) >= ZERO;

/** Premier compte dont la part propre deviendrait négative (et ne l'était pas déjà). */
export const negativeAfter = (after: SavingsAccount[], before: SavingsAccount[]): SavingsAccount | undefined =>
  after.find(a =>
    turnsNegative(
      a,
      before.find(b => b.id === a.id),
    ),
  );

/** Vrai pour le premier mouvement « Solde initial » entrant : déjà inclus dans les versements cumulés saisis. */
const isFirstOpeningIn = (acc: Pick<SavingsAccount, 'movements'>, m: AccountMovement): boolean =>
  isInitialBalance(m) &&
  m.type === 'IN' &&
  (acc.movements.find(x => isInitialBalance(x) && x.type === 'IN')?.id ?? m.id) === m.id;

/**
 * Effet sur les versements cumulés quand la nature du mouvement suffit à le donner ; `null` pour
 * un retrait, qui emporte aussi une part des gains.
 */
const plainDepositsEffect = (acc: Pick<SavingsAccount, 'movements'>, m: AccountMovement): Cents | null => {
  if (m.kind || isFirstOpeningIn(acc, m)) return ZERO;
  return m.type === 'OUT' && m.tag !== 'deposit-correction' && !isInitialBalance(m) ? null : signedCents(m);
};

/** Effet noté, sinon celui que dit la nature du mouvement ; `null` : ni l'un ni l'autre. */
const knownDepositsEffect = (acc: Pick<SavingsAccount, 'movements'>, m: AccountMovement): Cents | null => {
  if (m.depositsDelta === undefined) return plainDepositsEffect(acc, m);
  return m.depositsDelta === null ? null : toCents(m.depositsDelta);
};

/**
 * `m` avec son effet réel, noté quand sa nature ne le dit pas : toujours pour un retrait, pour
 * qu'un retrait sans note soit reconnu comme antérieur à cette règle.
 */
const withDepositsEffect = (
  acc: Pick<SavingsAccount, 'movements'>,
  m: AccountMovement,
  effect: Cents,
): AccountMovement => {
  const { depositsDelta: _noted, ...bare } = m;
  const plain = plainDepositsEffect(acc, m);
  return plain === effect ? bare : { ...bare, depositsDelta: fromCents(effect) };
};

/**
 * Effet qu'un mouvement a eu sur les versements cumulés du compte. Retrait d'avant la note : la
 * valeur et les versements juste après lui se retrouvent en défaisant ce qui a été saisi depuis,
 * et il en avait emporté sa part. `undefined` : compte vidé, ou presque, par ce retrait, introuvable.
 */
const effectOnDeposits = (acc: SavingsAccount, m: AccountMovement): Cents | undefined => {
  const known = knownDepositsEffect(acc, m);
  if (known !== null || m.depositsDelta === null) return known ?? undefined;
  let value = toCents(acc.totalAmount);
  let deposits = toCents(acc.totalDeposits ?? 0);
  const at = acc.movements.findIndex(x => x.id === m.id);
  for (const x of at < 0 ? [] : acc.movements.slice(at + 1).reverse()) {
    const flow = signedCents(x);
    const effect =
      knownDepositsEffect(acc, x) ?? (x.depositsDelta !== null ? proportion(deposits, flow, value) : undefined);
    if (effect === undefined) return undefined;
    deposits = atLeastZero(minus(deposits, effect));
    value = minus(value, flow);
  }
  return proportion(deposits, signedCents(m), value);
};

/** Le même effet, en euros (vérificateur du document). */
export const depositsEffect = (acc: SavingsAccount, m: AccountMovement): number | undefined => {
  const effect = effectOnDeposits(acc, m);
  return effect === undefined ? undefined : fromCents(effect);
};

/** Mouvement dont la nature change : l'effet qu'il a eu sur les versements cumulés le suit, même devenu introuvable (`null`). */
export const keepDepositsEffect = (acc: SavingsAccount, m: AccountMovement, next: AccountMovement): AccountMovement => {
  if (acc.totalDeposits === undefined || !tracksDeposits(acc.type)) return next;
  const effect = effectOnDeposits(acc, m);
  if (effect !== undefined) return withDepositsEffect(acc, next, effect);
  const { depositsDelta: _noted, ...bare } = next;
  return plainDepositsEffect(acc, bare) === null ? bare : { ...bare, depositsDelta: null };
};

/**
 * Versements cumulés arrêtés à 0 € quand `total` passe en dessous, sans rien perdre : les retraits
 * qui restent, le dernier d'abord, avaient emporté de l'argent qui n'est plus là, et leur effet noté
 * baisse d'autant. Un versement et le retrait qui l'a suivi se suppriment ainsi dans n'importe quel
 * ordre. `acc` : le compte d'avant, où se lisent ces effets.
 */
const settleDeposits = (
  acc: SavingsAccount,
  movements: AccountMovement[],
  total: Cents,
): { totalDeposits: number; movements: AccountMovement[] } => {
  let short = opposite(total);
  if (short <= ZERO) return { totalDeposits: fromCents(total), movements };
  const next = [...movements];
  for (let i = next.length - 1; i >= 0 && short > ZERO; i--) {
    const movement = must(next[i], 'mouvement du compte');
    const effect = effectOnDeposits(acc, movement) ?? ZERO;
    if (effect >= ZERO) continue;
    const back = smallest(short, opposite(effect));
    next[i] = withDepositsEffect(acc, movement, plus(effect, back));
    short = minus(short, back);
  }
  return { totalDeposits: 0, movements: next };
};

/**
 * Applique (`sign` = 1) ou retire (`sign` = -1) un mouvement :
 * - part des parents (`kind: 'parental'`) → capital parental ;
 * - sinon → part propre (versement, retrait, valorisation) ;
 * - argent réellement versé/retiré sur un placement qui suit ses versements cumulés →
 *   versements cumulés mis à jour (`trackDeposits`). Un mouvement retiré rend exactement l'effet
 *   qu'il avait eu (`depositsEffect`), quelle que soit sa nature depuis. Le premier solde initial
 *   n'en a pas : les versements saisis avec la fiche le comprennent déjà. Sa correction (clôture
 *   de l'année), si.
 * Le total reste toujours égal à part propre + part des parents, au centime.
 */
export const applyMovement = (
  acc: SavingsAccount,
  m: AccountMovement,
  sign: 1 | -1,
  opts: { trackDeposits?: boolean } = {},
): SavingsAccount => {
  const flow = sign > 0 ? signedCents(m) : opposite(signedCents(m));
  let owned = toCents(acc.ownedAmount);
  let parental = toCents(acc.parentalCapital);
  let totalDeposits = acc.totalDeposits;
  let movements = sign > 0 ? [...acc.movements, m] : acc.movements.filter(x => x.id !== m.id);
  // `acc` est le compte d'avant l'opération : valeur d'avant un retrait ajouté, ou d'après un retrait supprimé.
  if (opts.trackDeposits && totalDeposits !== undefined && tracksDeposits(acc.type)) {
    const deposits = toCents(totalDeposits);
    if (sign > 0) {
      const effect =
        knownDepositsEffect(acc, m) ??
        minus(toCents(depositsAfterCashFlow(acc, fromCents(flow)) ?? totalDeposits), deposits);
      const next = atLeastZero(plus(deposits, effect));
      movements = [...acc.movements, withDepositsEffect(acc, m, minus(next, deposits))];
      totalDeposits = fromCents(next);
    } else {
      const effect = effectOnDeposits(acc, m);
      if (effect === undefined) totalDeposits = undefined;
      else ({ totalDeposits, movements } = settleDeposits(acc, movements, minus(deposits, effect)));
    }
  }
  if (m.kind === 'parental') {
    parental = atLeastZero(plus(parental, flow));
  } else {
    owned = plus(owned, flow);
  }
  return {
    ...acc,
    ownedAmount: fromCents(owned),
    parentalCapital: fromCents(parental),
    totalAmount: fromCents(plus(owned, parental)),
    totalDeposits,
    movements,
  };
};

/**
 * Le même mouvement, montant, date ou libellé corrigés, à sa place dans l'historique : soldes et versements
 * cumulés suivent l'écart. Un retrait emporte la même proportion de gains qu'avant. `null` : l'effet du
 * mouvement sur les versements cumulés est introuvable, on ne saurait pas les recalculer.
 */
export const replaceMovement = (
  acc: SavingsAccount,
  m: AccountMovement,
  next: AccountMovement,
): SavingsAccount | null => {
  const moved = minus(signedCents(next), signedCents(m));
  const swap = (by: AccountMovement) => acc.movements.map(x => (x.id === m.id ? by : x));
  if (moved === ZERO) return { ...acc, movements: swap(next) };
  const parental = m.kind === 'parental' ? plus(toCents(acc.parentalCapital), moved) : toCents(acc.parentalCapital);
  const owned = m.kind === 'parental' ? toCents(acc.ownedAmount) : plus(toCents(acc.ownedAmount), moved);
  let { totalDeposits } = acc;
  let movements = swap(next);
  if (totalDeposits !== undefined && tracksDeposits(acc.type)) {
    const was = effectOnDeposits(acc, m);
    if (was === undefined) return null;
    const { depositsDelta: noted, ...bare } = next;
    const plain = noted === undefined ? plainDepositsEffect(acc, bare) : null;
    const effect = plain ?? proportion(was, toCents(next.amount), toCents(m.amount));
    if (effect === undefined) return null;
    ({ totalDeposits, movements } = settleDeposits(
      acc,
      swap(withDepositsEffect(acc, bare, effect)),
      plus(minus(toCents(totalDeposits), was), effect),
    ));
  }
  return {
    ...acc,
    ownedAmount: fromCents(owned),
    parentalCapital: fromCents(parental),
    totalAmount: fromCents(plus(owned, parental)),
    totalDeposits,
    movements,
  };
};

/** Retire ces mouvements, le dernier saisi d'abord : un retrait d'avant la note se lit ainsi sur le compte qui l'a suivi. */
export const removeMovements = (acc: SavingsAccount, ids: ReadonlySet<string>): SavingsAccount =>
  [...acc.movements]
    .reverse()
    .filter(m => ids.has(m.id))
    .reduce((cur, m) => applyMovement(cur, m, -1, { trackDeposits: true }), acc);

// ---------------------------------------------------------------------------
// Annulation par opérations inverses (lot 1.4, AUDIT-DATA-01 et AUDIT-DATA-03)
// ---------------------------------------------------------------------------

/** Identifiants des paies présentes dans l'état (`undefined` si l'appelant n'a pas fourni `pays`). */
export const livePayIdsOf = (state: { pays?: { id: string }[] }): ReadonlySet<string> | undefined =>
  state.pays ? new Set(state.pays.map(p => p.id)) : undefined;

const stripDeadPayId = (m: AccountMovement, livePayIds?: ReadonlySet<string>): AccountMovement => {
  if (!m.payId || !livePayIds || livePayIds.has(m.payId)) return m;
  const { payId: _dead, ...rest } = m;
  return rest;
};

const withLivePayIdsOn = (
  acc: SavingsAccount,
  onlyIds: ReadonlySet<string>,
  livePayIds?: ReadonlySet<string>,
): SavingsAccount => {
  if (
    !livePayIds ||
    onlyIds.size === 0 ||
    !acc.movements.some(m => onlyIds.has(m.id) && m.payId !== undefined && !livePayIds.has(m.payId))
  )
    return acc;
  return { ...acc, movements: acc.movements.map(m => (onlyIds.has(m.id) ? stripDeadPayId(m, livePayIds) : m)) };
};

/**
 * Champs de la fiche d'un compte, rendus par une annulation. Le compilateur refuse la liste si un
 * champ de SavingsAccount y manque (soldes, mouvements et versements cumulés ont leurs propres règles).
 */
const ACCOUNT_FIELDS = {
  name: true,
  institution: true,
  type: true,
  interestRate: true,
  rateHistory: true,
  rateReviewedAt: true,
  balanceCheckedAt: true,
  balanceNotedAt: true,
  openingDate: true,
  contractEndDate: true,
  ceiling: true,
  blocked: true,
  tags: true,
  isTaxable: true,
  euroFundPct: true,
  managementFee: true,
  heldAbroad: true,
} satisfies Record<
  Exclude<
    keyof SavingsAccount,
    'id' | 'ownedAmount' | 'parentalCapital' | 'totalAmount' | 'totalDeposits' | 'movements'
  >,
  true
>;
const ACCOUNT_FIELD_KEYS = Object.keys(ACCOUNT_FIELDS) as (keyof typeof ACCOUNT_FIELDS)[];

/** Compte d'avant, sans les champs présents mais vides : comme il se relit depuis le fichier. */
const withoutEmptyFields = (acc: SavingsAccount): SavingsAccount => {
  const empty = ACCOUNT_FIELD_KEYS.filter(k => k in acc && acc[k] === undefined);
  if (empty.length === 0) return acc;
  const out: Partial<SavingsAccount> = { ...acc };
  for (const k of empty) delete out[k];
  return out as SavingsAccount;
};

/** Versements cumulés de `base` une fois rejoués les mouvements ajoutés sur `cur` depuis `known`. */
const depositsReplayed = (
  base: SavingsAccount,
  cur: SavingsAccount,
  known: readonly AccountMovement[],
): number | undefined => {
  const ids = new Set(known.map(m => m.id));
  return cur.movements
    .filter(m => !ids.has(m.id))
    .reduce((acc, m) => applyMovement(acc, m, 1, { trackDeposits: true }), base).totalDeposits;
};

/** Annulation prête : comptes du moment → comptes sans l'opération, ou refus sans rien changer. */
export type AccountsUndo = (
  currentAccounts: SavingsAccount[],
  livePayIds?: ReadonlySet<string>,
) => { ok: true; accounts: SavingsAccount[] } | CommandError;

const undoFailure = (error: string): CommandError => ({ ok: false, code: 'forbidden', error });

/**
 * Prépare l'annulation exacte d'une commande sur les comptes (`beforeAccounts` → `afterAccounts`).
 * À l'exécution sur `currentAccounts` :
 * - si aucun des comptes touchés n'a bougé depuis, restaure `before` tel quel ;
 * - sinon, retire les seuls mouvements créés par la commande, remet les seuls mouvements qu'elle
 *   avait retirés (les deux moitiés d'un virement interne ensemble) et rétablit les champs
 *   modifiés s'ils n'ont pas été réécrits depuis ;
 * - si l'annulation rendrait un solde négatif, ressusciterait une moitié de virement orpheline,
 *   casserait une opération plus récente ou changerait un solde relu à la banque depuis (il fait
 *   foi, il ne bouge pas), renvoie un `CommandError` sans rien modifier.
 */
export const prepareAccountsUndo = (
  beforeAccounts: SavingsAccount[],
  afterAccounts: SavingsAccount[],
): AccountsUndo => {
  const beforeMap = new Map(beforeAccounts.map(a => [a.id, a]));
  const afterMap = new Map(afterAccounts.map(a => [a.id, a]));
  const addedAccounts = afterAccounts.filter(a => !beforeMap.has(a.id));
  const removedAccounts = beforeAccounts
    .map((account, index) => ({ account, index }))
    .filter(({ account }) => !afterMap.has(account.id));
  const changedAccounts = beforeAccounts
    .map(before => {
      const after = afterMap.get(before.id);
      if (!after || before === after) return null;
      const aIds = new Set(after.movements.map(m => m.id));
      const removedIds = new Set(before.movements.filter(m => !aIds.has(m.id)).map(m => m.id));
      return { before, after, removedIds };
    })
    .filter((x): x is { before: SavingsAccount; after: SavingsAccount; removedIds: Set<string> } => x !== null);

  return (currentAccounts, livePayIds) => {
    const curMap = new Map(currentAccounts.map(a => [a.id, a]));
    const restoreSnapshot = (c: { before: SavingsAccount; after: SavingsAccount; removedIds: Set<string> }) =>
      withoutEmptyFields(withLivePayIdsOn(c.before, c.removedIds, livePayIds));

    // Chemin rapide : la liste entière des comptes est exactement celle laissée par la commande (annulation LIFO pure),
    // ou seuls des comptes existants ont changé et aucun d'eux n'a été retouché depuis.
    if (currentAccounts.length === afterAccounts.length && currentAccounts.every((a, i) => a === afterAccounts[i])) {
      return {
        ok: true,
        accounts: beforeAccounts.map(a => {
          const hit = changedAccounts.find(c => c.before.id === a.id);
          if (hit) return restoreSnapshot(hit);
          if (removedAccounts.some(r => r.account.id === a.id)) {
            return withLivePayIdsOn(a, new Set(a.movements.map(m => m.id)), livePayIds);
          }
          return a;
        }),
      };
    }
    if (
      addedAccounts.length === 0 &&
      removedAccounts.length === 0 &&
      changedAccounts.every(({ before, after }) => curMap.get(before.id) === after)
    ) {
      return {
        ok: true,
        accounts: currentAccounts.map(a => {
          const hit = changedAccounts.find(c => c.before.id === a.id);
          return hit ? restoreSnapshot(hit) : a;
        }),
      };
    }

    // 1. Comptes créés par la commande : retirables seulement si aucune opération n'y a été ajoutée depuis.
    const dropAccountIds = new Set<string>();
    for (const added of addedAccounts) {
      const cur = curMap.get(added.id);
      if (!cur) continue;
      const initIds = new Set(added.movements.map(m => m.id));
      if (cur.movements.some(m => !initIds.has(m.id))) {
        return undoFailure(
          `Annulation impossible : des opérations ont été enregistrées sur « ${cur.name} » depuis sa création.`,
        );
      }
      dropAccountIds.add(added.id);
    }

    // 2. Comptes supprimés par la commande : si le compte d'en face d'un virement existe encore, sa moitié doit être intacte.
    for (const { account: rem } of removedAccounts) {
      if (curMap.has(rem.id)) return { ok: false, code: 'already-done', error: `« ${rem.name} » est déjà présent.` };
      for (const m of rem.movements) {
        if (!m.linkId) continue;
        const peerBefore = beforeAccounts.find(a => a.id !== rem.id && a.movements.some(x => x.linkId === m.linkId));
        const peerCur = peerBefore ? curMap.get(peerBefore.id) : undefined;
        const peers = currentAccounts.flatMap(a => a.movements.filter(x => x.linkId === m.linkId));
        const [peer, ...extra] = peers;
        if (extra.length > 0 || (peer && (peer.type === m.type || peer.amount !== m.amount || peer.date !== m.date))) {
          return undoFailure(
            `Annulation impossible : un virement lié à « ${rem.name} » a changé depuis sa suppression.`,
          );
        }
        if (peers.length === 0 && peerCur) {
          return undoFailure(
            `Annulation impossible : l'autre moitié d'un virement lié à « ${rem.name} » a été supprimée depuis.`,
          );
        }
      }
    }

    // 3. Symétrie des virements internes (`linkId`) créés ou supprimés par la commande.
    const createdLinks = new Set<string>();
    const removedLinks = new Map<string, Set<string>>();
    for (const { before, after } of changedAccounts) {
      const bIds = new Set(before.movements.map(m => m.id));
      const aIds = new Set(after.movements.map(m => m.id));
      for (const m of after.movements) if (!bIds.has(m.id) && m.linkId) createdLinks.add(m.linkId);
      for (const m of before.movements) {
        if (!aIds.has(m.id) && m.linkId) {
          removedLinks.set(m.linkId, (removedLinks.get(m.linkId) ?? new Set()).add(before.id));
        }
      }
    }
    for (const linkId of createdLinks) {
      const legsNow = currentAccounts.reduce((n, a) => n + a.movements.filter(m => m.linkId === linkId).length, 0);
      if (legsNow !== 0 && legsNow !== 2) {
        return undoFailure("Annulation impossible : l'un des comptes du virement a été supprimé depuis.");
      }
    }
    for (const [linkId, neededAccounts] of removedLinks) {
      if ([...neededAccounts].some(id => !curMap.has(id))) {
        return undoFailure("Annulation impossible : l'un des comptes du virement supprimé n'existe plus.");
      }
      const legsNow = currentAccounts.reduce((n, a) => n + a.movements.filter(m => m.linkId === linkId).length, 0);
      if (legsNow !== 0) {
        return undoFailure('Annulation impossible : ce virement a déjà été rétabli.');
      }
    }

    // 4. Calcul compte par compte par opération inverse.
    const replacements = new Map<string, SavingsAccount>();
    for (const entry of changedAccounts) {
      const { before, after } = entry;
      const cur = curMap.get(before.id);
      if (!cur) return undoFailure(`Annulation impossible : le compte « ${before.name} » a été supprimé depuis.`);
      if (cur === after) {
        replacements.set(before.id, restoreSnapshot(entry));
        continue;
      }

      const beforeById = new Map(before.movements.map(m => [m.id, m]));
      const afterById = new Map(after.movements.map(m => [m.id, m]));
      const curById = new Map(cur.movements.map(m => [m.id, m]));
      const created = after.movements.filter(m => !beforeById.has(m.id));
      const removed = before.movements.map((m, idx) => ({ m, idx })).filter(({ m }) => !afterById.has(m.id));
      const edited = before.movements.filter(m => {
        const a = afterById.get(m.id);
        return a !== undefined && a !== m;
      });

      const toRemoveIds = new Set(created.filter(m => curById.has(m.id)).map(m => m.id));
      const dependent = cur.movements.some(
        m =>
          !toRemoveIds.has(m.id) &&
          ((m.correctionOf !== undefined && toRemoveIds.has(m.correctionOf)) ||
            (m.rereadOf?.some(id => toRemoveIds.has(id)) ?? false)),
      );
      if (dependent) {
        return undoFailure(
          `Annulation impossible : une saisie plus récente sur ${cur.name} s'appuie sur cette opération.`,
        );
      }

      const [ownedNow, parentalNow] = [toCents(cur.ownedAmount), toCents(cur.parentalCapital)];
      let owned = ownedNow;
      let parental = parentalNow;
      let list = cur.movements.filter(m => !toRemoveIds.has(m.id));

      for (const c of created) {
        const curM = curById.get(c.id);
        if (!curM) continue;
        if (curM.kind === 'parental') parental = minus(parental, signedCents(curM));
        else owned = minus(owned, signedCents(curM));
      }

      for (const { m: rawM, idx } of removed) {
        if (curById.has(rawM.id)) continue;
        const m = stripDeadPayId(rawM, livePayIds);
        if (m.kind === 'parental') parental = plus(parental, signedCents(m));
        else owned = plus(owned, signedCents(m));
        const at = Math.min(idx, list.length);
        list = [...list.slice(0, at), m, ...list.slice(at)];
      }

      if (edited.length > 0) {
        const editedById = new Map(edited.map(m => [m.id, m]));
        list = list
          .map(curM => {
            const b = editedById.get(curM.id);
            if (!b) return curM;
            const a = afterById.get(b.id)!;
            let nextM: AccountMovement = { ...curM };
            // Montant déplacé (constat du compte courant d'une paie) : seul l'écart de la commande est rendu.
            const back = minus(signedCents(b), signedCents(a));
            if (back !== ZERO) {
              const signed = plus(signedCents(curM), back);
              nextM = { ...nextM, amount: Math.abs(fromCents(signed)), type: signed < ZERO ? 'OUT' : 'IN' };
              if (curM.kind === 'parental') parental = plus(parental, back);
              else owned = plus(owned, back);
            }
            if (b.date !== a.date && curM.date === a.date) nextM = { ...nextM, date: b.date };
            if (b.label !== a.label && curM.label === a.label) nextM = { ...nextM, label: b.label };
            if ((b.kind !== a.kind || b.tag !== a.tag) && curM.kind === a.kind && curM.tag === a.tag) {
              const { kind: _k, tag: _t, ...base } = nextM;
              nextM = { ...base, ...(b.kind ? { kind: b.kind } : {}), ...(b.tag ? { tag: b.tag } : {}) };
            }
            if (b.payId !== a.payId && curM.payId === a.payId) {
              const { payId: _p, ...base } = nextM;
              nextM = b.payId && (!livePayIds || livePayIds.has(b.payId)) ? { ...base, payId: b.payId } : base;
            }
            // Effet sur les versements cumulés changé par la commande : le même écart est rendu.
            if (b.depositsDelta !== a.depositsDelta) {
              const [now, was, set] = [
                effectOnDeposits(cur, curM),
                effectOnDeposits(before, b),
                effectOnDeposits(after, a),
              ];
              const { depositsDelta: _set, ...base } = nextM;
              nextM =
                now !== undefined && was !== undefined && set !== undefined
                  ? withDepositsEffect(cur, base, minus(plus(now, was), set))
                  : b.depositsDelta === undefined
                    ? base
                    : { ...base, depositsDelta: b.depositsDelta };
            }
            return nextM;
          })
          .filter(m => !editedById.has(m.id) || toCents(m.amount) > ZERO);
      }

      const checkedSince =
        (cur.balanceCheckedAt !== undefined && cur.balanceCheckedAt > (after.balanceCheckedAt ?? '')) ||
        cur.movements.some(m => !afterById.has(m.id) && !beforeById.has(m.id) && isBalanceReading(m));
      if (checkedSince && (owned !== ownedNow || parental !== parentalNow)) {
        return undoFailure(
          `Annulation impossible : le solde de ${cur.name} a été relu depuis, c'est lui qui fait foi.`,
        );
      }

      if (owned < ZERO && ownedNow >= ZERO) {
        return undoFailure(`Annulation impossible : un retrait fait depuis sur ${cur.name} dépend de cette opération.`);
      }
      if (parental < ZERO) {
        return undoFailure(`Annulation impossible : la part de vos parents sur ${cur.name} deviendrait négative.`);
      }

      const withMeta = revertFields(cur, before, after, ACCOUNT_FIELD_KEYS);
      let totalDeposits = cur.totalDeposits;
      if (!tracksDeposits(withMeta.type)) {
        totalDeposits = tracksDeposits(before.type) ? cur.totalDeposits : before.totalDeposits;
      } else {
        if (before.totalDeposits === undefined) {
          // Inconnus avant la commande : ils le redeviennent, sauf s'ils ont été saisis depuis.
          totalDeposits = sameContent(cur.totalDeposits, depositsReplayed(after, cur, after.movements))
            ? undefined
            : cur.totalDeposits;
        } else if (after.totalDeposits === undefined && cur.totalDeposits === undefined) {
          // Perdus par la commande (type changé) : ceux d'avant, plus les versements faits depuis.
          totalDeposits = depositsReplayed(before, cur, [...before.movements, ...after.movements]);
        } else if (cur.totalDeposits !== undefined) {
          let deposits = toCents(cur.totalDeposits);
          const allCreatedPresent = created.every(c => curById.has(c.id));
          const allRemovedAbsent = removed.every(r => !curById.has(r.m.id));
          if (allCreatedPresent && allRemovedAbsent && after.totalDeposits !== undefined) {
            // Effet réel de la commande aujourd'hui : la note d'un retrait a pu baisser depuis (settleDeposits).
            const moved = created.reduce((sum, c) => {
              const [now, then] = [effectOnDeposits(cur, curById.get(c.id) ?? c), effectOnDeposits(after, c)];
              return now !== undefined && then !== undefined ? minus(plus(sum, now), then) : sum;
            }, ZERO);
            // Ligne corrigée par la commande, puis supprimée : elle a déjà rendu son effet, il n'y a plus d'écart à défaire.
            const gone = edited.reduce((sum, b) => {
              if (curById.has(b.id)) return sum;
              const [then, was] = [effectOnDeposits(after, afterById.get(b.id) ?? b), effectOnDeposits(before, b)];
              return then !== undefined && was !== undefined ? minus(plus(sum, then), was) : sum;
            }, ZERO);
            const cmdDelta = minus(
              plus(minus(toCents(after.totalDeposits), toCents(before.totalDeposits)), moved),
              gone,
            );
            deposits = minus(deposits, cmdDelta);
          } else {
            const effectNow = (m: AccountMovement) =>
              effectOnDeposits({ ...cur, totalDeposits: fromCents(deposits) }, m) ?? signedCents(m);
            for (const c of [...created].reverse()) {
              const m = toRemoveIds.has(c.id) ? curById.get(c.id) : undefined;
              if (m) deposits = minus(deposits, effectNow(m));
            }
            for (const { m } of removed) if (!curById.has(m.id)) deposits = plus(deposits, effectNow(m));
          }
          ({ totalDeposits, movements: list } = settleDeposits(cur, list, deposits));
        }
      }

      replacements.set(before.id, {
        ...withMeta,
        ownedAmount: fromCents(owned),
        parentalCapital: fromCents(parental),
        totalAmount: fromCents(plus(owned, parental)),
        totalDeposits,
        movements: list,
      });
    }

    let out = currentAccounts.filter(a => !dropAccountIds.has(a.id)).map(a => replacements.get(a.id) ?? a);
    for (const { account: rem, index } of removedAccounts) {
      const clean = withLivePayIdsOn(rem, new Set(rem.movements.map(m => m.id)), livePayIds);
      const copy = [...out];
      copy.splice(Math.min(index, copy.length), 0, clean);
      out = copy;
    }
    return { ok: true, accounts: out };
  };
};

// ---------------------------------------------------------------------------
// Nettoyage : mouvements qui s'annulent (AUDIT-BUG-06)
// ---------------------------------------------------------------------------

export interface CancellingGroup {
  accountId: string;
  accountName: string;
  date: string;
  movements: AccountMovement[];
}

/**
 * Mouvements d'un même compte, le même jour, dont la somme est nulle (ex. « Test +2 € »
 * puis « Test −2 € ») : sans effet sur les soldes, ils ne font qu'encombrer l'historique.
 * Exclus : virements internes, versements de paie (`payId`), part des parents, valorisations,
 * soldes initiaux, écritures de la clôture (la reprise d'un solde relu garde la trace de ce solde).
 */
export const findCancellingGroups = (accounts: SavingsAccount[]): CancellingGroup[] => {
  const out: CancellingGroup[] = [];
  for (const a of accounts) {
    const byDate = new Map<string, AccountMovement[]>();
    for (const m of a.movements) {
      if (m.kind || m.linkId || m.payId || (m.tag && m.tag !== 'reading' && m.tag !== 'deposit')) continue;
      byDate.set(m.date, [...(byDate.get(m.date) || []), m]);
    }
    for (const [date, list] of byDate) {
      if (list.length < 2) continue;
      const net = plus(...list.map(signedCents));
      if (net === ZERO && list.some(m => m.type === 'IN') && list.some(m => m.type === 'OUT')) {
        out.push({ accountId: a.id, accountName: a.name, date, movements: list });
      }
    }
  }
  return out.sort((x, y) => y.date.localeCompare(x.date));
};
