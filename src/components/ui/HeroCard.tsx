// Le chiffre de l'écran : libellé, montant, variation, une précision. Une seule apparence, et un seul par
// écran (`kitGuard.test.ts` le vérifie) : c'est là que l'œil se pose.
import React from 'react';
import { StatTile } from './StatTile';

interface HeroCardProps {
  label: React.ReactNode;
  value: React.ReactNode;
  delta?: React.ReactNode;
  hint?: React.ReactNode;
  /** À droite du chiffre (dessous sur téléphone) : la courbe. */
  aside?: React.ReactNode;
  /** Nom de la région pour les lecteurs d'écran, quand le libellé ne suffit pas. */
  regionLabel: string;
  className?: string;
  children?: React.ReactNode;
}

export const HeroCard: React.FC<HeroCardProps> = ({
  label,
  value,
  delta,
  hint,
  aside,
  regionLabel,
  className = '',
  children,
}) => (
  <section
    aria-label={regionLabel}
    data-hero
    className={`rounded-2xl bg-surface-container text-on-surface p-5 sm:p-6 ${className}`}
  >
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-4">
      {/* Chiffre et variation l'un sous l'autre quand la courbe tient à côté ; un très grand montant la renvoie dessous. */}
      <StatTile
        size="hero"
        label={label}
        value={value}
        delta={delta}
        className={aside ? 'grow basis-44 min-w-min!' : ''}
      />
      {aside}
    </div>
    {hint && <p className="mt-2 text-xs text-on-surface-variant">{hint}</p>}
    {children}
  </section>
);
