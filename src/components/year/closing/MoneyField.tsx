// Champ de montant de la clôture : une proposition de Pécule, ou la saisie.
import React from 'react';
import { toInputAmount } from '../../../lib/format';
import { NumberInput } from '../../NumberInput';
import { TextField } from '../../ui';
import { moneyFieldValue } from './closingFields';

/**
 * Montant saisi, affiché comme ailleurs dans l'app (« 15 392,69 € ») : NumberInput, sur le
 * texte tapé gardé en brouillon. `name` : nom accessible complet (le même libellé revient pour
 * chaque compte). `typed` : `text` est une saisie, sinon la proposition de Pécule. Passer sur le champ
 * sans rien taper ne crée pas de saisie ; retaper ou coller le montant proposé en est une. `onClear` :
 * champ vidé, la saisie est retirée et la proposition revient. Un texte tapé illisible reste la
 * saisie, affichée avec son message : elle bloque l'enregistrement.
 */
export const MoneyField: React.FC<{
  label: string;
  name: string;
  text: string;
  typed: boolean;
  onText: (text: string) => void;
  onClear: () => void;
  supporting?: React.ReactNode;
  aside?: React.ReactNode;
}> = ({ label, name, text, typed, onText, onClear, supporting, aside }) => {
  const { current, unreadable } = moneyFieldValue(text, typed);
  return (
    <TextField
      label={label}
      supporting={supporting}
      render={p => (
        <NumberInput
          id={p.id}
          describedBy={p.describedBy}
          invalid={p.invalid}
          value={current}
          min={0}
          suffix="€"
          className={`${p.className} tabular-nums`}
          inputRef={el => el?.setAttribute('aria-label', name)}
          onChange={n => onText(toInputAmount(n))}
          proposal={{
            typed,
            unreadable,
            onEmpty: onClear,
            onUnreadable: onText,
          }}
          aside={aside}
        />
      )}
    />
  );
};
