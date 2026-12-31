// Étape 0 du rituel « J'ai reçu ma paie » : le bilan du mois d'épargne que cette paie termine.
import React, { useMemo } from 'react';
import { withClosedAccounts } from '../../../lib/closedAccounts';
import { buildAgenda } from '../../../lib/agenda';
import { parseISODate } from '../../../lib/dates';
import { monthSummary } from '../../../lib/monthSummary';
import { elideDe, formatMonth } from '../../../lib/format';
import type { GlobalAppData } from '../../../types';
import { DEFAULT_FISCAL_CONFIG } from '../../../constants';
import { Button, TextField } from '../../ui';
import { PayReviewCard } from '../../motivation/PayReviewCard';
import type { PayForm } from '../usePayReceivedForm';
import { StepHeading } from './StepHeading';

export const BilanStep: React.FC<{
  doc: GlobalAppData;
  today: string;
  moment: PayForm['moment'];
  headingRef: PayForm['headingRef'];
  onStartExtra: () => void;
  onClose: () => void;
}> = ({ doc, today, moment, headingRef, onStartExtra, onClose }) => {
  const { review, confirmReview, receivedOn, setReceivedOn, dateOk, stepIndex, stepCount } = moment;
  const events = useMemo(() => buildAgenda(doc, parseISODate(today)).events, [doc, today]);
  return (
    <>
      <StepHeading
        text={review ? `Bilan ${elideDe(formatMonth(review.key))}` : 'Bilan du mois'}
        stepIndex={stepIndex}
        stepCount={stepCount}
        headingRef={headingRef}
        onClose={onClose}
      />
      <p className="text-sm text-on-surface-variant mb-4">
        Avant de répartir la nouvelle paie : ce que le mois qui s'achève a donné, jusqu'au jour où elle est arrivée.
      </p>
      <div className="mb-4 max-w-xs">
        <TextField
          label="Paie reçue le"
          type="date"
          value={receivedOn}
          onChange={e => setReceivedOn(e.target.value)}
          error={!dateOk ? 'Date non reconnue.' : undefined}
        />
      </div>
      {review ? (
        <PayReviewCard
          review={review}
          lines={monthSummary({
            review,
            accounts: withClosedAccounts(doc),
            fiscal: doc.fiscalConfig ?? DEFAULT_FISCAL_CONFIG,
            events,
            trackingStartISO: doc.config.trackingStartDate,
          })}
          onValidate={confirmReview}
          validateLabel="Continuer"
          title="Résultat du mois"
        />
      ) : (
        dateOk && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p role="status" className="text-sm text-on-surface">
              À cette date, aucun bilan n'est à valider.
            </p>
            <Button onClick={confirmReview}>Continuer</Button>
          </div>
        )
      )}
      <Button variant="text" onClick={onStartExtra} className="mt-3 -ml-3">
        Ce n'est pas ma paie (remboursement, vente, cadeau)
      </Button>
    </>
  );
};
