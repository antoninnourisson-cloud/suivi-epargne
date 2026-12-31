// Relevé d'un placement : valeur, versements, retraits, lecture du fichier et taux servi.
import React from 'react';
import { parseISODate } from '../../../lib/dates';
import { frenchDay, toInputAmount } from '../../../lib/format';
import type { YearClosingStep } from '../../../lib/yearClosing';
import type { ClosingValueLine } from '../../../lib/yearClosingSheet';
import { eur2, hasWithdrawals, keepsToday } from './closingFields';
import { stepItem } from './closingSteps';
import { UnchangedBox } from './ConfirmBox';
import { Line } from './Line';
import { MoneyField } from './MoneyField';
import { RateField } from './RateField';
import { RereadNote } from './RereadNote';
import { StatementReading } from './StatementReading';
import type { StatementReader } from './useStatementReading';
import type { ClosingForm } from './useYearClosingForm';
import { ValueField } from './ValueField';

export const StatementLine: React.FC<{
  form: ClosingForm;
  step: YearClosingStep;
  line: ClosingValueLine;
  reader: StatementReader;
}> = ({ form, step: s, line: l, reader }) => {
  const { drafts, edit, year } = form;
  return (
    <Line name={l.name} done={l.done} status={stepItem(s, l.accountId)?.detail}>
      <div className="grid grid-cols-2 items-end gap-3">
        <ValueField form={form} line={l} label="Valeur au 31 décembre" />
        {l.depositsOfYear !== undefined && (
          <MoneyField
            label={`Versements ${year}`}
            name={`Versements ${year}, ${l.name}`}
            typed={drafts.deposits[l.accountId] !== undefined}
            text={drafts.deposits[l.accountId] ?? toInputAmount(l.depositsOfYear)}
            onText={t => edit('deposits', l.accountId, t)}
            onClear={() => edit('deposits', l.accountId, null)}
          />
        )}
      </div>
      {l.depositsUnknown && (
        <p className="text-sm text-on-surface-variant">
          Versements {year} : Pécule ne peut pas les retrouver pour ce compte, à cause d'un retrait. Si le total de vos
          versements est faux, corrigez-le dans la fiche du compte.
        </p>
      )}
      {l.depositsSince && (
        <p className="text-sm text-on-surface-variant">
          Versements {year} : comptés depuis l'ajout du compte, le {frenchDay(parseISODate(l.depositsSince))}. Ceux
          d'avant sont déjà dans son solde de départ.
        </p>
      )}
      {hasWithdrawals(l) && (
        <p className="text-sm text-on-surface-variant">
          Retraits {year} : <span className="tabular-nums">{eur2(l.withdrawalsOfYear ?? 0)}</span>, notés à part. Ne les
          déduisez pas des versements.
        </p>
      )}
      {!l.done && <UnchangedBox form={form} line={l} />}
      <RereadNote
        line={l}
        shown={drafts.values[l.accountId] !== undefined || drafts.deposits[l.accountId] !== undefined}
        text={keepsToday}
      />
      <StatementReading form={form} line={l} reader={reader} />
      {l.rate && <RateField form={form} line={l} rate={l.rate} />}
    </Line>
  );
};
