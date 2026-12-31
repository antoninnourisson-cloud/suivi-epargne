// Commandes de la paie reçue (rituel « Ma paie », liste « Où le placer ») : enregistrer la
// paie et ce qui en a été fait, la modifier, la supprimer. Une seule commande crée tous les
// versements d'épargne cochés (IN, « Virement de paie », date des virements, rattachés à la
// paie par `payId`) ; les virements de la paie (charges, plaisir…) sont de simples coches, et
// « Déjà enregistré » coche sans rien créer. Une seule annulation remet tout à l'identique
// (ou inverse la seule opération, sans écraser les coches faites depuis, ou refuse sans rien
// changer si un retrait ultérieur en dépend).
// La paie garde le solde du compte courant lu dans le rituel (`balance`) ; « Tout est fait
// comme conseillé » enregistre aussi ce qui reste vraiment sur ce compte (`currentReading`),
// ajusté si une ligne est décochée/recochée ensuite tant qu'aucun solde plus récent n'a été lu.
import type {
  AccountMovement,
  ExtraNature,
  PayBalance,
  PayChecklist,
  PayChecklistLine,
  PayRecord,
  SavingsAccount,
} from '../../types';
import {
  applyMovement,
  isRestitutionMovement,
  livePayIdsOf,
  prepareAccountsUndo,
  removeMovements,
  type AccountsUndo,
} from '../accountOps';
import { storedPayLines } from '../finance';
import { balanceForAmount, receivedTotal } from '../payDistribution';
import { planBalanceUpdate } from './balances';
import { withBalanceCheck } from './accounts';
import { EPS, round2, signedAmount } from '../money';
import { formatEUR, formatSignedEUR } from '../format';
import { savingsMonthOf, savingsMonthOfPay } from '../payCalendar';
import { isCurrentReadingLive, liveDone, newPayId, payMovements } from '../payRecords';
import { EXTRA_NATURE_TITLE, isExtraNature } from '../extraNature';
import { revertFields, sameContent } from '../sameContent';
import { CommandError, CommandResult, CommandState, fail } from './types';

/** Libellé des versements créés par la paie (le même qu'avant, cherchable dans le Journal). */
export const PAY_DEPOSIT_LABEL = 'Virement de paie';
const CHECK_CURRENT_NOTE = ' · Vérifiez le solde du compte courant.';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/;
const isDay = (v: unknown): v is string => typeof v === 'string' && ISO_DAY.test(v);
const amountOk = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const finiteOk = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const balanceOk = (b: PayBalance): boolean =>
  finiteOk(b.before) &&
  (b.seen === undefined || finiteOk(b.seen)) &&
  (b.debited === undefined || amountOk(b.debited)) &&
  ['typed', 'known', 'estimated', 'unknown'].includes(b.source);
/** Solde arrondi au centime (« Je ne sais pas » : rien d'autre que la source). */
const cleanBalance = (b: PayBalance): PayBalance =>
  b.source === 'unknown'
    ? { before: 0, source: 'unknown' }
    : {
        ...(b.seen !== undefined ? { seen: round2(b.seen) } : {}),
        before: round2(b.before),
        source: b.source,
        ...(b.withPay !== undefined ? { withPay: b.withPay } : {}),
        ...(b.debited ? { debited: round2(b.debited) } : {}),
      };

/** Lignes dont l'argent reste sur le compte courant : abonnements payés par carte, plaisir. */
const STAYS_ON_CURRENT = new Set(['t:subscriptions', 't:leisure']);

type Done = PayChecklist['done'];
/** Argent que cocher cette ligne fait sortir du compte courant (« Déjà enregistré » : déjà sorti, 0). */
const leavesCurrent = (key: string, entry: Done[string] | undefined): number =>
  !entry || STAYS_ON_CURRENT.has(key) || entry.alreadyRecorded ? 0 : entry.amount;
type CurrentReading = NonNullable<PayRecord['currentReading']>;
const paysOf = (s: { pays?: PayRecord[] }): PayRecord[] => s.pays ?? [];

/** La paie : nouvelle (sans `id`) ou existante (`id`, seuls les champs donnés changent). */
export interface PayInput {
  id?: string;
  receivedOn?: string;
  /** Mois d'épargne choisi ; absent : règle du 15 (ou le choix déjà fait pour cette paie). */
  savingsMonth?: string;
  amount?: number;
  bonus?: number;
  kind?: 'extra';
  /** Versement en plus : sa nature (Remboursement, Vente, Cadeau, Autre) ; ignorée pour une paie. */
  nature?: ExtraNature;
  /** « À placer sur cette paie » saisi ; `null` : retour au calcul (« Modifier la paie »). */
  toSave?: number | null;
  payslipId?: string;
  /** Compte courant au moment de la paie (bloc « Compte courant » du rituel) ; `null` : retiré. */
  balance?: PayBalance | null;
  /** Frais avancés remboursés avec cette paie (hors de `amount`), et leurs lignes (lib/advances). */
  reimbursed?: number;
  advanceIds?: string[];
}

/** Une ligne faite : montant réel, compte réellement crédité s'il change, ou déjà enregistrée. */
export interface PayLineDone {
  key: string;
  amount: number;
  accountId?: string;
  alreadyRecorded?: boolean;
}

export interface RecordPayInput {
  pay: PayInput;
  /** Répartition conseillée pour ce montant (lignes « Autre compte » comprises, `added`). */
  lines: PayChecklistLine[];
  /** Épargne conseillée sans compte où la placer (PayRecord.unplaced) ; absent : inchangée. */
  unplaced?: number;
  done: PayLineDone[];
  /** Date des virements ('YYYY-MM-DD') : date des versements créés. */
  transferDate: string;
  /**
   * « Tout est fait comme conseillé » : compte courant où arrive la paie. Son solde est
   * enregistré à ce qui y reste vraiment (reste d'avant la paie + paie − lignes sorties du
   * compte ; les abonnements par carte et le plaisir y restent), à la date des virements.
   * Seulement si le solde d'avant la paie est connu ; annulé avec le reste.
   */
  currentAccountId?: string;
  /** Instant de la coche (temps universel) quand les virements sont d'aujourd'hui (lib/lowPoint). */
  tickedAt?: string;
  /** Identifiants imposés (tests) : paie, puis versements dans l'ordre des lignes faites. */
  ids?: { pay?: string; movements?: string[] };
}

const replaceOrAdd = (pays: PayRecord[], next: PayRecord) =>
  pays.some(p => p.id === next.id) ? pays.map(p => (p.id === next.id ? next : p)) : [...pays, next];

/** Premier compte dont la part propre deviendrait négative (et ne l'était pas déjà). */
const negativeAfter = (after: SavingsAccount[], before: SavingsAccount[]) =>
  after.find(a => a.ownedAmount < -EPS && (before.find(b => b.id === a.id)?.ownedAmount ?? 0) >= -EPS);

/** Retire des versements (soldes ET versements cumulés), avec le garde-fou de la part propre. */
const removeDeposits = (
  state: CommandState,
  legs: { accountId: string; movement: AccountMovement }[],
): { ok: true; accounts: SavingsAccount[] } | { ok: false; code: 'forbidden'; error: string } => {
  if (legs.some(l => isRestitutionMovement(l.movement)))
    return { ok: false, code: 'forbidden', error: "La restitution s'annule depuis Part parentale." };
  const accounts = state.accounts.map(acc =>
    removeMovements(acc, new Set(legs.filter(l => l.accountId === acc.id).map(l => l.movement.id))),
  );
  const negative = negativeAfter(accounts, state.accounts);
  if (negative) {
    return {
      ok: false,
      code: 'forbidden',
      error: `Impossible de retirer ces versements : votre part sur ${negative.name} passerait à ${formatEUR(negative.ownedAmount, 2)}. Supprimez d'abord les retraits qui en dépendent.`,
    };
  }
  return { ok: true, accounts };
};

// ---------------------------------------------------------------------------
// Compte courant après « Tout est fait » (AUDIT-FIN-20)
// ---------------------------------------------------------------------------

const computeStays = (
  balance: PayBalance,
  amount: number,
  reimbursed: number,
  lines: PayChecklistLine[],
  done: Done,
): number => {
  const out = lines.reduce((s, l) => {
    const entry = done[l.key];
    return STAYS_ON_CURRENT.has(l.key) || !entry ? s : s + entry.amount;
  }, 0);
  // Les prélèvements rendus à `before` ont bien quitté le compte.
  return round2(balance.before + round2(amount) + reimbursed - (balance.debited ?? 0) - out);
};

/** Retire le constat `cr` du compte courant (mouvement et date de vérification). */
const stripCurrentReading = (acc: SavingsAccount, cr: CurrentReading): SavingsAccount => {
  const mov = cr.movementId ? acc.movements.find(m => m.id === cr.movementId) : undefined;
  const withoutMov = mov ? applyMovement(acc, mov, -1) : acc;
  if (withoutMov.balanceCheckedAt !== cr.date) return withoutMov;
  const { balanceCheckedAt: _checked, ...rest } = withoutMov;
  return cr.checkedBefore ? { ...rest, balanceCheckedAt: cr.checkedBefore } : rest;
};

/**
 * Déplace de `delta` un constat du compte courant : une ligne décochée y laisse son montant, une
 * ligne cochée l'en retire. Rien d'autre n'est recalculé : ce qui a été viré à la main ou marqué
 * « Déjà enregistré » entre-temps est déjà dans le solde. Le constat garde son identifiant.
 * `null` : le compte passerait sous zéro.
 */
const shiftCurrentReading = (
  acc: SavingsAccount,
  cr: CurrentReading,
  delta: number,
): { account: SavingsAccount; reading: CurrentReading } | null => {
  const oldMov = cr.movementId ? acc.movements.find(m => m.id === cr.movementId) : undefined;
  const oldSigned = oldMov ? signedAmount(oldMov) : 0;
  const base = oldMov ? applyMovement(acc, oldMov, -1) : acc;
  const newSigned = round2(oldSigned + delta);
  const newStays = round2(cr.stays + delta);
  if (base.ownedAmount + newSigned < -EPS) return null;
  if (Math.abs(newSigned) < EPS) {
    const { movementId: _m, ...restReading } = cr;
    return { account: base, reading: { ...restReading, stays: newStays } };
  }
  const newMov: AccountMovement = {
    id: cr.movementId ?? crypto.randomUUID(),
    date: cr.date,
    amount: Math.abs(newSigned),
    type: newSigned > 0 ? 'IN' : 'OUT',
    label: `Actualisation (${newSigned > 0 ? '+' : '-'})`,
    tag: 'reading',
  };
  return {
    account: applyMovement(base, newMov, 1),
    reading: { ...cr, stays: newStays, movementId: newMov.id },
  };
};

/**
 * Annule la part « comptes » d'une commande de paie, constat du compte courant compris. Des lignes
 * cochées ou décochées depuis ont pu le déplacer (`now`) : il est remis où la commande l'avait posé
 * (`posed`), la commande est annulée, puis le constat d'avant (`before`) reprend le déplacement que
 * ces lignes lui doivent (`owed`). Relu à la banque entre-temps, un solde fait foi : refus.
 */
const undoWithReading = (
  current: { accounts: SavingsAccount[]; livePayIds?: ReadonlySet<string> },
  undoAccounts: AccountsUndo,
  after: SavingsAccount[],
  readings: { now?: CurrentReading; posed?: CurrentReading; before?: CurrentReading; owed: number },
): { ok: true; accounts: SavingsAccount[]; reading?: CurrentReading } | CommandError => {
  const { now, posed, before, owed } = readings;
  if (sameContent(now, posed)) {
    const r = undoAccounts(current.accounts, current.livePayIds);
    return r.ok ? { ...r, reading: before } : r;
  }
  const name = current.accounts.find(a => a.id === (now ?? posed)!.accountId)?.name ?? 'compte courant';
  // Un constat déplacé garde son mouvement : un autre identifiant, c'est une autre paie du même mois
  // (supprimée puis ressaisie), que cette annulation ne doit pas toucher.
  const otherPay =
    !!posed?.movementId &&
    (now?.movementId
      ? now.movementId !== posed.movementId
      : current.accounts.some(a => a.movements.some(m => m.id === posed.movementId)));
  if (!posed || !now || otherPay || now.accountId !== posed.accountId || !isCurrentReadingLive(current.accounts, now)) {
    return fail(
      'forbidden',
      `Annulation impossible : le solde de « ${name} » a changé avec cette paie depuis. Modifiez ou supprimez la paie à la place.`,
    );
  }
  const posedMov = after.find(a => a.id === posed.accountId)?.movements.find(m => m.id === posed.movementId);
  const rewound = current.accounts.map(a => {
    if (a.id !== posed.accountId) return a;
    const nowMov = now.movementId ? a.movements.find(m => m.id === now.movementId) : undefined;
    const bare = nowMov ? applyMovement(a, nowMov, -1) : a;
    return posedMov ? applyMovement(bare, posedMov, 1) : bare;
  });
  const r = undoAccounts(rewound, current.livePayIds);
  if (!r.ok || !before || Math.abs(owed) < EPS) return r.ok ? { ...r, reading: before } : r;
  const cc = r.accounts.find(a => a.id === before.accountId);
  const shifted = cc ? shiftCurrentReading(cc, before, owed) : null;
  if (!shifted) return fail('forbidden', `Annulation impossible : « ${name} » passerait sous zéro.`);
  return {
    ok: true,
    accounts: r.accounts.map(a => (a.id === before.accountId ? shifted.account : a)),
    reading: shifted.reading,
  };
};

/** Champs d'une paie rendus par une annulation (les lignes et leurs coches ont leurs propres règles). */
const PAY_FIELDS = [
  'receivedOn',
  'savingsMonth',
  'amount',
  'bonus',
  'kind',
  'nature',
  'toSave',
  'payslipId',
  'balance',
  'reimbursed',
  'advanceIds',
] as const;
const revertPayFields = (cur: PayRecord, before: PayRecord, after: PayRecord): PayRecord =>
  revertFields(cur, before, after, PAY_FIELDS);
/** `pay` avec la répartition figée de `from` : ses lignes, et l'épargne sans compte. */
const withPlanOf = (pay: PayRecord, from: Pick<PayRecord, 'lines' | 'unplaced'>): PayRecord => {
  const { unplaced: _u, ...rest } = pay;
  return { ...rest, lines: from.lines, ...(from.unplaced ? { unplaced: from.unplaced } : {}) };
};
const withReading = (pay: PayRecord, reading: CurrentReading | undefined): PayRecord => {
  const { currentReading: _cr, ...rest } = pay;
  return reading ? { ...rest, currentReading: reading } : rest;
};

// ---------------------------------------------------------------------------
// Enregistrer la paie et ce qui a été fait
// ---------------------------------------------------------------------------

export const recordPay = (
  state: CommandState,
  input: RecordPayInput,
): CommandResult<{ payId: string; movementIds: string[]; verifyCurrent: boolean }> => {
  const pays = paysOf(state);
  const existing = input.pay.id ? pays.find(p => p.id === input.pay.id) : undefined;
  if (input.pay.id && !existing) return fail('not-found', 'Paie introuvable.');
  const receivedOn = input.pay.receivedOn ?? existing?.receivedOn;
  if (!isDay(receivedOn)) return fail('invalid', 'Date de réception invalide.');
  if (!isDay(input.transferDate)) return fail('invalid', 'Date des virements invalide.');
  const amount = input.pay.amount ?? existing?.amount;
  if (!amountOk(amount)) return fail('invalid', 'Montant reçu invalide.');
  for (const k of ['bonus', 'toSave'] as const) {
    const v = input.pay[k];
    if (v !== undefined && v !== null && !amountOk(v))
      return fail('invalid', k === 'bonus' ? 'Prime invalide.' : 'Montant à placer invalide.');
  }
  if (input.pay.savingsMonth !== undefined && !MONTH_KEY.test(input.pay.savingsMonth))
    return fail('invalid', "Mois d'épargne invalide.");
  if (input.pay.reimbursed !== undefined && !amountOk(input.pay.reimbursed))
    return fail('invalid', 'Montant remboursé invalide.');
  if (input.pay.balance && !balanceOk(input.pay.balance)) return fail('invalid', 'Solde du compte courant invalide.');
  if (input.pay.nature !== undefined && !isExtraNature(input.pay.nature))
    return fail('invalid', "Nature de l'argent reçu invalide.");

  const extra = (input.pay.kind ?? existing?.kind) === 'extra';
  const nature = extra ? (input.pay.nature ?? existing?.nature) : undefined;
  const depositLabel = nature ? EXTRA_NATURE_TITLE[nature] : PAY_DEPOSIT_LABEL;

  const doneBefore: Done = existing ? liveDone(existing.done, state.accounts) : {};
  const frozen = !!existing && existing.lines.length > 0 && Object.keys(doneBefore).length > 0;
  const given = storedPayLines(input.lines);
  const lines = frozen
    ? [...existing!.lines, ...given.filter(l => !existing!.lines.some(x => x.key === l.key))]
    : given;
  if (new Set(lines.map(l => l.key)).size !== lines.length)
    return fail('invalid', 'Deux lignes de la paie ont la même clé.');

  const todo = input.done.filter(d => !doneBefore[d.key]);
  if (new Set(todo.map(d => d.key)).size !== todo.length) return fail('invalid', 'Une ligne est cochée deux fois.');
  const payId = existing?.id ?? input.ids?.pay ?? newPayId(pays, input.pay.savingsMonth ?? savingsMonthOf(receivedOn));

  const created: { accountId: string; movement: AccountMovement }[] = [];
  const done: Done = { ...doneBefore };
  for (const d of todo) {
    const line = lines.find(l => l.key === d.key);
    if (!line) return fail('invalid', 'Ligne de paie inconnue.');
    const value = round2(d.amount);
    if (!amountOk(value)) return fail('invalid', `Montant invalide pour « ${line.label} ».`);
    const accountId = d.accountId ?? line.accountId;
    const deposit = line.kind === 'saving' && !d.alreadyRecorded && value > 0;
    let movementId: string | undefined;
    if (deposit) {
      const account = accountId ? state.accounts.find(a => a.id === accountId) : undefined;
      if (!account) return fail('not-found', `Le compte « ${line.label} » n'existe plus : choisissez-en un autre.`);
      movementId = input.ids?.movements?.[created.length] ?? crypto.randomUUID();
      created.push({
        accountId: account.id,
        movement: { id: movementId, date: input.transferDate, amount: value, label: depositLabel, type: 'IN', payId },
      });
    }
    done[d.key] = {
      amount: value,
      ...(movementId ? { movementId } : {}),
      ...(d.alreadyRecorded ? { alreadyRecorded: true } : {}),
      ...(accountId && accountId !== line.accountId ? { accountId } : {}),
      ...(!movementId && !d.alreadyRecorded ? { on: input.transferDate } : {}),
      ...(input.tickedAt ? { at: input.tickedAt } : {}),
    };
  }

  const base: Partial<PayRecord> = existing ?? {};
  const {
    bonus: _b,
    toSave: _t,
    kind: _k,
    balance: _bal,
    nature: _n,
    reimbursed: _r,
    advanceIds: _a,
    currentReading: prevReading,
    unplaced: _u,
    ...rest
  } = base;
  const unplaced = round2((frozen ? undefined : input.unplaced) ?? base.unplaced ?? 0);
  const reimbursed = round2(input.pay.reimbursed ?? base.reimbursed ?? 0);
  const advanceIds = input.pay.advanceIds ?? base.advanceIds ?? [];
  const bonus = input.pay.bonus !== undefined ? input.pay.bonus : base.bonus;
  const toSave = input.pay.toSave !== undefined ? (input.pay.toSave ?? undefined) : base.toSave;
  const kind = input.pay.kind ?? base.kind;
  const balance =
    kind === 'extra'
      ? undefined
      : input.pay.balance !== undefined
        ? input.pay.balance
          ? cleanBalance(input.pay.balance)
          : undefined
        : balanceForAmount(
            base.balance,
            existing ? receivedTotal(existing) : receivedTotal({ amount, reimbursed }),
            receivedTotal({ amount, reimbursed }),
          );
  const savingsMonth =
    input.pay.savingsMonth ??
    (existing && existing.receivedOn === receivedOn ? savingsMonthOfPay(existing) : savingsMonthOf(receivedOn));
  const payslipId = input.pay.payslipId ?? base.payslipId;

  let accounts =
    created.length === 0
      ? state.accounts
      : state.accounts.map(acc =>
          created
            .filter(c => c.accountId === acc.id)
            .reduce((cur, c) => applyMovement(cur, c.movement, 1, { trackDeposits: true }), acc),
        );

  // Constat du compte courant : posé par « Tout est fait », ou ajusté si une ligne est recochée ensuite.
  let currentReading: CurrentReading | undefined = prevReading;
  let currentSummary: { name: string; stays: number } | undefined;
  let verifyCurrentNote = false;
  if (input.currentAccountId && balance && balance.source !== 'unknown') {
    const rawCurrent = accounts.find(a => a.id === input.currentAccountId);
    if (rawCurrent) {
      const baseCurrent =
        prevReading && prevReading.accountId === rawCurrent.id && isCurrentReadingLive(accounts, prevReading)
          ? stripCurrentReading(rawCurrent, prevReading)
          : rawCurrent;
      const checkedBefore =
        prevReading && prevReading.accountId === rawCurrent.id
          ? prevReading.checkedBefore
          : rawCurrent.balanceCheckedAt;
      const stays = computeStays(balance, amount, reimbursed, lines, done);
      const planned =
        stays >= baseCurrent.parentalCapital - EPS
          ? planBalanceUpdate(baseCurrent, {
              accountId: baseCurrent.id,
              date: input.transferDate,
              owned: round2(stays - baseCurrent.parentalCapital),
              parental: baseCurrent.parentalCapital,
              confirm: true,
            })
          : { error: 'découvert' };
      if (!planned || !('error' in planned)) {
        const nextCc = planned ? planned.account : withBalanceCheck(baseCurrent, input.transferDate);
        const readingMov = planned?.created[0];
        currentReading = {
          accountId: rawCurrent.id,
          date: input.transferDate,
          stays,
          ...(readingMov ? { movementId: readingMov.id } : {}),
          ...(checkedBefore ? { checkedBefore } : {}),
        };
        currentSummary = { name: rawCurrent.name, stays };
        accounts = accounts.map(a => (a.id === rawCurrent.id ? nextCc : a));
      }
    }
  } else if (prevReading && todo.some(d => leavesCurrent(d.key, done[d.key]) > 0)) {
    if (isCurrentReadingLive(accounts, prevReading)) {
      const cc = accounts.find(a => a.id === prevReading.accountId)!;
      const shifted = shiftCurrentReading(
        cc,
        prevReading,
        -todo.reduce((s, d) => s + leavesCurrent(d.key, done[d.key]), 0),
      );
      if (shifted) {
        currentReading = shifted.reading;
        accounts = accounts.map(a => (a.id === cc.id ? shifted.account : a));
      } else {
        currentReading = undefined;
        verifyCurrentNote = true;
      }
    } else {
      currentReading = undefined;
      verifyCurrentNote = true;
    }
  }

  const pay: PayRecord = {
    ...rest,
    id: payId,
    receivedOn,
    savingsMonth,
    amount: round2(amount),
    ...(bonus ? { bonus: round2(bonus) } : {}),
    ...(kind === 'extra' ? { kind } : {}),
    ...(nature ? { nature } : {}),
    ...(toSave !== undefined ? { toSave: round2(toSave) } : {}),
    ...(payslipId ? { payslipId } : {}),
    ...(balance ? { balance } : {}),
    ...(reimbursed > 0 ? { reimbursed } : {}),
    ...(advanceIds.length > 0 ? { advanceIds } : {}),
    ...(currentReading ? { currentReading } : {}),
    ...(unplaced > 0 ? { unplaced } : {}),
    lines,
    done,
  };
  const nextPays = replaceOrAdd(pays, pay);
  const accountsChanged = accounts !== state.accounts;
  const undoAccounts = prepareAccountsUndo(state.accounts, accounts);
  const movementIds = created.map(c => c.movement.id);
  const allCreatedIds = new Set([
    ...movementIds,
    ...(currentReading?.movementId && currentReading.movementId !== prevReading?.movementId
      ? [currentReading.movementId]
      : []),
  ]);
  const todoKeys = new Set(todo.map(d => d.key));
  const total = round2(created.reduce((s, c) => s + c.movement.amount, 0));
  const one = created.length === 1 ? created[0] : undefined;
  const message =
    (one
      ? `${depositLabel} : ${formatSignedEUR(one.movement.amount)} sur ${state.accounts.find(a => a.id === one.accountId)!.name}`
      : created.length > 1
        ? `${extra ? 'Argent reçu enregistré' : 'Paie enregistrée'} : ${created.length} versements, ${formatEUR(total)} placés`
        : extra
          ? 'Argent reçu enregistré'
          : todo.length > 0
            ? 'Fait'
            : 'Paie enregistrée') +
    (currentSummary ? ` · ${currentSummary.name} : ${formatEUR(currentSummary.stays)}` : '') +
    (verifyCurrentNote ? CHECK_CURRENT_NOTE : '');

  return {
    ok: true,
    payId,
    movementIds,
    verifyCurrent: verifyCurrentNote,
    next: { pays: nextPays, ...(accountsChanged ? { accounts } : {}) },
    message,
    undo: cur => {
      if (!existing) {
        const laterDependent = cur.accounts.some(a =>
          a.movements.some(m => m.payId === payId && !allCreatedIds.has(m.id)),
        );
        if (laterDependent) {
          return fail(
            'forbidden',
            "Annulation impossible : d'autres opérations ont été rattachées à cette paie depuis.",
          );
        }
        const nextPaysOnUndo = cur.pays === nextPays ? state.pays : paysOf(cur).filter(p => p.id !== payId);
        if (!accountsChanged) return { pays: nextPaysOnUndo };
        const accRes = undoWithReading(
          { accounts: cur.accounts, livePayIds: livePayIdsOf({ pays: nextPaysOnUndo }) },
          undoAccounts,
          accounts,
          { now: paysOf(cur).find(p => p.id === payId)?.currentReading, posed: currentReading, owed: 0 },
        );
        if (!accRes.ok) return accRes;
        return { pays: nextPaysOnUndo, accounts: accRes.accounts };
      }

      if (cur.pays === nextPays) {
        if (!accountsChanged) return { pays: state.pays };
        const accRes = undoAccounts(cur.accounts, livePayIdsOf(state));
        if (!accRes.ok) return accRes;
        return { pays: state.pays, accounts: accRes.accounts };
      }

      const curPay = paysOf(cur).find(p => p.id === payId);
      if (!curPay) return fail('forbidden', 'Annulation impossible : cette paie a été supprimée depuis.');
      // Lignes de cette commande décochées depuis : leur argent est déjà revenu, le constat d'avant n'en doit rien.
      const comeBack = todo.reduce((s, d) => s + (curPay.done[d.key] ? 0 : leavesCurrent(d.key, pay.done[d.key])), 0);
      const accRes = undoWithReading(
        { accounts: cur.accounts, livePayIds: livePayIdsOf(cur) },
        undoAccounts,
        accounts,
        {
          now: curPay.currentReading,
          posed: currentReading,
          before: prevReading,
          owed: round2((curPay.currentReading?.stays ?? 0) - (currentReading?.stays ?? 0) - comeBack),
        },
      );
      if (!accRes.ok) return accRes;

      const nextDone = Object.fromEntries(
        Object.entries(curPay.done).filter(([k, v]) => !todoKeys.has(k) || v.movementId !== pay.done[k]?.movementId),
      );
      let reverted = withReading(revertPayFields({ ...curPay, done: nextDone }, existing, pay), accRes.reading);
      if (
        !sameContent(existing.lines, pay.lines) &&
        sameContent(curPay.lines, pay.lines) &&
        Object.keys(liveDone(nextDone, accRes.accounts)).length === 0
      ) {
        reverted = withPlanOf(reverted, existing);
      }
      return {
        pays: paysOf(cur).map(p => (p.id === payId ? reverted : p)),
        ...(accRes.accounts !== cur.accounts ? { accounts: accRes.accounts } : {}),
      };
    },
  };
};

// ---------------------------------------------------------------------------
// Décocher une ligne
// ---------------------------------------------------------------------------

/** Décoche une ligne : son versement est retiré et le compte courant (après « Tout est fait ») est réajusté s'il n'a pas été relu depuis. */
export const uncheckPayLine = (
  state: CommandState,
  input: { payId: string; key: string },
): CommandResult<{ verifyCurrent: boolean }> => {
  const pays = paysOf(state);
  const pay = pays.find(p => p.id === input.payId);
  const entry = pay?.done[input.key];
  if (!pay || !entry) return fail('not-found', 'Ligne introuvable.');
  const { [input.key]: _removed, ...done } = pay.done;
  const leg = payMovements({ done: { [input.key]: entry } }, state.accounts)[0];

  let accounts = state.accounts;
  if (leg) {
    const removed = removeDeposits(state, [leg]);
    if (!removed.ok) return fail(removed.code, removed.error);
    accounts = removed.accounts;
  }

  let nextReading = pay.currentReading;
  let verifyCurrentNote = false;
  const back = leavesCurrent(input.key, entry);
  if (pay.currentReading && back > 0) {
    if (isCurrentReadingLive(accounts, pay.currentReading)) {
      const cc = accounts.find(a => a.id === pay.currentReading!.accountId)!;
      const shifted = shiftCurrentReading(cc, pay.currentReading, back);
      if (shifted) {
        nextReading = shifted.reading;
        accounts = accounts.map(a => (a.id === cc.id ? shifted.account : a));
      } else {
        nextReading = undefined;
        verifyCurrentNote = true;
      }
    } else {
      nextReading = undefined;
      verifyCurrentNote = true;
    }
  }

  const updatedPay: PayRecord = withReading({ ...pay, done }, nextReading);
  const nextPays = pays.map(p => (p.id === pay.id ? updatedPay : p));
  const accountsChanged = accounts !== state.accounts;
  const undoAccounts = prepareAccountsUndo(state.accounts, accounts);
  const baseMsg = leg ? 'Versement annulé' : 'Ligne décochée';

  return {
    ok: true,
    next: { pays: nextPays, ...(accountsChanged ? { accounts } : {}) },
    verifyCurrent: verifyCurrentNote,
    message: baseMsg + (verifyCurrentNote ? CHECK_CURRENT_NOTE : ''),
    undo: current => {
      if (current.pays === nextPays) {
        if (!accountsChanged) return { pays: state.pays };
        const accRes = undoAccounts(current.accounts, livePayIdsOf(state));
        if (!accRes.ok) return accRes;
        return { pays: state.pays, accounts: accRes.accounts };
      }
      const curPay = paysOf(current).find(p => p.id === pay.id);
      if (!curPay) return fail('forbidden', 'Annulation impossible : cette paie a été supprimée depuis.');
      if (curPay.done[input.key] !== undefined) {
        return fail('forbidden', 'Annulation impossible : cette ligne a déjà été recochée depuis.');
      }
      const accRes = undoWithReading(
        { accounts: current.accounts, livePayIds: livePayIdsOf(current) },
        undoAccounts,
        accounts,
        {
          now: curPay.currentReading,
          posed: nextReading,
          before: pay.currentReading,
          owed: round2((curPay.currentReading?.stays ?? 0) - (nextReading?.stays ?? 0)),
        },
      );
      if (!accRes.ok) return accRes;
      const reverted = withReading({ ...curPay, done: { ...curPay.done, [input.key]: entry } }, accRes.reading);
      return {
        pays: paysOf(current).map(p => (p.id === pay.id ? reverted : p)),
        ...(accRes.accounts !== current.accounts ? { accounts: accRes.accounts } : {}),
      };
    },
  };
};

// ---------------------------------------------------------------------------
// Modifier, supprimer
// ---------------------------------------------------------------------------

export interface UpdatePayInput {
  payId: string;
  amount?: number;
  receivedOn?: string;
  savingsMonth?: string;
  /** `null` : retour au calcul. */
  toSave?: number | null;
  /** `null` ou 0 : plus de prime. */
  bonus?: number | null;
  /** Nouveau plan conseillé : appliqué seulement si rien n'est fait (règle du gel). `unplaced` va avec `lines`. */
  lines?: PayChecklistLine[];
  unplaced?: number;
  /** Fiche de paie liée ; `null` : plus de lien. */
  payslipId?: string | null;
  /** Compte courant au moment de la paie ; `null` : retiré. Absent : gardé (« avant la paie » suit le montant si le solde lu comprenait la paie). */
  balance?: PayBalance | null;
}

export const updatePay = (state: CommandState, input: UpdatePayInput): CommandResult => {
  const pays = paysOf(state);
  const pay = pays.find(p => p.id === input.payId);
  if (!pay) return fail('not-found', 'Paie introuvable.');
  if (input.amount !== undefined && !amountOk(input.amount)) return fail('invalid', 'Montant reçu invalide.');
  if (input.receivedOn !== undefined && !isDay(input.receivedOn)) return fail('invalid', 'Date de réception invalide.');
  if (input.savingsMonth !== undefined && !MONTH_KEY.test(input.savingsMonth))
    return fail('invalid', "Mois d'épargne invalide.");
  for (const k of ['bonus', 'toSave'] as const) {
    const v = input[k];
    if (v !== undefined && v !== null && !amountOk(v))
      return fail('invalid', k === 'bonus' ? 'Prime invalide.' : 'Montant à placer invalide.');
  }
  const receivedOn = input.receivedOn ?? pay.receivedOn;
  const chosenByHand = savingsMonthOfPay(pay) !== savingsMonthOf(pay.receivedOn);
  const savingsMonth = input.savingsMonth ?? (chosenByHand ? savingsMonthOfPay(pay) : savingsMonthOf(receivedOn));
  const { bonus: _b, toSave: _t, payslipId: _s, balance: _bal, ...rest } = pay;
  const bonus = input.bonus === undefined ? pay.bonus : input.bonus || undefined;
  const payslipId = input.payslipId === undefined ? pay.payslipId : (input.payslipId ?? undefined);
  const toSave = input.toSave === undefined ? pay.toSave : (input.toSave ?? undefined);
  if (input.balance && !balanceOk(input.balance)) return fail('invalid', 'Solde du compte courant invalide.');
  const amount = input.amount !== undefined ? round2(input.amount) : pay.amount;
  const balance =
    pay.kind === 'extra'
      ? undefined
      : input.balance !== undefined
        ? input.balance
          ? cleanBalance(input.balance)
          : undefined
        : balanceForAmount(pay.balance, receivedTotal(pay), receivedTotal({ ...pay, amount }));
  const nothingDone = Object.keys(liveDone(pay.done, state.accounts)).length === 0;
  const fields: PayRecord = {
    ...rest,
    receivedOn,
    savingsMonth,
    amount,
    ...(bonus ? { bonus: round2(bonus) } : {}),
    ...(toSave !== undefined ? { toSave: round2(toSave) } : {}),
    ...(payslipId ? { payslipId } : {}),
    ...(balance ? { balance } : {}),
  };
  const updated =
    input.lines && nothingDone
      ? {
          ...withPlanOf(fields, { lines: storedPayLines(input.lines), unplaced: round2(input.unplaced ?? 0) }),
          done: {},
        }
      : fields;
  const nextPays = pays.map(p => (p.id === pay.id ? updated : p));
  // « Tout est fait » a déjà posé le compte courant sur l'ancien montant : il est peut-être à relire.
  const reimbursed = pay.reimbursed ?? 0;
  const verifyCurrent =
    !!pay.currentReading &&
    !!pay.balance &&
    !!balance &&
    balance.source !== 'unknown' &&
    Math.abs(
      computeStays(balance, amount, reimbursed, pay.lines, pay.done) -
        computeStays(pay.balance, pay.amount, reimbursed, pay.lines, pay.done),
    ) >= EPS;
  return {
    ok: true,
    next: { pays: nextPays },
    message: 'Paie modifiée' + (verifyCurrent ? CHECK_CURRENT_NOTE : ''),
    undo: current => {
      if (current.pays === nextPays) return { pays: state.pays };
      const curPay = paysOf(current).find(p => p.id === pay.id);
      if (!curPay) return fail('forbidden', 'Annulation impossible : cette paie a été supprimée depuis.');
      // On ne touche JAMAIS à `curPay.done` (les coches faites après la modification restent).
      let reverted = revertPayFields(curPay, pay, updated);
      if (
        !sameContent(pay.lines, updated.lines) &&
        sameContent(curPay.lines, updated.lines) &&
        Object.keys(liveDone(curPay.done, current.accounts)).length === 0
      ) {
        reverted = withPlanOf(reverted, pay);
      }
      return { pays: paysOf(current).map(p => (p.id === pay.id ? reverted : p)) };
    },
  };
};

/**
 * Supprime la paie. `withMovements` : retire aussi les versements qu'elle a créés (ceux qui
 * existent encore) ainsi que le constat du compte courant posé par « Tout est fait » s'il est
 * toujours le dernier ; sinon les versements restent comme versements ordinaires.
 */
export const deletePay = (
  state: CommandState,
  input: { payId: string; withMovements: boolean },
): CommandResult<{ removed: number }> => {
  const pays = paysOf(state);
  const origIndex = pays.findIndex(p => p.id === input.payId);
  const pay = pays[origIndex];
  if (!pay) return fail('not-found', 'Paie introuvable.');
  const legs = input.withMovements ? payMovements(pay, state.accounts) : [];
  const nextPays = pays.filter(p => p.id !== pay.id);

  let accounts = state.accounts;
  if (legs.length > 0) {
    const removed = removeDeposits(state, legs);
    if (!removed.ok) return fail(removed.code, removed.error);
    accounts = removed.accounts;
  }

  let verifyCurrentNote = false;
  if (input.withMovements && pay.currentReading) {
    if (isCurrentReadingLive(accounts, pay.currentReading)) {
      const cc = accounts.find(a => a.id === pay.currentReading!.accountId)!;
      const stripped = stripCurrentReading(cc, pay.currentReading);
      if (stripped.ownedAmount < -EPS && cc.ownedAmount >= -EPS) {
        return fail(
          'forbidden',
          `Impossible de supprimer cette paie : votre part sur ${cc.name} passerait à ${formatEUR(stripped.ownedAmount, 2)}. Supprimez d'abord les retraits qui en dépendent.`,
        );
      }
      accounts = accounts.map(a => (a.id === cc.id ? stripped : a));
    } else {
      verifyCurrentNote = true;
    }
  }

  // Tout mouvement survivant rattaché à cette paie perd son `payId` (plus aucun `payId` orphelin).
  if (accounts.some(a => a.movements.some(m => m.payId === pay.id))) {
    accounts = accounts.map(a =>
      a.movements.some(m => m.payId === pay.id)
        ? { ...a, movements: a.movements.map(m => (m.payId === pay.id ? (({ payId: _p, ...m2 }) => m2)(m) : m)) }
        : a,
    );
  }

  const accountsChanged = accounts !== state.accounts;
  const undoAccounts = prepareAccountsUndo(state.accounts, accounts);
  const baseMsg =
    legs.length === 0
      ? 'Paie supprimée'
      : `Paie supprimée, avec ${legs.length === 1 ? 'son versement' : `ses ${legs.length} versements`}`;

  return {
    ok: true,
    removed: legs.length,
    next: { pays: nextPays, ...(accountsChanged ? { accounts } : {}) },
    message: baseMsg + (verifyCurrentNote ? CHECK_CURRENT_NOTE : ''),
    undo: current => {
      if (paysOf(current).some(p => p.id === pay.id)) {
        return fail('already-done', 'Cette paie est déjà présente.');
      }
      const restoredPays =
        current.pays === nextPays
          ? state.pays
          : (() => {
              const list = paysOf(current);
              const at = Math.min(origIndex, list.length);
              return [...list.slice(0, at), pay, ...list.slice(at)];
            })();
      if (!accountsChanged) return { pays: restoredPays };
      const accRes = undoAccounts(current.accounts, livePayIdsOf({ pays: restoredPays }));
      if (!accRes.ok) return accRes;
      return { pays: restoredPays, accounts: accRes.accounts };
    },
  };
};
