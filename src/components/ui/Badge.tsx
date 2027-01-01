// Pastille d'état : une seule forme et une seule hauteur dans toute l'app. La couleur suit le sens
// (docs/ARCHITECTURE.md), et le mot dit toujours la même chose qu'elle.
import React from 'react';

export type BadgeTone =
  'neutral' | 'outline' | 'savings' | 'milestone' | 'gain' | 'loss' | 'attention' | 'error' | 'parents';

const TONES: Record<BadgeTone, string> = {
  neutral: 'bg-surface-container-highest text-on-surface-variant',
  outline: 'border border-outline-variant text-on-surface-variant',
  savings: 'bg-secondary-container text-on-secondary-container',
  milestone: 'bg-primary-container text-on-primary-container',
  gain: 'bg-gain-container text-on-gain-container',
  loss: 'bg-loss-container text-on-loss-container',
  attention: 'bg-attention-container text-on-attention-container',
  error: 'bg-error-container text-on-error-container',
  parents: 'bg-parents-container text-on-parents-container',
};

interface BadgeProps {
  tone?: BadgeTone;
  icon?: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  /** Placement seulement (marge, alignement) : ni couleur, ni taille. */
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({ tone = 'neutral', icon: Icon, children, className = '' }) => (
  <span
    data-badge={tone}
    className={`inline-flex items-center gap-1 min-h-6 px-2 rounded-sm text-xs font-medium tabular-nums ${TONES[tone]} ${className}`}
  >
    {Icon && <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
    {children}
  </span>
);
