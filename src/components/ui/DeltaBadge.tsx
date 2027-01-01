// Variation (montant ou pourcentage) dans une pastille : flèche + signe + couleur, et une
// phrase complète pour les lecteurs d'écran (« en hausse de 120 € sur 30 jours »).
import React from 'react';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { type EurDecimals, formatEUR, formatNumber, formatRate, shownSign } from '../../lib/format';
import { Badge } from './Badge';

interface DeltaBadgeProps {
  value: number;
  /** 'eur' (défaut) ou 'pct' (value en points de pourcentage). */
  unit?: 'eur' | 'pct';
  /** Euro rond par défaut (synthèse) ; 'auto' ou 2 à côté d'un solde écrit au centime. */
  decimals?: EurDecimals;
  /** Période lue après la valeur : « sur 30 jours ». */
  period?: string;
  className?: string;
}

const pct = (n: number) => formatRate(Math.abs(n), 1);
/** Sens de la valeur ÉCRITE : 0,30 € qui s'affiche « 0 € » est stable. */
const signOf = (value: number, unit: 'eur' | 'pct', decimals: EurDecimals) =>
  unit === 'eur' ? shownSign(value, decimals) : formatNumber(Math.abs(value), 1) === '0' ? 0 : Math.sign(value);

export const DeltaBadge: React.FC<DeltaBadgeProps> = ({
  value,
  unit = 'eur',
  decimals = 0,
  period,
  className = '',
}) => {
  const sign = signOf(value, unit, decimals);
  const up = sign > 0,
    down = sign < 0;
  const Icon = up ? TrendingUp : down ? TrendingDown : Minus;
  const text = unit === 'pct' ? pct(value) : formatEUR(Math.abs(value), decimals);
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
