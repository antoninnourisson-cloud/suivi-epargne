// Étape « Soldes au 31 décembre ».
import React from 'react';
import type { YearClosingStep } from '../../../lib/yearClosing';
import { keepsToday } from './closingFields';
import { stepItem } from './closingSteps';
import { UnchangedBox } from './ConfirmBox';
import { Line } from './Line';
import { RereadNote } from './RereadNote';
import type { ClosingForm } from './useYearClosingForm';
import { ValueField } from './ValueField';

export const BalancesStep: React.FC<{ form: ClosingForm; step: YearClosingStep }> = ({ form, step: s }) => (
  <ul className="mt-2 divide-y divide-outline-variant" aria-label={s.title}>
    {form.model.balances.map(l => (
      <Line key={l.accountId} name={l.name} done={l.done} status={stepItem(s, l.accountId)?.detail}>
        <ValueField
          form={form}
          line={l}
          label="Solde au 31 décembre"
          aside={!l.done && <UnchangedBox form={form} line={l} />}
        />
        {/* Solde seulement confirmé avant le crédit de la banque : les intérêts s'y ajouteront, on ne promet rien. */}
        <RereadNote
          line={l}
          shown={form.drafts.values[l.accountId] !== undefined && !!l.reread?.withInterest}
          text={keepsToday}
        />
      </Line>
    ))}
  </ul>
);
