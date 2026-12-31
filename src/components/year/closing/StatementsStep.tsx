// Étape « Relevés des placements ».
import React from 'react';
import type { YearClosingStep } from '../../../lib/yearClosing';
import { StatementLine } from './StatementLine';
import type { StatementReader } from './useStatementReading';
import type { ClosingForm } from './useYearClosingForm';

export const StatementsStep: React.FC<{ form: ClosingForm; step: YearClosingStep; reader: StatementReader }> = ({
  form,
  step: s,
  reader,
}) => (
  <ul className="mt-2 divide-y divide-outline-variant" aria-label={s.title}>
    {form.model.statements.map(l => (
      <StatementLine key={l.accountId} form={form} step={s} line={l} reader={reader} />
    ))}
  </ul>
);
