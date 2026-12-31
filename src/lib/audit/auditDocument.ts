// « Vérifier mes données » (AUDIT-DATA-12) : l'historique des mouvements explique-t-il vraiment les
// soldes ? Fonction pure, en centimes entiers, sans rien modifier. Un écart vient d'un défaut passé
// ou d'un fichier retouché : le corriger est proposé (commands/repair), jamais fait d'office.
// Ce qui reste normal n'est pas un écart, mais est dit (`notes`) : le solde de départ d'un vieux
// compte, jamais noté, ou un virement dont l'autre compte a été supprimé de Pécule.
import type { AccountMovement, GlobalAppData, SavingsAccount } from '../../types';
import { withClosedAccounts } from '../closedAccounts';
import { isInitialBalance, isSavingsAccount, tracksDeposits } from '../finance';
import { depositsEffect } from '../accountOps';
import { type Cents, ZERO, fromCents, minus, plus, signedCents, toCents } from '../cents';
import { isISODay, isOldISODay } from '../dates';
import { must } from '../must';

export type BalancePart = 'own' | 'parental';

export type DataGap =
  /** Solde du compte différent de son départ plus ses mouvements. `amount` : solde moins historique. */
  | { kind: 'balance'; key: string; accountId: string; name: string; part: BalancePart; amount: number }
  /** Virement interne sans deux moitiés opposées. */
  | {
      kind: 'transfer';
      key: string;
      accountId: string;
      name: string;
      linkId: string;
      legs: number;
      date: string;
      amount: number;
    }
  /** Mouvements rattachés à une paie qui n'existe plus. */
  | { kind: 'pay'; key: string; accountId: string; name: string; payId: string; count: number; date: string }
  /** Versements cumulés plus petits que les versements notés. `noted` : ce que disent les mouvements. */
  | { kind: 'deposits'; key: string; accountId: string; name: string; total: number; noted: number }
  /** Date ou montant illisible, à corriger dans l'écran où se trouve l'entrée. */
  | {
      kind: 'unreadable';
      key: string;
      name: string;
      where: 'account' | 'subscription' | 'donation';
      what: 'date' | 'montant';
      accountId?: string;
    };

export type AccountNote =
  /** Solde de départ jamais noté (compte d'avant cette règle) : déduit du solde d'aujourd'hui. */
  | { kind: 'start'; amount: number }
  /** Virements dont l'autre compte a été supprimé : comptés comme des versements ou des retraits. */
  | { kind: 'other-gone'; count: number };

export interface AccountAudit {
  accountId: string;
  name: string;
  movements: number;
  gaps: number;
  notes: AccountNote[];
}
export interface DataAudit {
  gaps: DataGap[];
  accounts: AccountAudit[];
}

type AccountsDoc = Partial<Pick<GlobalAppData, 'accounts' | 'closedAccounts' | 'pays'>>;
type AuditedDoc = AccountsDoc & Partial<Pick<GlobalAppData, 'subscriptions' | 'donations'>>;

export const isPart =
  (part: BalancePart) =>
  (m: AccountMovement): boolean =>
    (m.kind === 'parental') === (part === 'parental');
/** Mouvement qui note le solde de départ d'une part. */
export const isStartOf =
  (part: BalancePart) =>
  (m: AccountMovement): boolean =>
    part === 'own' ? isInitialBalance(m) : m.kind === 'parental' && m.tag === 'initial';

/** Solde d'une part moins la somme de ses mouvements. */
const unexplained = (a: SavingsAccount, part: BalancePart): Cents =>
  minus(
    toCents(part === 'own' ? a.ownedAmount : a.parentalCapital),
    ...a.movements.filter(isPart(part)).map(signedCents),
  );

const startNeverNoted = (a: SavingsAccount, part: BalancePart, rest: Cents): boolean =>
  (rest > ZERO && !a.movements.some(isStartOf(part))) || (rest < ZERO && !a.movements.some(isPart(part)));

const balanceGaps = (a: SavingsAccount, notes: AccountNote[]): DataGap[] => {
  let start = ZERO;
  const gaps = (['own', 'parental'] as const).flatMap((part): DataGap[] => {
    const rest = unexplained(a, part);
    if (rest === ZERO) return [];
    // Aucun départ noté : ce que l'historique n'explique pas était déjà là, sauf s'il en dit trop. Sans
    // un seul mouvement, tout le solde était déjà là, même un découvert.
    if (startNeverNoted(a, part, rest)) {
      start = plus(start, rest);
      return [];
    }
    return [
      { kind: 'balance', key: `balance:${a.id}:${part}`, accountId: a.id, name: a.name, part, amount: fromCents(rest) },
    ];
  });
  if (start !== ZERO) notes.push({ kind: 'start', amount: fromCents(start) });
  return gaps;
};

/**
 * Versements cumulés d'un placement : ceux d'avant le premier mouvement, déduits, ne peuvent pas être
 * négatifs. `null` : suivi absent, ou effet d'un ancien retrait introuvable (rien à affirmer).
 */
const notedDeposits = (a: SavingsAccount): Cents | null => {
  if (a.totalDeposits === undefined || !tracksDeposits(a.type)) return null;
  let sum = ZERO;
  for (const m of a.movements) {
    const effect = depositsEffect(a, m);
    if (effect === undefined) return null;
    sum = plus(sum, toCents(effect));
  }
  return sum;
};

interface Leg {
  account: SavingsAccount;
  m: AccountMovement;
}
/** « Pas de l'épargne » sur une moitié (Mouvements) ne casse pas le virement ; une autre nature, si. */
const isTransferKind = ({ m }: Leg): boolean => !m.kind || m.kind === 'adjustment';
const isPair = ([a, b, ...more]: Leg[]): boolean =>
  !!a &&
  !!b &&
  more.length === 0 &&
  a.account.id !== b.account.id &&
  a.m.type !== b.m.type &&
  toCents(a.m.amount) === toCents(b.m.amount) &&
  a.m.date === b.m.date &&
  isTransferKind(a) &&
  isTransferKind(b);

/** Compte dans Pécule ce jour-là : un mouvement le prouve, ou un vieux compte au départ jamais noté. */
const knownOn = (a: SavingsAccount, iso: string): boolean =>
  a.movements.some(m => m.date <= iso) ||
  (['own', 'parental'] as const).some(part => startNeverNoted(a, part, unexplained(a, part)));

/**
 * Le libellé d'une moitié (« Virement vers LDDS », « Virement d'Épargne ») nomme-t-il un autre compte
 * encore là, et déjà dans Pécule ce jour-là ? Supprimé puis recréé sous le même nom, ce n'est plus lui.
 */
const namesLiveAccount = ({ account, m }: Leg, accounts: readonly SavingsAccount[]): boolean =>
  accounts.some(a => {
    const name = a.name.trim().toLocaleLowerCase('fr');
    const label = m.label.trim().toLocaleLowerCase('fr');
    return (
      a.id !== account.id &&
      name !== '' &&
      label.endsWith(name) &&
      /[\s'’]$/.test(label.slice(0, -name.length)) &&
      knownOn(a, m.date)
    );
  });

/** Contrôle des comptes seuls : soldes, virements, paies, versements cumulés, dates des mouvements. */
export const auditAccounts = (doc: AccountsDoc): DataAudit => {
  const accounts = doc.accounts ?? [];
  const payIds = doc.pays ? new Set(doc.pays.map(p => p.id)) : null;
  const links = new Map<string, Leg[]>();
  for (const account of withClosedAccounts({ accounts, closedAccounts: doc.closedAccounts })) {
    for (const m of account.movements)
      if (m.linkId) links.set(m.linkId, [...(links.get(m.linkId) ?? []), { account, m }]);
  }
  const broken = new Map<string, Leg[]>();
  const gone = new Map<string, number>();
  for (const [linkId, legs] of links) {
    if (isPair(legs)) continue;
    const [only] = legs;
    // Une moitié seule est normale quand l'autre compte n'est plus là : dite, sans être un écart.
    if (only && legs.length === 1 && isTransferKind(only) && !namesLiveAccount(only, accounts))
      gone.set(only.account.id, (gone.get(only.account.id) ?? 0) + 1);
    else broken.set(linkId, legs);
  }
  const gaps: DataGap[] = [];
  const audits = accounts.map((a): AccountAudit => {
    const notes: AccountNote[] = [];
    const own: DataGap[] = balanceGaps(a, notes);
    for (const [linkId, legs] of broken) {
      const first = must(legs[0], 'moitié de virement');
      if (first.account.id !== a.id) continue;
      own.push({
        kind: 'transfer',
        key: `transfer:${linkId}`,
        accountId: a.id,
        name: a.name,
        linkId,
        legs: legs.length,
        date: first.m.date,
        amount: first.m.amount,
      });
    }
    const orphans = new Map<string, AccountMovement[]>();
    for (const m of a.movements)
      if (payIds && m.payId && !payIds.has(m.payId)) orphans.set(m.payId, [...(orphans.get(m.payId) ?? []), m]);
    for (const [payId, moves] of orphans) {
      own.push({
        kind: 'pay',
        key: `pay:${a.id}:${payId}`,
        accountId: a.id,
        name: a.name,
        payId,
        count: moves.length,
        date: must(moves[0], 'mouvement de la paie').date,
      });
    }
    const noted = notedDeposits(a);
    if (noted !== null && noted > toCents(a.totalDeposits ?? 0)) {
      own.push({
        kind: 'deposits',
        key: `deposits:${a.id}`,
        accountId: a.id,
        name: a.name,
        total: a.totalDeposits ?? 0,
        noted: fromCents(noted),
      });
    }
    if (a.movements.some(m => !isISODay(m.date)))
      own.push({
        kind: 'unreadable',
        key: `date:${a.id}`,
        name: a.name,
        where: 'account',
        what: 'date',
        accountId: a.id,
      });
    const lone = gone.get(a.id) ?? 0;
    if (lone > 0 && isSavingsAccount(a.type)) notes.push({ kind: 'other-gone', count: lone });
    gaps.push(...own);
    return { accountId: a.id, name: a.name, movements: a.movements.length, gaps: own.length, notes };
  });
  // Virement cassé dont la première moitié est sur un compte supprimé : dit au nom de ce compte.
  for (const [linkId, legs] of broken) {
    const { account, m } = must(legs[0], 'moitié de virement');
    if (accounts.some(a => a.id === account.id)) continue;
    gaps.push({
      kind: 'transfer',
      key: `transfer:${linkId}`,
      accountId: account.id,
      name: account.name,
      linkId,
      legs: legs.length,
      date: m.date,
      amount: m.amount,
    });
  }
  return { gaps, accounts: audits };
};

/** Contrôle du fichier entier : les comptes, puis les entrées que migrate() a dû neutraliser. */
export const auditDocument = (doc: AuditedDoc): DataAudit => {
  const { gaps, accounts } = auditAccounts(doc);
  const lists: DataGap[] = [];
  for (const s of doc.subscriptions ?? []) {
    const what = !isOldISODay(s.anchorDate) ? 'date' : s.amount <= 0 ? 'montant' : null;
    if (what)
      lists.push({ kind: 'unreadable', key: `subscription:${s.id}`, name: s.name, where: 'subscription', what });
  }
  for (const d of doc.donations ?? []) {
    const what = !isISODay(d.date) ? 'date' : d.amount <= 0 ? 'montant' : null;
    if (what)
      lists.push({ kind: 'unreadable', key: `donation:${d.id}`, name: d.organization, where: 'donation', what });
  }
  return { gaps: [...gaps, ...lists], accounts };
};
