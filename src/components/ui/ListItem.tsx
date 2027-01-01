// Élément de liste Material 3 (à placer dans un <ul>) : un titre, un texte d'appui, une
// valeur à droite (montant) et des actions. Le titre passe à la ligne au lieu d'être coupé ;
// sur téléphone, les actions descendent sur une deuxième rangée pour lui laisser la place.
// `onOpen` : toute la ligne s'ouvre (détail, actions), plus compacte ; un nom très long s'y lit en entier.
import React from 'react';

interface ListItemProps {
  headline: React.ReactNode;
  supporting?: React.ReactNode;
  /** Élément à gauche (icône dans une pastille). */
  leading?: React.ReactNode;
  /** Valeur à droite du titre (montant). */
  trailing?: React.ReactNode;
  /** Boutons d'action : à droite sur ordinateur, en dessous sur téléphone. */
  actions?: React.ReactNode;
  /** Toucher la ligne ouvre son détail : à la place de `actions`. */
  onOpen?: () => void;
  /** Actions repliées (« ⋮ ») : toujours à droite du montant, même sur téléphone. */
  menu?: React.ReactNode;
  id?: string;
  className?: string;
}

export const ListItem: React.FC<ListItemProps> = ({
  headline,
  supporting,
  leading,
  trailing,
  actions,
  menu,
  onOpen,
  id,
  className = '',
}) => {
  const value = trailing !== undefined && trailing !== null && trailing !== false && (
    <span className="shrink-0 ml-auto text-sm font-medium text-right">{trailing}</span>
  );
  if (onOpen)
    return (
      <li id={id} className={className}>
        <button
          type="button"
          onClick={onOpen}
          data-focus-after-removal
          className="w-full min-h-14 py-2 flex items-center gap-x-3 rounded-md text-left hover:bg-on-surface/8"
        >
          {leading && <span className="shrink-0">{leading}</span>}
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 text-sm font-medium text-on-surface break-words">{headline}</span>
            {supporting && (
              <span className="block mt-0.5 text-xs text-on-surface-variant break-words">{supporting}</span>
            )}
          </span>
          {value}
        </button>
      </li>
    );
  return (
    <li id={id} className={`flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-1 py-3 ${className}`}>
      {leading && <span className="shrink-0">{leading}</span>}
      {/* Texte agrandi : faute de place, le montant passe dessous au lieu de réduire le nom à une colonne de lettres. */}
      <div className="min-w-[min(6rem,100%)] flex-1">
        <p className="text-sm font-medium text-on-surface break-words">{headline}</p>
        {supporting && <div className="mt-0.5 text-xs text-on-surface-variant break-words">{supporting}</div>}
      </div>
      {value}
      {menu && <div className="shrink-0 -my-1 -mr-3">{menu}</div>}
      {actions && (
        <div className="w-full sm:w-auto shrink-0 flex flex-wrap items-center justify-end gap-1 -my-1">{actions}</div>
      )}
    </li>
  );
};
