// Variation (montant ou pourcentage) dans une pastille : flèche + signe + couleur, et une
// phrase complète pour les lecteurs d'écran (« en hausse de 120 € sur 30 jours »).
import React from 'react';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { formatEUR, formatRate } from '../../lib/format';
import { Badge } from './Badge';

interface DeltaBadgeProps {
  value: number;
  /** 'eur' (défaut) ou 'pct' (value en points de pourcentage). */
  unit?: 'eur' | 'pct';
  /** Période lue après la valeur : « sur 30 jours ». */
  period?: string;
  className?: string;
}

const pct = (n: number) => formatRate(Math.abs(n), 1);

export const DeltaBadge: React.FC<DeltaBadgeProps> = ({ value, unit = 'eur', period, className = '' }) => {
  const up = value > 0.004,
    down = value < -0.004;
  const Icon = up ? TrendingUp : down ? TrendingDown : Minus;
  const text = unit === 'pct' ? pct(value) : formatEUR(Math.abs(value), 0);
  const spoken = `${up ? 'en hausse de' : down ? 'en baisse de' : 'stable'}${up || down ? ` ${text}` : ''}${period ? ` ${period}` : ''}`;
  return (
    <Badge tone={up ? 'gain' : down ? 'loss' : 'neutral'} icon={Icon} className={className}>
      <span aria-hidden="true">
        {up ? '+' : down ? '−' : ''}
        {text}
        {period ? ` ${period}` : ''}
      </span>
      <span className="sr-only">{spoken}</span>
    </Badge>
  );
};
