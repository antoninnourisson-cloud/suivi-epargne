// « Votre paie » : frais avancés pour le travail que cette paie rembourse, cochés à la main.
import React from 'react';
import { euros, total as totalOf } from '../../../lib/advances';
import { dayLabel } from '../../../lib/payDraft';
import { MoneyText } from '../../ui';
import type { PayForm } from '../usePayReceivedForm';

export const RefundFields: React.FC<{ pay: PayForm['pay']; today: string }> = ({ pay, today }) => {
  const { kind, amount, workAdvances, advanceIds, setAdvanceIds, refund, refundTooHigh, refundGuess } = pay;
  return (
    <fieldset className="rounded-2xl border border-outline-variant p-4">
      <legend className="px-1 text-sm font-medium text-on-surface">
        {kind === 'extra' ? 'Ce qui vous est remboursé' : 'Frais remboursés avec cette paie ?'}
      </legend>
      {refundGuess.length > 0 && refund === 0 && (
        <p role="status" className="mb-1 text-sm text-on-surface">
          Votre paie dépasse l'habituelle d'environ {euros(totalOf(refundGuess))} : ce sont peut-être{' '}
          {refundGuess.length > 1 ? 'ces frais' : 'ceux-ci'}.
        </p>
      )}
      {workAdvances.map(a => (
        <label key={a.id} className="flex items-center gap-3 min-h-12 text-sm text-on-surface cursor-pointer">
          <input
            type="checkbox"
            checked={advanceIds.includes(a.id)}
            className="w-5 h-5 shrink-0 accent-primary"
            onChange={e => setAdvanceIds(ids => (e.target.checked ? [...ids, a.id] : ids.filter(x => x !== a.id)))}
          />
          <span>
            {a.label ?? 'Frais'} <span className="text-on-surface-variant">· {dayLabel(a.date, today)}</span> ·{' '}
            <MoneyText value={a.amount} />
          </span>
        </label>
      ))}
      {refundTooHigh ? (
        <p role="alert" className="text-sm font-medium text-error">
          Ces frais dépassent le montant reçu.
        </p>
      ) : (
        refund > 0 &&
        amount !== null && (
          <p role="status" className="text-sm text-on-surface-variant">
            Salaire compté : <MoneyText value={amount} />. Les {euros(refund)} remboursés restent sur votre compte
            courant.
          </p>
        )
      )}
    </fieldset>
  );
};
