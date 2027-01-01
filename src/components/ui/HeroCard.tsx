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
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <StatTile size="hero" label={label} value={value} delta={delta} hint={hint} />
      {aside}
    </div>
    {children}
  </section>
);
