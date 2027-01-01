// Modifications sans effet sur les soldes : libellé d'un mouvement, marque « ajustement »,
// annulation d'un changement de taux des livrets.
import type { AccountMovement, SavingsAccount } from '../../types';
import {
  applyMovement,
  isRestitutionMovement,
  keepDepositsEffect,
  livePayIdsOf,
  prepareAccountsUndo,
} from '../accountOps';
import { formatEUR } from '../format';
import { isInterestLabel } from '../labels';
import { correctedDepositLines, readingLines, REGULATED_RATE_GROUPS } from '../finance';
import { sameContent } from '../sameContent';
import { CommandResult, CommandState, fail } from './types';

/**
 * Renomme un mouvement. Le libellé d'une restitution aux parents ne change pas (il sert à la
 * reconnaître) ; un libellé vide est ignoré. Renvoie la même liste quand rien ne change.
 */
export const renameMovement = (
  accounts: SavingsAccount[],
  accountId: string,
  movementId: string,
  label: string,
): SavingsAccount[] => {
  const movement = accounts.find(a => a.id === accountId)?.movements.find(m => m.id === movementId);
  if (!label || !movement || isRestitutionMovement(movement)) return accounts;
  return accounts.map(acc =>
    acc.id !== accountId
      ? acc
      : {
          ...acc,
          movements: acc.movements.map(m => (m.id === movementId ? { ...m, label } : m)),
        },
  );
};

/**
 * Ce que vous dites d'un mouvement : de l'épargne, des intérêts de la banque, ou ni l'un ni l'autre
 * (correction, argent qui n'a fait que passer).
 */
export type MovementNature = 'savings' | 'interest' | 'aside';

/** Libellé qui parle d'intérêts : la réponse « c'est de l'épargne » se garde avec le mouvement, pour ne pas la redemander. */
const asSavings = ({ kind: _kind, tag, ...m }: AccountMovement): AccountMovement => {
  if (tag && tag !== 'interest') return { ...m, tag };
  return m.type === 'IN' && !m.linkId && isInterestLabel(m.label) ? { ...m, tag: 'deposit' } : m;
};

/** Le mouvement `next` à la place de `m`, versements cumulés compris, comme s'il avait été noté ainsi. */
const restated = (a: SavingsAccount, m: AccountMovement, next: AccountMovement): SavingsAccount => {
  const { depositsDelta: _noted, ...bare } = next;
  const track = { trackDeposits: true };
  const redone = applyMovement(applyMovement(a, m, -1, track), bare, 1, track);
  const byId = new Map(redone.movements.map(x => [x.id, x]));
  return { ...redone, movements: a.movements.map(x => byId.get(x.id) ?? x) };
};

/**
 * Change la nature d'un mouvement. Épargne ou non : l'écart
 * d'un solde relu et sa reprise par la clôture (readingLines) changent ensemble : seuls, ils
 * laisseraient un versement ou un retrait qui n'a jamais eu lieu. De même pour un versement et ses
 * corrections (correctedDepositLines). Les versements cumulés ne bougent pas ; l'effet que chaque
 * ligne y a eu reste noté avec elle, pour que sa suppression le rende (keepDepositsEffect).
 */
export const withMovementNature = (
  accounts: SavingsAccount[],
  accountId: string,
  movementId: string,
  nature: MovementNature,
): SavingsAccount[] =>
  accounts.map(a => {
    const target = a.id === accountId ? a.movements.find(m => m.id === movementId) : undefined;
    if (!target || isRestitutionMovement(target)) return a;
    // Des intérêts ne sont pas un versement : sur un placement, les versements cumulés suivent la réponse.
    if (nature === 'interest' || (nature === 'savings' && target.tag === 'interest'))
      return restated(
        a,
        target,
        nature === 'interest' ? { ...target, kind: 'adjustment', tag: 'interest' } : asSavings(target),
      );
    const together = [...readingLines(a.movements, target), ...correctedDepositLines(a.movements, target)];
    return {
      ...a,
      movements: a.movements.map(m =>
        !together.includes(m)
          ? m
          : keepDepositsEffect(a, m, nature === 'savings' ? asSavings(m) : { ...m, kind: 'adjustment' as const }),
      ),
    };
  });

/** Passe d'une nature à l'autre : épargne, ou non. */
export const toggleMovementAdjustment = (
  accounts: SavingsAccount[],
  accountId: string,
  movementId: string,
): SavingsAccount[] => {
  const target = accounts.find(a => a.id === accountId)?.movements.find(m => m.id === movementId);
  return withMovementNature(accounts, accountId, movementId, target?.kind === 'adjustment' ? 'savings' : 'aside');
};

const NATURE_MESSAGE: Record<MovementNature, string> = {
  savings: 'compte dans votre épargne',
  interest: 'compte comme des intérêts, plus dans votre épargne',
  aside: 'ne compte plus dans votre épargne',
};

/** La même chose depuis l'écran : annoncé, et « Annuler » rend l'état exact. Les soldes ne bougent pas. */
export const setMovementNature = (
  state: CommandState,
  req: { accountId: string; movementId: string; nature: MovementNature },
): CommandResult => {
  const movement = state.accounts.find(a => a.id === req.accountId)?.movements.find(m => m.id === req.movementId);
  if (!movement) return fail('not-found', 'Mouvement introuvable.');
  const accounts = withMovementNature(state.accounts, req.accountId, req.movementId, req.nature);
  const undoAccounts = prepareAccountsUndo(state.accounts, accounts);
  return {
    ok: true,
    next: { accounts },
    message: `« ${movement.label} » (${formatEUR(movement.amount)}) ${NATURE_MESSAGE[req.nature]}`,
    undo: current => {
      const r = undoAccounts(current.accounts, livePayIdsOf(current));
      return r.ok ? { accounts: r.accounts } : r;
    },
  };
};

/**
 * Annule un changement de taux (entrée `entryDate` de l'historique des taux) sur TOUT le
 * groupe changé ensemble (Livret A et LDDS) : le taux d'avant revient, l'entrée disparaît, et
 * le rappel de révision reprend si la révision datait de ce changement ou d'après.
 * « Rétablir » remet exactement les taux, historiques et révisions d'avant l'annulation.
 */
export const revertRateChange = (
  state: CommandState,
  req: { accountId: string; entryDate: string },
): CommandResult<{ count: number }> => {
  const source = state.accounts.find(a => a.id === req.accountId);
  if (!source) return fail('not-found', 'Compte introuvable.');
  const group = REGULATED_RATE_GROUPS.find(g => g.types.includes(source.type));
  const ids = state.accounts
    .filter(
      a =>
        a.id === req.accountId ||
        (!!group && group.types.includes(a.type) && (a.rateHistory || []).some(h => h.date === req.entryDate)),
    )
    .map(a => a.id);
  const before = state.accounts
    .filter(a => ids.includes(a.id))
    .map(a => ({
      id: a.id,
      interestRate: a.interestRate,
      rateHistory: a.rateHistory,
      rateReviewedAt: a.rateReviewedAt,
    }));
  const accounts = state.accounts.map(a => {
    if (!ids.includes(a.id)) return a;
    const entry = (a.rateHistory || []).find(h => h.date === req.entryDate);
    if (!entry) return a;
    const rest = (a.rateHistory || []).filter(h => h !== entry);
    return {
      ...a,
      interestRate: entry.rate,
      rateHistory: rest.length > 0 ? rest : undefined,
      rateReviewedAt: a.rateReviewedAt && a.rateReviewedAt >= req.entryDate ? undefined : a.rateReviewedAt,
    };
  });
  return {
    ok: true,
    next: { accounts },
    count: ids.length,
    message: ids.length > 1 ? `Changement de taux annulé (${ids.length} comptes)` : 'Changement de taux annulé',
    undo: current => {
      if (ids.some(id => !current.accounts.some(a => a.id === id))) {
        return fail('forbidden', "Annulation impossible : l'un des comptes concernés a été supprimé depuis.");
      }
      const afterById = new Map(accounts.filter(a => ids.includes(a.id)).map(a => [a.id, a]));
      const conflicted = current.accounts.find(a => {
        const after = afterById.get(a.id);
        return after && (a.interestRate !== after.interestRate || !sameContent(a.rateHistory, after.rateHistory));
      });
      if (conflicted) {
        return fail(
          'forbidden',
          `Annulation impossible : le taux de ${conflicted.name} a été modifié à nouveau depuis.`,
        );
      }
      return {
        accounts: current.accounts.map(a => {
          const b = before.find(x => x.id === a.id);
          return b
            ? { ...a, interestRate: b.interestRate, rateHistory: b.rateHistory, rateReviewedAt: b.rateReviewedAt }
            : a;
        }),
      };
    },
  };
};
