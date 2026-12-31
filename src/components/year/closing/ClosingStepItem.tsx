// Une étape de la liste : pastille, titre, repli et contenu.
import React from 'react';
import { ChevronDown } from 'lucide-react';
import type { YearClosingAction, YearClosingStep } from '../../../lib/yearClosing';
import { stepFilledOnScreen } from '../../../lib/yearClosingSheet';
import type { GlobalAppData } from '../../../types';
import { BalancesStep } from './BalancesStep';
import { detailOf, doneSummary, isInlineStep } from './closingSteps';
import { GoalField } from './GoalField';
import { InterestStep } from './InterestStep';
import { RestitutionStep } from './RestitutionStep';
import { StatementsStep } from './StatementsStep';
import { StepExtras } from './StepExtras';
import { StepStatus } from './StepStatus';
import type { StatementReader } from './useStatementReading';
import type { ClosingForm } from './useYearClosingForm';

export const ClosingStepItem: React.FC<{
  form: ClosingForm;
  step: YearClosingStep;
  index: number;
  reader: StatementReader;
  run: (action: YearClosingAction) => void;
  onPatchConfig: (patch: Partial<GlobalAppData['config']>) => void;
}> = ({ form, step: s, index, reader, run, onPatchConfig }) => {
  const { model, drafts, hasDraft, opened, setOpened } = form;
  const inline = isInlineStep(s.id);
  // Une saisie pas encore enregistrée ne se cache jamais : elle partirait, ou bloquerait, sans être vue.
  const collapsible = s.done && s.id !== 'close' && !hasDraft(s.id);
  const expanded = !collapsible || (opened[s.id] ?? false);
  return (
    <li className="relative py-4 first:pt-2 flex gap-3" data-step={s.id}>
      {/* Pastille en direct, comme le compteur ; le repli, lui, attend l'enregistrement. */}
      <StepStatus done={s.done || (inline && stepFilledOnScreen(model, s.id, drafts))} />
      <div className="min-w-0 flex-1">
        <h4 className="text-sm font-medium text-on-surface">
          {collapsible ? (
            // Toute la ligne se touche (la zone du bouton couvre la ligne, sous les champs de l'étape ouverte).
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setOpened(o => ({ ...o, [s.id]: !expanded }))}
              className="text-left rounded-xs outline-offset-4 after:absolute after:inset-0 after:content-['']"
            >
              {index + 1}. {s.title}
            </button>
          ) : (
            <>
              {index + 1}. {s.title}
            </>
          )}
        </h4>
        <p className="mt-0.5 text-sm text-on-surface-variant">
          {expanded ? detailOf(model, s) : doneSummary(model, s)}
        </p>
        {expanded && (
          <div className="relative">
            {s.id === 'balances' && <BalancesStep form={form} step={s} />}
            {s.id === 'interest' && <InterestStep form={form} step={s} onPatchConfig={onPatchConfig} />}
            {s.id === 'statements' && <StatementsStep form={form} step={s} reader={reader} />}
            {s.id === 'restitution' && <RestitutionStep model={model} />}
            <StepExtras form={form} step={s} run={run} onPatchConfig={onPatchConfig} />
            {s.id === 'review' && <GoalField form={form} />}
          </div>
        )}
      </div>
      {collapsible && (
        <ChevronDown
          className={`w-5 h-5 shrink-0 text-on-surface-variant transition-transform ${expanded ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      )}
    </li>
  );
};
