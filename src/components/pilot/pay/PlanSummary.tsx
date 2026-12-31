// Étape 2 : le résumé en tête (ce qu'il y a à répartir), la barre et « Rétablir ».
import React from 'react';
import type { ExtraNature } from '../../../types';
import { elideDe } from '../../../lib/format';
import { dayLabel } from '../../../lib/payDraft';
import { restTone } from '../../../lib/payDraftBalance';
import { Button, MoneyText } from '../../ui';
import { PayBar } from '../PayBar';
import type { PayForm } from '../usePayReceivedForm';

/** « Cadeau reçu le 4 novembre » : légende du résumé de l'étape 2. */
const EXTRA_RECEIVED: Record<ExtraNature, string> = {
  refund: 'Remboursement reçu',
  sale: 'Vente encaissée',
  gift: 'Cadeau reçu',
  other: 'Versement reçu',
};

export const PlanSummary: React.FC<{ form: Omit<PayForm, 'headingRef'> }> = ({ form }) => {
  const { today, moment, pay, account, plan } = form;
  const { receivedOn } = moment;
  const { kind, nature, monthName, amount } = pay;
  const { before, balance } = account;
  const { available, bar, modified, frozen, savingsNote, gapSentence, resetAmounts } = plan;
  return (
    <div className="rounded-2xl bg-surface-container p-4">
      <p className="text-xs text-on-surface-variant">
        {kind === 'extra' ? EXTRA_RECEIVED[nature ?? 'other'] : 'Paie reçue'} le {dayLabel(receivedOn, today)} · Épargne{' '}
        {elideDe(monthName)}
      </p>
      <p className="mt-1 text-base text-on-surface">
        {kind === 'extra' ? (
          nature === 'refund' ? (
            <>
              <MoneyText value={amount ?? 0} className="font-medium" /> remboursés : conseillé de les laisser sur le
              compte courant
            </>
          ) : (
            <>
              <MoneyText value={amount ?? 0} className="font-medium" /> reçus en plus : tout est placé
            </>
          )
        ) : restTone(before) === 'left' ? (
          <>
            <MoneyText value={amount ?? 0} /> de paie + <MoneyText value={before} /> déjà sur le compte ={' '}
            <MoneyText value={available} className="font-medium" /> à répartir
          </>
        ) : restTone(before) === 'overdraft' ? (
          <>
            <MoneyText value={amount ?? 0} /> de paie − <MoneyText value={-before} /> de découvert ={' '}
            <MoneyText value={available} className="font-medium" /> à répartir
          </>
        ) : (
          <>
            <MoneyText value={amount ?? 0} className="font-medium" /> de paie à répartir
          </>
        )}
      </p>
      {kind !== 'extra' && balance.source === 'unknown' && (
        <p className="mt-1 text-xs text-on-surface-variant">
          Sans votre solde, Pécule suppose que le compte courant était vide avant la paie.
        </p>
      )}
      <PayBar bar={bar} notes={modified || frozen ? {} : { savings: savingsNote }} className="mt-4" />
      {frozen && (
        <p className="mt-3 text-sm text-on-surface">
          Plan figé : une partie est déjà faite. Les lignes restantes se cochent ci-dessous.
        </p>
      )}
      {/* La phrase explique le conseil : elle se tait une fois les montants changés. */}
      {gapSentence && !modified && <p className="mt-3 text-sm text-on-surface">{gapSentence}</p>}
      {modified && (
        <Button variant="text" size="sm" onClick={resetAmounts} className="mt-2 -ml-3">
          Rétablir les montants conseillés
        </Button>
      )}
    </div>
  );
};
