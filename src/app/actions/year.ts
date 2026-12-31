// Clôture de l'année (lib/commands/yearClosing).
import { type YearClosingInput, recordYearClosing, yearClosingSummary } from '../../lib/commands';
import { addClosingChecks, noInterestCheck, setClosingCheck } from '../../lib/closingChecks';
import { plainEUR } from '../../lib/format';
import type { ActionContext } from './context';

export const yearActions = ({ doc, state, s, toast, commit, applyUndo }: ActionContext) => {
  return {
    /**
     * « Clôture de l'année » : soldes, intérêts, relevés et taux servi en une commande, et
     * l'objectif de l'année qui commence (réglages), avec un seul « Annuler » pour le tout.
     * Refus renvoyé, sinon `null`.
     */
    recordYearClosing: (
      input: YearClosingInput,
      goal: { year: number; amount: number | null } | null,
    ): string | null => {
      const none = input.noInterest;
      const r = input.updates.length > 0 || input.rates.length > 0 ? recordYearClosing(state(), input) : null;
      if (r && !r.ok && !(r.code === 'nothing-to-do' && (goal || none))) return r.error;
      if (!r?.ok && !goal && !none) return 'Rien à enregistrer.';
      const goalsBefore = doc().config.yearGoals;
      if (r?.ok) commit(r.next);
      // « La banque n'a rien crédité » : une réponse gardée, sans mouvement.
      if (none)
        s().patchConfig({
          yearClosings: addClosingChecks(doc().config.yearClosings, none.year, none.accountIds.map(noInterestCheck)),
        });
      if (goal) {
        const next = { ...(goalsBefore ?? {}) };
        if (goal.amount === null) delete next[String(goal.year)];
        else next[String(goal.year)] = goal.amount;
        s().patchConfig({ yearGoals: Object.keys(next).length > 0 ? next : undefined });
      }
      const goalMessage = goal
        ? goal.amount === null
          ? `Objectif ${goal.year} retiré`
          : `Objectif ${goal.year} : ${plainEUR(goal.amount)}`
        : null;
      const noneMessage = none ? yearClosingSummary({ updates: [], rates: [], noInterest: none }) : null;
      // Soldes déjà à jour, retapés à l'identique : rien n'a changé, rien à annuler.
      const changed = !!goal || !!none || (r?.ok && r.accountIds.length > 0);
      toast({
        message: [r?.ok ? r.message : null, noneMessage, goalMessage].filter(Boolean).join(' · '),
        kind: 'success',
        action: !changed
          ? undefined
          : {
              label: 'Annuler',
              onClick: () => {
                if (r?.ok && !applyUndo(r)) return;
                if (goal) s().patchConfig({ yearGoals: goalsBefore });
                // Seules ces réponses sont retirées : ce qui a été coché depuis reste.
                if (none)
                  s().patchConfig({
                    yearClosings: none.accountIds.reduce(
                      (all, id) => setClosingCheck(all, none.year, noInterestCheck(id), false),
                      doc().config.yearClosings ?? {},
                    ),
                  });
              },
            },
      });
      return null;
    },
  };
};
