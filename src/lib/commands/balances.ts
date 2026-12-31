// « Actualiser les soldes » : nouveaux soldes constatés sur un ou plusieurs comptes, ventilés
// en mouvements de la bonne nature :
// - intérêts crédités → `adjustment` (comptent dans les soldes, jamais comme épargne) ;
// - placement qui suit ses versements (PEA, AV…) → argent versé/retiré (épargne) et
//   variation de valeur (`valuation`) ;
// - reste de la hausse d'un livret ou d'un compte → versement/retrait (épargne) ;
// - part des parents → `parental`.
// Saisie illisible = refus (jamais 0), montants arrondis au centime, part propre ≥ 0.
import type { AccountMovement, SavingsAccount } from '../../types';
import { livePayIdsOf, prepareAccountsUndo, round2 } from '../accountOps';
import { balanceAt, depositsAfterCashFlow, isBalanceReading, tracksDeposits } from '../finance';
import { formatEUR } from '../format';
import { EPS, signedAmount } from '../money';
import { CommandResult, CommandState, fail } from './types';
import { withBalanceCheck } from './accounts';

export interface BalanceUpdate {
  accountId: string;
  /** Date du relevé, 'YYYY-MM-DD'. */
  date: string;
  /** Nouvelle part propre et nouvelle part des parents, déjà lues (`null` = saisie illisible). */
  owned: number | null;
  parental: number | null;
  /**
   * Placements suivis seulement (ignoré ailleurs) : versements cumulés saisis
   * (`undefined` = inconnus, `null` = illisibles). Inchangés + `cashFlow` : mis à jour d'après lui.
   */
  deposits?: number | null;
  /** Part de la hausse de VOTRE part qui est des intérêts crédités (hors épargne). */
  interest?: number;
  /** Libellé du mouvement d'intérêts (« Intérêts 2026 »). */
  interestLabel?: string;
  /**
   * Date du mouvement d'intérêts quand elle diffère du relevé : les intérêts d'une année,
   * crédités au 31 décembre et vus en janvier, sont datés `AAAA-12-31` (sinon ils tombaient
   * dans l'année suivante : patrimoine de fin d'année et « Votre année » sous-estimés).
   * Jamais après la date du relevé.
   */
  interestDate?: string;
  /** Placements suivis : argent réellement versé (+) ou retiré (−) ; le reste de l'écart est une valorisation. */
  cashFlow?: number;
  /**
   * La part de `cashFlow` qui corrige des versements déjà notés (en moins), ou annule une telle
   * correction (en plus) : ni un versement, ni un retrait. Une ligne marquée par versement corrigé, à sa
   * date et avec sa paie (`of` : ce versement). `opening` : elle corrige le solde initial, qui n'a
   * jamais été de l'épargne.
   */
  depositCorrections?: { amount: number; date: string; payId?: string; of?: string; opening?: boolean }[];
  /**
   * Solde déjà relu à la banque APRÈS la date de ce relevé (clôture de l'année faite en janvier) :
   * il fait foi, il ne bouge pas. `amount` (écart appris à la date du relevé) est donc repris à la
   * date de cette relecture, avec sa nature (marque `reread`) : c'est elle qui l'avait absorbé.
   * `label` : celui de l'écart, à la date du relevé. `owned` est la part propre d'aujourd'hui.
   */
  reread?: { amount: number; date: string; label: string; kind?: 'adjustment' | 'valuation' };
  /**
   * Mouvements déjà notés après la date du relevé, mais qui étaient dans ce solde : ils prennent sa
   * date. `asInterest` : ce sont les intérêts, notés sous un autre nom (hors épargne désormais).
   * Le solde d'aujourd'hui les comprend déjà.
   */
  redate?: { id: string; asInterest?: boolean }[];
  /**
   * Les intérêts dépassent la hausse (ou le solde a baissé) : un retrait n'était pas noté.
   * L'utilisateur l'a confirmé ; sans cela, la saisie est refusée.
   */
  missingWithdrawal?: boolean;
  /**
   * « Inchangé » : le solde affiché est confirmé tel quel. Sans écart, le constat est daté du
   * relevé (`balanceCheckedAt`), sans aucun mouvement : le rappel « Solde à vérifier »
   * s'éteint. Avec un écart, l'actualisation date déjà le constat (sans effet).
   */
  confirm?: boolean;
  /**
   * Aucun solde n'a été lu : seuls des intérêts ou un versement sont saisis (clôture de
   * l'année). Le compte change, mais la date du dernier solde constaté ne bouge pas.
   */
  unverified?: boolean;
  /** Instant où ce solde est noté (temps universel) ; absent : inconnu (voir balanceNotedAt). */
  notedAt?: string;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Ce qu'un solde relu plus tard comprenait déjà (voir `reread`). */
const REREAD_LABEL = 'Reprise sur le solde relu';

/** Nouveau compte et mouvements créés, ou message d'erreur ; `null` si rien ne change. */
export const planBalanceUpdate = (
  acc: SavingsAccount,
  u: BalanceUpdate,
): { account: SavingsAccount; created: AccountMovement[] } | { error: string } | null => {
  const name = acc.name;
  if (u.owned === null || u.parental === null || !Number.isFinite(u.owned) || !Number.isFinite(u.parental))
    return { error: `${name} : montant illisible.` };
  const owned = round2(u.owned);
  const parental = round2(u.parental);
  if (owned < 0) return { error: `${name} : votre part ne peut pas être négative.` };
  if (parental < 0) return { error: `${name} : la part des parents ne peut pas être négative.` };
  if (!ISO_DAY.test(u.date)) return { error: `${name} : date du relevé invalide.` };
  const tracked = tracksDeposits(acc.type);
  if (
    tracked &&
    (u.deposits === null || (u.deposits !== undefined && !(Number.isFinite(u.deposits) && u.deposits >= 0)))
  ) {
    return { error: `${name} : versements cumulés illisibles.` };
  }
  const reread = u.reread && Math.abs(u.reread.amount) >= 0.005 ? u.reread : undefined;
  if (reread && !(Number.isFinite(reread.amount) && ISO_DAY.test(reread.date) && reread.date > u.date))
    return { error: `${name} : date de relecture invalide.` };
  // Écart à la date du relevé (celui d'aujourd'hui, plus ce qu'une relecture a déjà absorbé).
  const ownDiff = round2(owned - acc.ownedAmount + (reread?.amount ?? 0));
  const interest = round2(Math.max(0, u.interest ?? 0));
  if (!Number.isFinite(interest)) return { error: `${name} : intérêts illisibles.` };
  if (interest > Math.max(0, ownDiff) + EPS && !u.missingWithdrawal) {
    return {
      error: `${name} : les intérêts (${formatEUR(interest, 2)}) dépassent la hausse de votre part (${formatEUR(Math.max(0, ownDiff), 2)}).`,
    };
  }
  const cash = tracked ? round2(u.cashFlow ?? 0) : 0;
  if (!Number.isFinite(cash)) return { error: `${name} : versement illisible.` };
  const corrections = tracked ? (u.depositCorrections ?? []) : [];
  const corrected = round2(corrections.reduce((s, c) => s + c.amount, 0));
  if (
    !Number.isFinite(corrected) ||
    corrections.some(c => c.amount * cash < 0 || !ISO_DAY.test(c.date) || c.date > u.date) ||
    Math.abs(corrected) > Math.abs(cash) + EPS
  )
    return { error: `${name} : versement corrigé illisible.` };
  if (cash - corrected < 0 && corrected - cash > acc.ownedAmount + EPS)
    return { error: `${name} : retrait supérieur à votre part (${formatEUR(acc.ownedAmount, 2)}).` };

  const redate = new Map((u.redate ?? []).map(r => [r.id, r]));
  if ([...redate.keys()].some(id => !acc.movements.some(m => m.id === id)))
    return { error: `${name} : un mouvement a changé entre-temps. Rouvrez la feuille, puis recommencez.` };
  const movements = acc.movements.map((m): AccountMovement => {
    const r = redate.get(m.id);
    return !r ? m : { ...m, date: u.date, ...(r.asInterest ? { kind: 'adjustment', tag: 'interest' } : {}) };
  });

  const created: AccountMovement[] = [];
  const push = (
    amount: number,
    label: string,
    {
      kind,
      tag,
      date = u.date,
      payId,
      rereadOf,
      correctionOf,
    }: Partial<Pick<AccountMovement, 'kind' | 'tag' | 'date' | 'payId' | 'rereadOf' | 'correctionOf'>> = {},
  ) => {
    const a = round2(amount);
    if (Math.abs(a) <= 0.001) return;
    created.push({
      id: crypto.randomUUID(),
      date,
      amount: Math.abs(a),
      type: a > 0 ? 'IN' : 'OUT',
      label: `${label} (${a > 0 ? '+' : '-'})`,
      ...(kind ? { kind } : {}),
      ...(tag ? { tag } : {}),
      ...(payId ? { payId } : {}),
      ...(rereadOf ? { rereadOf } : {}),
      ...(correctionOf ? { correctionOf } : {}),
    });
  };
  const interestDate =
    u.interestDate && ISO_DAY.test(u.interestDate) && u.interestDate < u.date ? u.interestDate : u.date;
  if (interest > 0.001) {
    created.push({
      id: crypto.randomUUID(),
      date: interestDate,
      amount: interest,
      type: 'IN',
      label: u.interestLabel?.trim() || 'Intérêts',
      kind: 'adjustment',
      tag: 'interest',
    });
  }
  if (tracked) {
    for (const { amount, date, payId, of, opening } of corrections) {
      push(amount, opening ? 'Solde initial corrigé' : 'Versement corrigé', {
        tag: opening ? 'initial' : 'deposit-correction',
        date,
        payId,
        correctionOf: of,
      });
    }
    push(cash - corrected, cash > 0 ? 'Versement' : 'Retrait');
    push(ownDiff - interest - cash, 'Valorisation', { kind: 'valuation', tag: 'reading' });
  } else {
    // Même nature que la relecture dont cet écart est tiré : une correction hors épargne le reste.
    push(ownDiff - interest, reread?.label ?? 'Actualisation', { kind: reread?.kind, tag: 'reading' });
  }
  if (reread) {
    // Les écarts constatés ce jour-là, qui comprenaient déjà ce montant : ils se lisent avec la reprise.
    const absorbing = acc.movements
      .filter(m => m.date === reread.date && m.kind === reread.kind && isBalanceReading(m) && m.tag !== 'reread')
      .map(m => m.id);
    push(-reread.amount, REREAD_LABEL, {
      kind: reread.kind,
      tag: 'reread',
      date: reread.date,
      ...(absorbing.length > 0 ? { rereadOf: absorbing } : {}),
    });
  }
  // Lignes qui se compensent : le solde du jour n'en dépend pas, elles se suppriment ensemble. Des
  // intérêts qui, eux, s'ajoutent au solde restent une ligne ordinaire.
  const net = (list: AccountMovement[]) => Math.abs(list.reduce((s, m) => s + signedAmount(m), 0)) < EPS;
  const group = [created, created.filter(m => m.tag !== 'interest')].find(list => list.length > 1 && net(list));
  if (group) {
    const groupId = crypto.randomUUID();
    group.forEach(m => {
      m.groupId = groupId;
    });
  }
  push(parental - acc.parentalCapital, 'Part des parents', { kind: 'parental' });

  let totalDeposits = acc.totalDeposits;
  if (tracked) {
    const typed = u.deposits ?? undefined;
    if (typed === undefined) totalDeposits = undefined;
    else if (acc.totalDeposits === undefined || Math.abs(typed - acc.totalDeposits) > EPS)
      totalDeposits = round2(typed);
    else if (cash !== 0) totalDeposits = depositsAfterCashFlow(acc, cash);
    // Le retrait emporte une part des gains : son effet se note avec lui. Un chiffre relevé en même
    // temps, plus haut qu'avant, ne vient pas de ce retrait : pas de note.
    if (acc.totalDeposits !== undefined && totalDeposits !== undefined) {
      // Une correction s'arrête à 0 € : elle note ce qu'elle a vraiment retiré.
      let moved = 0;
      for (const m of created.filter(x => x.tag === 'deposit-correction' || x.tag === 'initial')) {
        const real = Math.max(signedAmount(m), round2(-acc.totalDeposits - moved));
        if (real !== signedAmount(m)) m.depositsDelta = real;
        moved = round2(moved + real);
      }
      const withdrawal = created.find(m => m.type === 'OUT' && !m.kind && !m.tag);
      const effect = round2(totalDeposits - acc.totalDeposits - moved);
      if (withdrawal && effect < 0) withdrawal.depositsDelta = effect;
    }
  }
  if (created.length === 0 && redate.size === 0 && totalDeposits === acc.totalDeposits) return null;
  const account: SavingsAccount = {
    // Solde constaté à la date du relevé (jamais reculée par un relevé plus ancien).
    ...(u.unverified ? acc : withBalanceCheck(acc, u.date, u.notedAt)),
    ownedAmount: owned,
    parentalCapital: parental,
    totalAmount: round2(owned + parental),
    totalDeposits,
    movements: [...movements, ...created],
  };
  // Le solde du jour ne bouge pas, celui de la date du relevé, si : votre part y reste positive.
  if (reread && ownDiff < 0 && balanceAt(account, u.date) < -EPS)
    return { error: `${name} : votre part ne peut pas être négative.` };
  return { account, created };
};

/**
 * Enregistre les nouveaux soldes. Refus global si une seule saisie est invalide (rien n'est
 * enregistré à moitié). Un compte disparu entre-temps est ignoré.
 */
export const updateBalances = (
  state: CommandState,
  input: { updates: BalanceUpdate[] },
): CommandResult<{ changedIds: string[]; createdIds: string[] }> => {
  const planned = new Map<string, SavingsAccount>();
  const createdIds: string[] = [];
  // Soldes confirmés tels quels (« Inchangé »), pour le message.
  const confirmedIds = new Set<string>();
  for (const u of input.updates) {
    const acc = state.accounts.find(a => a.id === u.accountId);
    if (!acc) continue;
    const p = planBalanceUpdate(acc, u);
    if (!p) {
      if (!u.confirm || !ISO_DAY.test(u.date)) continue;
      const checked = withBalanceCheck(acc, u.date, u.notedAt);
      if (checked.balanceCheckedAt === acc.balanceCheckedAt && checked.balanceNotedAt === acc.balanceNotedAt) continue;
      planned.set(acc.id, checked);
      confirmedIds.add(acc.id);
      continue;
    }
    if ('error' in p) return fail('invalid', p.error);
    planned.set(acc.id, p.account);
    createdIds.push(...p.created.map(m => m.id));
  }
  if (planned.size === 0) return fail('nothing-to-do', 'Aucun solde modifié.');
  const changedIds = [...planned.keys()];
  const accounts = state.accounts.map(a => planned.get(a.id) ?? a);
  const undoAccounts = prepareAccountsUndo(state.accounts, accounts);
  const only = planned.size === 1 ? [...planned.values()][0] : undefined;
  return {
    ok: true,
    changedIds,
    createdIds,
    next: { accounts },
    message:
      confirmedIds.size === planned.size
        ? only
          ? `${only.name} : solde confirmé`
          : `${planned.size} soldes confirmés`
        : only
          ? `${only.name} actualisé`
          : `${planned.size} comptes actualisés`,
    undo: current => {
      const r = undoAccounts(current.accounts, livePayIdsOf(current));
      return r.ok ? { accounts: r.accounts } : r;
    },
  };
};
