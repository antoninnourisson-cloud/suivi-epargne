// Fin de la part des parents, et son annulation. Deux issues, qui mènent au mode solo (plus aucune
// part parentale) et gardent un relevé :
// - rendue : la part des parents sort de chaque compte (« restitution »), la vôtre ne bouge pas ;
// - gardée : elle devient la vôtre (« kept »), le total de chaque compte ne bouge pas.
import type { AccountMovement, FiscalConfig, ParentalRestitution, SavingsAccount } from '../../types';
import { applyMovement, isRestitutionMovement, livePayIdsOf, prepareAccountsUndo } from '../accountOps';
import { fromCents, toCents } from '../cents';
import {
  computeRestitutionPlan,
  KEPT_END_LABEL,
  KEPT_LABEL,
  RESTITUTION_LABEL,
  type RestitutionPlan,
} from '../finance';
import { isISODay } from '../dates';
import { formatEUR, slashDay } from '../format';
import { CommandResult, CommandState, fail } from './types';

/** Id stable du mouvement de restitution d'un compte (un seul par compte et par date). */
const restitutionMovementId = (dateISO: string, accountId: string) => `restitution-${dateISO}-${accountId}`;

const alreadyDone = ({ kept, date }: NonNullable<ParentalRestitution['done']>) =>
  fail(
    'already-done',
    kept
      ? `Cet argent est déjà le vôtre (depuis le ${slashDay(date)}).`
      : `La restitution est déjà enregistrée (le ${slashDay(date)}).`,
  );

/** Enregistre l'issue choisie : comptes, relevé et annulation. */
const finish = (
  state: CommandState,
  plan: RestitutionPlan,
  date: string,
  kept: boolean,
  linesOf: (a: SavingsAccount) => AccountMovement[],
  message: string,
): CommandResult<{ total: number }> => {
  const previous = state.parentalRestitution;
  const ids = new Set(plan.rows.map(r => r.accountId));
  const accounts = state.accounts.map(a =>
    ids.has(a.id) ? linesOf(a).reduce((cur, m) => applyMovement(cur, m, 1), a) : a,
  );
  const doneRecord: NonNullable<ParentalRestitution['done']> = {
    ...(kept ? { kept: true as const } : {}),
    date,
    accounts: plan.rows.map(r => ({ accountId: r.accountId, name: r.name, amount: r.amount })),
    interestsOffered: plan.interests.map(i => ({ year: i.year, amount: fromCents(toCents(i.amount)) })),
  };
  const parentalRestitution: ParentalRestitution = { ...previous, done: doneRecord };
  const undoAccounts = prepareAccountsUndo(state.accounts, accounts);
  return {
    ok: true,
    total: plan.total,
    next: { accounts, parentalRestitution },
    message,
    undo: current => {
      if (current.parentalRestitution?.done !== doneRecord) {
        return fail(
          'forbidden',
          kept
            ? 'Annulation impossible : la part de vos parents a été modifiée depuis.'
            : 'Annulation impossible : la restitution a déjà été modifiée ou annulée depuis.',
        );
      }
      const spent = kept ? alreadySpent(current.accounts, doneRecord) : undefined;
      if (spent) return spent;
      const r = undoAccounts(current.accounts, livePayIdsOf(current));
      if (!r.ok) return r;
      const nextRestitution =
        previous === undefined
          ? current.parentalRestitution.plannedDate
            ? { plannedDate: current.parentalRestitution.plannedDate }
            : undefined
          : {
              ...previous,
              ...(current.parentalRestitution.plannedDate !== parentalRestitution.plannedDate
                ? { plannedDate: current.parentalRestitution.plannedDate }
                : {}),
            };
      return { accounts: r.accounts, parentalRestitution: nextRestitution };
    },
  };
};

/** Argent gardé puis dépensé ou déplacé : le remettre à vos parents rendrait votre part négative. */
const alreadySpent = (accounts: SavingsAccount[], done: NonNullable<ParentalRestitution['done']>) => {
  const short = done.accounts.find(row => {
    const account = accounts.find(a => a.id === row.accountId);
    return account && toCents(account.ownedAmount) < toCents(row.amount);
  });
  return (
    short &&
    fail(
      'forbidden',
      `Annulation impossible : il ne reste plus ${formatEUR(short.amount, 2)} à vous sur ${short.name}.`,
    )
  );
};

/**
 * Enregistre la restitution à la date du retrait réel :
 * - chaque compte perd exactement sa part parentale (mouvement « Restitution aux parents ») ;
 * - la part propre et les versements cumulés ne changent pas ;
 * - relevé : capital rendu par compte, intérêts offerts de la dernière année entière et de celle du
 *   retrait (computeRestitutionPlan) ; les années d'avant dépendaient d'une part parentale qui a pu
 *   varier, on ne les invente pas.
 * Refusée si elle est déjà enregistrée, s'il n'y a rien à rendre, ou si le retrait n'a pas encore eu
 * lieu : l'argent est toujours sur les comptes.
 */
export const recordRestitution = (
  state: CommandState,
  input: { date: string; today: string; fiscal: FiscalConfig },
): CommandResult<{ total: number }> => {
  const { date, today, fiscal } = input;
  if (state.parentalRestitution?.done) return alreadyDone(state.parentalRestitution.done);
  if (!isISODay(date)) return fail('invalid', 'Date de retrait invalide.');
  if (date > today)
    return fail(
      'invalid',
      "La date du retrait est dans le futur : enregistrez la restitution une fois l'argent rendu.",
    );
  const plan = computeRestitutionPlan(state.accounts, date, fiscal);
  if (plan.total <= 0) return fail('nothing-to-do', 'Aucune part parentale à rendre.');

  return finish(
    state,
    plan,
    date,
    false,
    a => [
      {
        id: restitutionMovementId(date, a.id),
        date,
        amount: fromCents(toCents(a.parentalCapital)),
        label: RESTITUTION_LABEL,
        type: 'OUT',
        kind: 'parental',
        tag: 'restitution',
      },
    ],
    `Restitution enregistrée : ${formatEUR(plan.total)}`,
  );
};

/**
 * Vos parents vous laissent leur capital : sur chaque compte, leur part devient la vôtre, au centime.
 * Rien ne bouge à la banque : ni le total du compte, ni ses intérêts, ni les versements cumulés. Ce
 * n'est ni un versement ni un gain (deux lignes « kept », hors épargne). La restitution prévue et ses
 * rappels s'arrêtent d'eux-mêmes, sur le téléphone comme sur le serveur.
 */
export const keepParentalMoney = (
  state: CommandState,
  input: { today: string; fiscal: FiscalConfig },
): CommandResult<{ total: number }> => {
  const { today, fiscal } = input;
  if (state.parentalRestitution?.done) return alreadyDone(state.parentalRestitution.done);
  if (!isISODay(today)) return fail('invalid', 'Date invalide.');
  const plan = computeRestitutionPlan(state.accounts, today, fiscal);
  if (plan.total <= 0) return fail('nothing-to-do', 'Aucun argent de vos parents sur vos comptes.');
  return finish(
    state,
    plan,
    today,
    true,
    a => {
      const line = { date: today, amount: fromCents(toCents(a.parentalCapital)), tag: 'kept' as const };
      return [
        { ...line, id: `kept-${today}-${a.id}-parents`, label: KEPT_END_LABEL, type: 'OUT', kind: 'parental' },
        { ...line, id: `kept-${today}-${a.id}-moi`, label: KEPT_LABEL, type: 'IN', kind: 'adjustment' },
      ];
    },
    `${formatEUR(plan.total)} de vos parents sont maintenant à vous`,
  );
};

/**
 * Annulation après coup (depuis l'écran Part parentale), que l'argent ait été rendu ou gardé : ses
 * mouvements sont retirés, ce qui rend leur part aux parents ; le relevé est effacé (la date prévue
 * reste). Refusée si elle ne pouvait se faire qu'à moitié : compte supprimé depuis, argent gardé
 * puis dépensé.
 */
export const undoRestitution = (state: CommandState): CommandResult => {
  const previous = state.parentalRestitution;
  if (!previous?.done) return fail('nothing-to-do', 'Aucune restitution à annuler.');
  const { kept } = previous.done;
  const gone = previous.done.accounts.find(
    row =>
      row.amount > 0 && !state.accounts.some(a => a.id === row.accountId && a.movements.some(isRestitutionMovement)),
  );
  if (gone)
    return fail(
      'forbidden',
      `Annulation impossible : ${gone.name}, ou sa ligne du ${slashDay(previous.done.date)}, n'est plus dans l'app.`,
    );
  const spent = kept ? alreadySpent(state.accounts, previous.done) : undefined;
  if (spent) return spent;
  const accounts = state.accounts.map(a =>
    a.movements.filter(isRestitutionMovement).reduce((cur, m) => applyMovement(cur, m, -1), a),
  );
  const { done: _done, ...rest } = previous;
  const undoAccounts = prepareAccountsUndo(state.accounts, accounts);
  return {
    ok: true,
    next: { accounts, parentalRestitution: rest },
    message: kept
      ? 'Annulé : la part de vos parents est rétablie'
      : 'Restitution annulée : la part de vos parents est rétablie',
    undo: current => {
      if (current.parentalRestitution?.done) {
        return fail('forbidden', 'Annulation impossible : une restitution a été enregistrée à nouveau depuis.');
      }
      const r = undoAccounts(current.accounts, livePayIdsOf(current));
      if (!r.ok) return r;
      return {
        accounts: r.accounts,
        parentalRestitution: {
          ...previous,
          ...(current.parentalRestitution?.plannedDate !== rest.plannedDate
            ? { plannedDate: current.parentalRestitution?.plannedDate }
            : {}),
        },
      };
    },
  };
};
