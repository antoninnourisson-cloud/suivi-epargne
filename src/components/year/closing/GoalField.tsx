// Objectif de l'année qui commence, avec « Garder cet objectif ».
import React from 'react';
import { goalSupporting, offersSuggestedGoal } from './closingFields';
import { MoneyField } from './MoneyField';
import type { ClosingForm } from './useYearClosingForm';

export const GoalField: React.FC<{ form: ClosingForm }> = ({ form }) => {
  const { model, entry, year, editGoal } = form;
  const { goal, goalText } = form.pending;
  const { suggested } = model.goal;
  return (
    <div className="mt-3">
      <MoneyField
        label={`Objectif ${model.goal.year}`}
        name={`Objectif ${model.goal.year}`}
        typed={entry.goal !== null}
        text={goalText}
        onText={editGoal}
        onClear={() => editGoal(null)}
        supporting={goalSupporting(model.goal, year)}
      />
      {offersSuggestedGoal(model.goal) && (
        <label className="flex items-center gap-2 min-h-12 px-2 text-sm text-on-surface cursor-pointer">
          <input
            type="checkbox"
            className="w-5 h-5 shrink-0 accent-primary"
            checked={entry.goal !== null && goal === suggested}
            onChange={e => editGoal(e.target.checked ? String(suggested) : null)}
          />
          Garder cet objectif
        </label>
      )}
    </div>
  );
};
