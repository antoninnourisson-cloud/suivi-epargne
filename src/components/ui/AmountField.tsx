// Petit champ montant dans une ligne de liste (rituel de paie, virements à cocher) : 48 px de haut sur
// téléphone, montant à droite, « € » à côté. Son nom est lu mais pas affiché : la ligne le dit déjà.
// Un champ de formulaire, avec son nom visible, est `TextField` ou `NumberInput`.
import React from 'react';

interface AmountFieldProps {
  /** Nom lu par les lecteurs d'écran : « Montant fait pour Livret A ». */
  label: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  onEnter?: () => void;
  className?: string;
}

export const AmountField: React.FC<AmountFieldProps> = ({
  label,
  value,
  onChange,
  invalid,
  onEnter,
  className = '',
}) => (
  <label className={`flex items-center gap-1 shrink-0 ${className}`}>
    <span className="sr-only">{label}</span>
    <input
      type="text"
      inputMode="decimal"
      value={value}
      onChange={e => onChange(e.target.value)}
      onKeyDown={
        onEnter &&
        (e => {
          if (e.key === 'Enter') onEnter();
        })
      }
      aria-invalid={invalid || undefined}
      className="w-24 h-12 sm:h-10 px-2 text-right text-sm tabular-nums font-medium rounded-xs bg-transparent border border-outline text-on-surface hover:border-on-surface focus:border-primary focus:border-2 outline-none aria-[invalid=true]:border-error aria-[invalid=true]:border-2"
    />
    <span className="text-sm text-on-surface-variant" aria-hidden="true">
      €
    </span>
  </label>
);
