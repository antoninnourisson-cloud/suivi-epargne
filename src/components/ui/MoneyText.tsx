// Montant en euros, chiffres alignés (tabular-nums). `signed` affiche « + / − ». `tone="auto"`
// colore un gain en vert et une perte en rouge ; `tone="flow"`, pour l'argent qui bouge exprès,
// ne colore que ce qui arrive (lib/movementTone). Le signe est toujours écrit : la couleur ne
// porte jamais seule l'information.
import React from 'react';
import { formatEUR, formatSignedEUR, isDiscreetAmounts } from '../../lib/format';
import type { MoneyTone } from '../../lib/movementTone';

interface MoneyTextProps {
  value: number;
  decimals?: 'auto' | 0 | 2;
  signed?: boolean;
  tone?: MoneyTone;
  className?: string;
}

const toneClass = (value: number, tone: MoneyTone) => {
  if (tone === 'neutral' || value === 0) return '';
  if (value > 0) return 'text-gain';
  return tone === 'auto' ? 'text-loss' : '';
};

export const MoneyText: React.FC<MoneyTextProps> = ({
  value,
  decimals = 'auto',
  signed = false,
  tone = 'neutral',
  className = '',
}) => {
  const text = signed ? formatSignedEUR(value, decimals) : formatEUR(value, decimals);
  // Mode discret : les points ne disent rien à un lecteur d'écran (il les lirait « point point… »),
  // on lui annonce « montant masqué » à la place.
  const masked = isDiscreetAmounts() && Number.isFinite(value);
  return (
    <span className={`tabular-nums whitespace-nowrap ${toneClass(value, tone)} ${className}`}>
      {masked ? (
        <>
          <span aria-hidden="true">{text}</span>
          <span className="sr-only">montant masqué</span>
        </>
      ) : (
        text
      )}
    </span>
  );
};
