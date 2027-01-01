// Taux servi du fonds euros : déjà vérifié, ou à saisir.
import React from 'react';
import { formatRate } from '../../../lib/format';
import type { ClosingValueLine } from '../../../lib/yearClosingSheet';
import { Button, TextField } from '../../ui';
import { rateText } from './closingFields';
import { StepStatus } from './StepStatus';
import type { ClosingForm } from './useYearClosingForm';

export const RateField: React.FC<{
  form: ClosingForm;
  line: ClosingValueLine;
  rate: NonNullable<ClosingValueLine['rate']>;
}> = ({ form, line: l, rate }) => {
  const { drafts, edit, year } = form;
  return rate.done ? (
    <p className="text-sm text-on-surface-variant flex items-center gap-2">
      <StepStatus done small /> Taux servi {year} vérifié
    </p>
  ) : (
    <div className="flex items-end gap-2">
      <TextField
        className="flex-1 min-w-0"
        label={`Taux servi ${year}`}
        aria-label={`Taux servi ${year}, ${l.name}`}
        suffix="%"
        inputMode="decimal"
        placeholder={rateText(rate.current)}
        value={drafts.rates[l.accountId] ?? ''}
        supporting={`Actuel : ${formatRate(rate.current)}. Vide : rien ne change.`}
        onChange={e => edit('rates', l.accountId, e.target.value)}
      />
      <Button
        variant="text"
        size="lg"
        className="shrink-0"
        onClick={() => edit('rates', l.accountId, rateText(rate.current))}
      >
        Taux inchangé
      </Button>
    </div>
  );
};
