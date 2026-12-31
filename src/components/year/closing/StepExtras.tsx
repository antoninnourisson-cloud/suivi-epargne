// Sous une étape : ses éléments (hors saisie), ses boutons et sa case à cocher.
import React from 'react';
import {
  setClosingCheck,
  type YearClosingAction,
  type YearClosingButton,
  type YearClosingStep,
} from '../../../lib/yearClosing';
import type { GlobalAppData } from '../../../types';
import { Button } from '../../ui';
import { buttonVariant, isInlineStep, stepButtons } from './closingSteps';
import { StepStatus } from './StepStatus';
import type { ClosingForm } from './useYearClosingForm';

const ActionButton: React.FC<{
  button: YearClosingButton;
  variant: 'tonal' | 'outlined' | 'text' | 'filled';
  run: (action: YearClosingAction) => void;
}> = ({ button: b, variant, run }) => (
  <Button variant={variant} className="max-sm:h-12" onClick={() => run(b.action)}>
    {b.label}
  </Button>
);

export const StepExtras: React.FC<{
  form: ClosingForm;
  step: YearClosingStep;
  run: (action: YearClosingAction) => void;
  onPatchConfig: (patch: Partial<GlobalAppData['config']>) => void;
}> = ({ form, step: s, run, onPatchConfig }) => {
  const { model, closing, closings, year } = form;
  const buttons = stepButtons(model, s);
  const { check } = s;
  return (
    <>
      {!isInlineStep(s.id) && s.items.length > 0 && (
        <ul className="mt-2 space-y-1" aria-label={s.title}>
          {s.items.map(it => (
            <li key={it.key} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
              <StepStatus done={it.done} small />
              <span className="font-medium text-on-surface">{it.label}</span>
              <span className="basis-full pl-6 text-on-surface-variant">{it.detail}</span>
              {it.button && (
                <span className="ml-auto">
                  <ActionButton button={it.button} variant="text" run={run} />
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {(buttons.length > 0 || check) && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {buttons.map((b, i) => (
            <ActionButton
              key={`${s.id}-${i}`}
              button={b}
              variant={buttonVariant(s, i, closing.closedOn, form.pending.somethingToSave)}
              run={run}
            />
          ))}
          {check && (
            <div className={check.hint ? 'basis-full' : undefined}>
              <label className="flex items-center gap-2 min-h-12 px-2 text-sm text-on-surface cursor-pointer">
                <input
                  type="checkbox"
                  className="w-5 h-5 shrink-0 accent-primary"
                  checked={check.checked}
                  aria-describedby={check.hint ? `${s.id}-check-hint` : undefined}
                  onChange={e =>
                    onPatchConfig({
                      yearClosings: setClosingCheck(closings, year, check.key, e.target.checked),
                    })
                  }
                />
                {check.label}
              </label>
              {check.hint && (
                <p id={`${s.id}-check-hint`} className="px-2 pl-9 -mt-2 text-xs text-on-surface-variant">
                  {check.hint}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
};
