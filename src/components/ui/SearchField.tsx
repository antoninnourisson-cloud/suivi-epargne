// Barre de recherche Material 3 : pilule teintée, loupe à gauche, effacement à droite. La loupe de
// l'en-tête et la liste des mouvements ont la même.
import React, { useRef } from 'react';
import { Search, X } from 'lucide-react';
import { IconButton } from './IconButton';

interface SearchFieldProps {
  id?: string;
  /** Nom du champ, lu par les lecteurs d'écran. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  clearLabel?: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  /** Fond de la pilule : plus clair que ce qui l'entoure. */
  className?: string;
}

export const SearchField: React.FC<SearchFieldProps> = ({
  id,
  label,
  value,
  onChange,
  placeholder,
  clearLabel = 'Effacer la recherche',
  inputRef,
  className = 'bg-surface-container-high',
}) => {
  const own = useRef<HTMLInputElement>(null);
  const ref = inputRef ?? own;
  return (
    <label
      className={`flex-1 min-w-0 h-14 flex items-center gap-2 pl-4 pr-1 rounded-full focus-within:outline-2 focus-within:outline-primary ${className}`}
    >
      <Search className="w-5 h-5 text-on-surface-variant shrink-0" aria-hidden="true" />
      <span className="sr-only">{label}</span>
      <input
        ref={ref}
        id={id}
        type="search"
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        enterKeyHint="search"
        autoComplete="off"
        // Contour de focus porté par la pilule (focus-within), pas un second cadre sur le champ :
        // le « ! » l'emporte sur la règle globale `html :focus-visible` (index.css), hors couche.
        className="flex-1 min-w-0 h-full bg-transparent outline-hidden focus-visible:outline-none! text-base text-on-surface placeholder:text-on-surface-variant [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <IconButton
          icon={X}
          label={clearLabel}
          onClick={() => {
            onChange('');
            ref.current?.focus();
          }}
        />
      )}
    </label>
  );
};
