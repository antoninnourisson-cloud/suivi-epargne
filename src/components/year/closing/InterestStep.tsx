// Étape « Intérêts crédités » : une ligne par livret, réglée ou à saisir.
import React from 'react';
import type { YearClosingStep } from '../../../lib/yearClosing';
import { interestEntry, type ClosingInterestLine } from '../../../lib/yearClosingSheet';
import type { GlobalAppData } from '../../../types';
import { eur2 } from './closingFields';
import { InterestDone } from './InterestDone';
import { InterestDue } from './InterestDue';
import { Line } from './Line';
import type { ClosingForm } from './useYearClosingForm';

/** Une seule ligne pour les deux états : réglée ou non, elle reste à la même place dans la page. */
const InterestLine: React.FC<{
  form: ClosingForm;
  line: ClosingInterestLine;
  onPatchConfig: (patch: Partial<GlobalAppData['config']>) => void;
}> = ({ form, line: l, onPatchConfig }) => {
  // Intérêts déjà réglés : fait, jamais d'écart reproposé. « Rien crédité » se corrige ici.
  const noted = l.done ? interestEntry(form.model, l, form.drafts).noted : null;
  return (
    <Line
      name={l.name}
      done={l.done}
      status={l.done ? (noted ? `${l.status} : « ${noted.label} », ${eur2(noted.amount)}` : l.status) : undefined}
    >
      {l.done ? (
        <InterestDone form={form} line={l} onPatchConfig={onPatchConfig} />
      ) : (
        <InterestDue form={form} line={l} />
      )}
    </Line>
  );
};

export const InterestStep: React.FC<{
  form: ClosingForm;
  step: YearClosingStep;
  onPatchConfig: (patch: Partial<GlobalAppData['config']>) => void;
}> = ({ form, step: s, onPatchConfig }) => (
  <ul className="mt-2 divide-y divide-outline-variant" aria-label={s.title}>
    {form.model.interest.map(l => (
      <InterestLine key={l.accountId} form={form} line={l} onPatchConfig={onPatchConfig} />
    ))}
  </ul>
);
