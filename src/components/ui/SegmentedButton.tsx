// Bouton segmenté Material 3 : choix exclusif parmi 2 à 5 options, coche sur l'option
// choisie. Chaque segment est un bouton aria-pressed dans un groupe nommé. 40 px à la souris,
// 48 px au doigt (le groupe rogne les coins : la zone de toucher ne peut pas déborder).
import React from 'react';
import { Check } from 'lucide-react';

interface Option<T extends string> {
  value: T;
  label: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
}

// Groupe, puis segment.
const WIDTHS = {
  content: ['', 'px-2 min-[25rem]:px-4 gap-2'],
  full: ['w-full', 'flex-1 px-1 gap-1 sm:px-4 sm:gap-2'],
  // À la taille du texte ; chaque libellé reste d'un bloc, et le segment passe à la ligne s'il manque de place (texte à 200 %).
  wrap: ['flex-wrap', 'grow whitespace-nowrap px-2 min-[25rem]:px-4 gap-2'],
  phone: ['max-sm:w-full', 'px-4 gap-2 max-sm:flex-1 max-sm:px-1 max-sm:gap-1'],
} as const;

interface SegmentedButtonProps<T extends string> {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  /** À la taille du texte (`wrap` : sur deux lignes au besoin), ou toute la largeur en parts égales : toujours, ou sur téléphone. */
  width?: keyof typeof WIDTHS;
  className?: string;
}

export const SegmentedButton = <T extends string>({
  label,
  options,
  value,
  onChange,
  width = 'content',
  className = '',
}: SegmentedButtonProps<T>) => (
  <div
    role="group"
    aria-label={label}
    className={`inline-flex max-w-full rounded-3xl border border-outline overflow-hidden ${WIDTHS[width][0]} ${className}`}
  >
    {options.map((o, i) => {
      const selected = o.value === value;
      const Icon = selected ? Check : o.icon;
      return (
        <button
          key={o.value}
          type="button"
          aria-pressed={selected}
          onClick={() => onChange(o.value)}
          className={`min-w-0 min-h-10 pointer-coarse:min-h-12 py-1 flex items-center justify-center text-sm ${WIDTHS[width][1]} font-medium transition-colors ${i > 0 ? 'border-l border-outline' : ''} ${selected ? 'bg-secondary-container text-on-secondary-container' : 'text-on-surface hover:bg-on-surface/8'}`}
        >
          {Icon && <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />}
          <span className="min-w-0 break-words hyphens-auto">{o.label}</span>
        </button>
      );
    })}
  </div>
);
