// Barre de disponibilité de l'accueil : une barre empilée (disponible tout de suite /
// avec impôt / bloqué) et une ligne, qui s'ouvre sur chaque montant et sa part. La barre est
// décorative (la légende dit tout) ; les parts moins disponibles sont en plus hachurées,
// comme sur le graphique d'évolution, pour ne jamais compter sur la seule couleur.
import React, { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { HATCH, MoneyText, type Hatch } from '../ui';
import { must } from '../../lib/must';
import { availabilityShares, wholeShares } from '../../lib/homeSeries';

export interface AvailabilitySegment {
  key: string;
  label: string;
  hint: string;
  amount: number;
  /** Classe de fond de la part (rôle Material). */
  color: string;
  hatch?: Hatch;
}

export const AvailabilityBar: React.FC<{ segments: AvailabilitySegment[]; children?: React.ReactNode }> = ({
  segments,
  children,
}) => {
  const [open, setOpen] = useState(false);
  const detailId = useId();
  const shares = availabilityShares(segments.map(s => s.amount));
  const written = wholeShares(segments.map(s => s.amount));
  const shareOf = (i: number) => must(shares[i], 'part du segment');
  return (
    <div>
      <div
        className="flex h-3 w-full gap-0.5 rounded-full overflow-hidden bg-surface-container-highest"
        aria-hidden="true"
      >
        {segments.map(
          (s, i) =>
            shareOf(i) > 0 && (
              <div
                key={s.key}
                className={`h-full ${s.color}`}
                style={{ width: `${shareOf(i)}%`, backgroundImage: s.hatch ? HATCH[s.hatch] : undefined }}
              />
            ),
        )}
      </div>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        aria-controls={detailId}
        className="mt-1 w-full min-h-12 flex items-center justify-between gap-3 rounded-xl text-sm text-left hover:bg-on-surface/8"
      >
        <span className="min-w-0 text-on-surface-variant">
          <MoneyText value={segments[0]?.amount ?? 0} decimals={0} className="font-medium text-on-surface" />{' '}
          disponibles tout de suite
        </span>
        <ChevronDown
          className={`w-5 h-5 shrink-0 text-on-surface-variant transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      <div id={detailId} hidden={!open}>
        <dl className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-3">
          {/* dt et dd directement dans un <div> enfant du <dl> (seule structure valide) : le
            repère de couleur est dans le <dt>, décalé à gauche. */}
          {segments.map((s, i) => (
            <div key={s.key} className="min-w-0 relative pl-5">
              <dt className="text-sm text-on-surface-variant">
                <span
                  className={`absolute left-0 top-1 w-3 h-3 rounded-xs ${s.color}`}
                  style={{ backgroundImage: s.hatch ? HATCH[s.hatch] : undefined }}
                  aria-hidden="true"
                />
                {s.label}
              </dt>
              <dd className="text-base font-medium text-on-surface">
                <MoneyText value={s.amount} decimals={0} />
                <span className="ml-1.5 text-xs font-normal text-on-surface-variant tabular-nums">{written[i]} %</span>
              </dd>
              <dd className="text-xs text-on-surface-variant">{s.hint}</dd>
            </div>
          ))}
        </dl>
        {children}
      </div>
    </div>
  );
};
