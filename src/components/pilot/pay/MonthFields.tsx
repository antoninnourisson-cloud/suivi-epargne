// « Votre paie » : mois d'épargne (« Changer ») et, sur un mois déjà payé, paie ou versement en plus.
import React from 'react';
import { CalendarDays } from 'lucide-react';
import { elideDe } from '../../../lib/format';
import { monthLabel, monthOptions } from '../../../lib/payDraft';
import { Button, fieldClass } from '../../ui';
import type { PayForm } from '../usePayReceivedForm';

export const SavingsMonthField: React.FC<{ pay: PayForm['pay']; ids: string; today: string; dateOk: boolean }> = ({
  pay,
  ids,
  today,
  dateOk,
}) => {
  const { month, monthName, ruleMonth, monthChoice, setMonthChoice, changingMonth, setChangingMonth } = pay;
  return (
    <div className="rounded-2xl bg-surface-container p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-on-surface">
          <CalendarDays className="inline w-4 h-4 mr-1.5 -mt-0.5 text-on-surface-variant" aria-hidden="true" />
          Épargne {elideDe(monthName)}
        </p>
        <Button
          variant="text"
          size="sm"
          onClick={() => setChangingMonth(c => !c)}
          aria-expanded={changingMonth}
          aria-controls={`${ids}-month`}
        >
          Changer
        </Button>
      </div>
      <p className="mt-1 text-xs text-on-surface-variant">
        {monthChoice
          ? 'Choisi par vous pour cette paie.'
          : "Une paie reçue à partir du 15 finance l'épargne du mois suivant, avant le 15 celle du mois même."}
      </p>
      <div id={`${ids}-month`} hidden={!changingMonth} className="mt-3 max-w-xs">
        <label htmlFor={`${ids}-month-select`} className="block text-sm font-medium text-on-surface-variant mb-1.5">
          Mois d'épargne
        </label>
        <select
          id={`${ids}-month-select`}
          value={month}
          onChange={e => setMonthChoice(e.target.value === ruleMonth ? undefined : e.target.value)}
          className={fieldClass}
        >
          {monthOptions(dateOk ? ruleMonth : month).map(k => (
            <option key={k} value={k}>
              {monthLabel(k, today).replace(/^./, c => c.toUpperCase())}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};

export const PayKindField: React.FC<{ pay: PayForm['pay']; ids: string }> = ({ pay, ids }) => {
  const { suggestion, monthName, kindChoice, setKindChoice } = pay;
  return (
    <fieldset className="rounded-2xl border border-outline-variant p-4">
      <legend className="px-1 text-sm font-medium text-on-surface">
        {suggestion === 'extra'
          ? `Une paie est déjà déclarée pour l'épargne ${elideDe(monthName)}`
          : 'Quel argent avez-vous reçu ?'}
      </legend>
      {(
        [
          ['extra', 'Versement en plus (remboursement, vente, cadeau, prime à part)'],
          [
            'regular',
            suggestion === 'extra'
              ? 'Paie régulière (elle remplace la précédente comme début du mois)'
              : 'Ma paie du mois',
          ],
        ] as const
      ).map(([v, label]) => (
        <label key={v} className="flex items-start gap-3 min-h-12 py-2 text-sm text-on-surface cursor-pointer">
          <input
            type="radio"
            name={`${ids}-kind`}
            value={v}
            checked={(kindChoice ?? 'extra') === v}
            onChange={() => setKindChoice(v)}
            className="mt-0.5 w-5 h-5 accent-primary"
          />
          {label}
        </label>
      ))}
    </fieldset>
  );
};
