// Dernier écran du rituel « J'ai reçu ma paie » : ce qui vient d'être fait, en trois montants, et
// ce que cette paie donnerait sur un an (estimation dite comme telle, sans prime ni argent qui dormait).
import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { formatEUR } from '../../lib/format';
import { Button, MoneyText } from '../ui';
import type { PaySummary } from './usePayReceivedForm';

export const PayDone: React.FC<{
  summary: PaySummary;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onClose: () => void;
}> = ({ summary, headingRef, onClose }) => {
  const rows = [
    { label: 'Placés', value: summary.placed },
    { label: 'Virements', value: summary.transfers },
    { label: 'Plaisir', value: summary.leisure },
  ].filter(r => r.value >= 0.005);
  const nothingDone = summary.placed + summary.transfers < 0.005;
  // Arrondi à la centaine : c'est un ordre de grandeur.
  const year = Math.round((summary.monthly * 12) / 100) * 100;
  return (
    <div className="flex flex-col min-h-full">
      <CheckCircle2 className="w-10 h-10 text-primary" aria-hidden="true" />
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="mt-3 text-[28px] leading-9 font-normal text-on-surface outline-none"
      >
        {summary.left > 0 || nothingDone ? 'Paie enregistrée' : 'Paie répartie'}
      </h2>
      {rows.length > 0 && (
        <dl className="mt-5 rounded-2xl bg-secondary-container px-5 py-2 divide-y divide-outline-variant">
          {rows.map(r => (
            <div key={r.label} className="flex items-baseline justify-between gap-3 py-3">
              <dt className="text-sm text-on-surface">{r.label}</dt>
              <dd className="text-xl text-on-surface">
                <MoneyText value={r.value} />
              </dd>
            </div>
          ))}
        </dl>
      )}
      <div className="mt-5 space-y-2 text-sm text-on-surface-variant">
        {summary.fromCurrent >= 1 && (
          <p>Dont {formatEUR(summary.fromCurrent, 0)} qui attendaient sur votre compte courant.</p>
        )}
        {year >= 100 && (
          <p>
            Avec la même paie chaque mois, vous mettriez environ{' '}
            <span className="font-medium text-on-surface">{formatEUR(year, 0)}</span> de côté en un an. C'est une
            estimation.
          </p>
        )}
        {summary.left > 0 && (
          <p>
            {summary.left > 1
              ? `${summary.left} virements restent à faire : la carte « Ma paie » les garde.`
              : '1 virement reste à faire : la carte « Ma paie » le garde.'}
          </p>
        )}
      </div>
      <Button onClick={onClose} className="mt-8 w-full max-sm:h-12">
        Terminé
      </Button>
    </div>
  );
};
