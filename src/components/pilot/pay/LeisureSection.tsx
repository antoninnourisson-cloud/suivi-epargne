// Étape 2 : le plaisir (ce qui reste sur le compte courant) et ses alertes.
import React from 'react';
import { Info } from 'lucide-react';
import type { ExtraNature } from '../../../types';
import { formatEUR } from '../../../lib/format';
import { isBelowFloor } from '../../../lib/payDraftPlan';
import { overSentence } from '../../../lib/pilotView';
import { Button, MoneyText } from '../../ui';
import type { PayForm } from '../usePayReceivedForm';
import { PayGroupHeading } from './PayGroupHeading';

export const LeisureSection: React.FC<{
  plan: PayForm['plan'];
  ids: string;
  kind: 'extra' | undefined;
  nature: ExtraNature | undefined;
}> = ({ plan, ids, kind, nature }) => {
  const { bar, fitSavings, leisureLive, leisureShown, allocation } = plan;
  // Épargne saisie trop haute : ce n'est pas la paie qui manque, et un geste suffit à corriger.
  const overText = overSentence(bar);
  const overNotice = overText ? (
    <div className="mt-2">
      <p role="status" className="text-sm font-medium text-error flex items-start gap-2">
        <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" /> {overText}
      </p>
      {fitSavings && (
        <Button variant="tonal" onClick={fitSavings.apply} className="mt-2 max-sm:h-12">
          Ramener l'épargne à <MoneyText value={fitSavings.to} />
        </Button>
      )}
    </div>
  ) : undefined;

  return kind !== 'extra' ? (
    <section aria-labelledby={`${ids}-g-leisure`}>
      <PayGroupHeading ids={ids} part="leisure" label="Plaisir : reste sur le compte courant" amount={leisureShown} />
      <p className="mt-3 text-sm text-on-surface-variant">
        Rien à virer : c'est l'argent du mois, sur le compte courant. Il suit les montants ci-dessus.
      </p>
      {leisureLive < 0 ? (
        <>
          {bar.missingFixed > 0 && (
            <p role="status" className="mt-2 text-sm font-medium text-error flex items-start gap-2">
              <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" /> Il manque {formatEUR(bar.missingFixed)}{' '}
              pour les virements fixes : à prendre sur votre épargne disponible.
            </p>
          )}
          {overNotice}
        </>
      ) : isBelowFloor(leisureLive, allocation.floor) ? (
        <p role="status" className="mt-2 text-sm font-medium text-error flex items-start gap-2">
          <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" /> En dessous de votre minimum de{' '}
          {formatEUR(allocation.floor)}.
        </p>
      ) : null}
    </section>
  ) : (
    (overNotice ??
      (leisureLive >= 0.005 && (
        <p className="mt-4 text-sm text-on-surface-variant">
          Reste sur le compte courant{nature === 'refund' ? ' (argent plaisir)' : ''} :{' '}
          <MoneyText value={leisureLive} />.
        </p>
      )))
  );
};
