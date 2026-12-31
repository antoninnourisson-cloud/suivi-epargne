// Ce que « Enregistrer mes saisies » ferait de la saisie, et ce que la barre du bas en dit.
import { yearClosingSummary, type YearClosingInput } from '../../../lib/commands';
import {
  closingSheetInput,
  readGoal,
  type ClosingSheetModel,
  type ClosingValueLine,
} from '../../../lib/yearClosingSheet';
import type { SavingsAccount } from '../../../types';
import type { ClosingEntry } from '../closingDrafts';

/** Objectif de l'année modifié : montant, ou `null` pour le retirer. */
export interface YearGoalChange {
  year: number;
  amount: number | null;
}

/** Texte du champ d'objectif : la saisie, sinon l'objectif enregistré, sinon la proposition. */
export const goalFieldText = (typed: string | null, goal: ClosingSheetModel['goal']) =>
  typed ?? String(goal.current ?? goal.suggested);

export const pendingSave = (
  model: ClosingSheetModel,
  accounts: SavingsAccount[],
  entry: ClosingEntry,
  today: string,
) => {
  const goalText = goalFieldText(entry.goal, model.goal);
  // Ce que « Enregistrer » ferait : rien de grisé si une saisie est illisible (le message le dit).
  const prepared = closingSheetInput(model, accounts, entry.drafts, today);
  const goal = readGoal(goalText);
  // Un objectif seulement proposé n'est pas un objectif choisi : tapé, ou « Garder cet objectif ».
  const goalChange: YearGoalChange | null =
    entry.goal === null || goal === undefined || goal === (model.goal.current ?? null)
      ? null
      : { year: model.goal.year, amount: goal };
  const unreadableGoal = entry.goal !== null && goal === undefined;
  const somethingToSave =
    'error' in prepared ||
    prepared.input.updates.length > 0 ||
    prepared.input.rates.length > 0 ||
    !!prepared.input.noInterest ||
    !!goalChange ||
    unreadableGoal;
  return { goalText, prepared, goal, goalChange, somethingToSave };
};

/** Ce qui vient d'être enregistré, en une phrase. */
export const savedSentence = (input: YearClosingInput, goalChange: YearGoalChange | null): string => {
  const said = [
    yearClosingSummary(input),
    goalChange
      ? goalChange.amount === null
        ? `Objectif ${goalChange.year} retiré`
        : `Objectif ${goalChange.year} enregistré`
      : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return said || 'Enregistré';
};

export const saveHint = (somethingToSave: boolean, restored: boolean): string =>
  !somethingToSave
    ? "Rien à enregistrer pour l'instant : tapez un montant, ou cochez ceux qui sont justes."
    : restored
      ? 'Saisie restaurée : relisez-la, puis enregistrez.'
      : 'Soldes, intérêts, relevés et objectif : enregistrés ensemble.';

/** Comptes dont « Inchangé » est à recocher. */
export const toTickNote = (toTick: ClosingValueLine[]) =>
  ` ${toTick.map(l => l.name).join(', ')} : le montant a changé depuis, recochez « Inchangé » s'il est juste.`;
