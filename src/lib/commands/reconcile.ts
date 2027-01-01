// Dire d'où vient un écart avec la banque (lib/reconcile). Le solde, lu à la banque, ne change jamais : seule
// la nature de la ligne change, ou une ligne qui manquait est ajoutée. Importée par la fiche du compte.
import type { AccountMovement, SavingsAccount } from '../../types';
import { keepDepositsEffect } from '../accountOps';
import { fromCents, size, toCents } from '../cents';
import { tracksDeposits } from '../finance';
import { formatEUR } from '../format';
import { explanationsFor, reconcile, type Explanation, type Unexplained } from '../reconcile';
import { withMovementNature } from './edits';
import { repairGaps, undoHistory } from './repair';
import { fail, type CommandResult, type CommandState } from './types';

const forgottenLabel = (amount: number) => (amount > 0 ? 'Versement oublié' : 'Retrait oublié');

const ANSWERED: Record<Explanation, string> = {
  interest: 'noté comme des intérêts, hors de votre épargne',
  forgotten: 'noté',
  correction: 'noté comme une correction, hors de votre épargne',
};

/** L'écart d'un solde relu, rangé comme on vient de le dire. */
const answerReading = (a: SavingsAccount, gap: Unexplained, answer: Explanation): SavingsAccount => {
  if (answer === 'correction') return withMovementNature([a], a.id, gap.key, 'aside')[0] ?? a;
  const renamed = (acc: SavingsAccount, label: string) => ({
    ...acc,
    movements: acc.movements.map(m => (m.id === gap.key ? { ...m, label } : m)),
  });
  const answered =
    answer === 'interest'
      ? renamed(withMovementNature([a], a.id, gap.key, 'interest')[0] ?? a, 'Intérêts')
      : renamed(
          {
            ...a,
            movements: a.movements.map(m =>
              m.id === gap.key ? keepDepositsEffect(a, m, { ...m, tag: 'deposit' }) : m,
            ),
          },
          forgottenLabel(gap.amount),
        );
  // Cette ligne ne dit plus que le solde a été lu ce jour-là : le compte le retient (vieux fichiers).
  const read = gap.date ?? '';
  return (answered.balanceCheckedAt ?? '') >= read ? answered : { ...answered, balanceCheckedAt: read };
};

/** Ce qui manquait à l'historique : une ligne de plus, au jour du dernier solde lu. Le solde l'avait déjà. */
const addMissingLine = (a: SavingsAccount, gap: Unexplained, answer: Explanation, date: string): SavingsAccount => {
  const line: AccountMovement = {
    id: crypto.randomUUID(),
    date,
    amount: fromCents(size(toCents(gap.amount))),
    type: gap.amount > 0 ? 'IN' : 'OUT',
    ...(answer === 'interest'
      ? { label: 'Intérêts', kind: 'adjustment', tag: 'interest' }
      : { label: forgottenLabel(gap.amount), tag: 'deposit' }),
  };
  return { ...a, movements: [...a.movements, line] };
};

/**
 * Répond à un écart, ou à tous ceux de soldes relus (`keys`) : il disparaît, aucun solde ne bouge, et
 * « Annuler » rend l'historique d'avant.
 */
export const explainGaps = (
  state: CommandState,
  req: { accountId: string; keys: readonly string[]; answer: Explanation; today: string },
): CommandResult => {
  const account = state.accounts.find(a => a.id === req.accountId);
  if (!account) return fail('not-found', 'Compte introuvable.');
  const found = reconcile(account, req.today);
  const gaps = (found?.gaps ?? []).filter(g => req.keys.includes(g.key));
  const [first] = gaps;
  if (!first) return fail('nothing-to-do', "Cet écart n'existe plus : rien à expliquer.");
  if (gaps.some(g => !explanationsFor(g, tracksDeposits(account.type)).includes(req.answer)))
    return fail('invalid', "Cette réponse ne convient pas à l'écart.");
  if (first.from === 'history' && req.answer === 'correction') return repairGaps(state, { keys: [first.key] });
  const after = gaps.reduce(
    (a, g) =>
      g.from === 'reading'
        ? answerReading(a, g, req.answer)
        : addMissingLine(a, g, req.answer, found?.until ?? req.today),
    account,
  );
  return {
    ok: true,
    next: { accounts: state.accounts.map(a => (a === account ? after : a)) },
    message:
      gaps.length > 1
        ? `${gaps.length} écarts notés comme versements ou retraits`
        : req.answer === 'forgotten'
          ? `${forgottenLabel(first.amount)} de ${formatEUR(Math.abs(first.amount), 2)} noté`
          : `${formatEUR(Math.abs(first.amount), 2)} ${ANSWERED[req.answer]}`,
    undo: undoHistory([{ list: 'accounts', before: account, after }]),
  };
};
