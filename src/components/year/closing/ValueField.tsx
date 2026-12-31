// Solde ou valeur au 31 décembre d'un compte.
import React from 'react';
import { toInputAmount } from '../../../lib/format';
import { proposedValue, type ClosingValueLine } from '../../../lib/yearClosingSheet';
import { proposedSupporting } from './closingFields';
import { MoneyField } from './MoneyField';
import type { ClosingForm } from './useYearClosingForm';

/**
 * Solde ou valeur au 31 décembre : celui de Pécule, plus les intérêts crédités ce jour-là et le
 * versement corrigé, tels que saisis (corriger l'intérêt corrige le solde proposé). Un solde tapé
 * à la main (`drafts.values`) n'est jamais écrasé.
 */
export const ValueField: React.FC<{
  form: ClosingForm;
  line: ClosingValueLine;
  label: string;
  aside?: React.ReactNode;
}> = ({ form, line: l, label, aside }) => {
  const { model, drafts, edit } = form;
  const typed = drafts.values[l.accountId];
  const proposed = proposedValue(model, l, drafts);
  return (
    <MoneyField
      label={label}
      name={`${label}, ${l.name}`}
      aside={aside}
      typed={typed !== undefined}
      text={typed ?? toInputAmount(proposed)}
      onText={t => edit('values', l.accountId, t)}
      onClear={() => edit('values', l.accountId, null)}
      supporting={proposedSupporting(typed, proposed)}
    />
  );
};
