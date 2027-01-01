// Haut d'une feuille, d'une fenêtre ou d'un parcours plein écran : le titre, une phrase et la croix,
// à la même taille et à la même place partout. Le titre reçoit le focus à l'ouverture quand la
// feuille n'a pas de champ (Modal le cherche par `data-sheet-title`), ou à un changement d'étape
// (`titleRef`).
import React from 'react';
import { X } from 'lucide-react';
import { IconButton } from './IconButton';

interface SheetHeaderProps {
  title: React.ReactNode;
  /** Au-dessus du titre : « Étape 1 sur 3 ». */
  overline?: React.ReactNode;
  /** Sous le titre, une phrase au plus. */
  subtitle?: React.ReactNode;
  /** Seulement quand l'icône porte un sens (alerte), pas pour décorer. */
  icon?: React.ReactNode;
  titleRef?: React.Ref<HTMLHeadingElement>;
  /** Absent : une décision est attendue, la fenêtre n'a pas de croix. */
  onClose?: () => void;
  closeLabel?: string;
  className?: string;
}

export const SheetHeader: React.FC<SheetHeaderProps> = ({
  title,
  overline,
  subtitle,
  icon,
  titleRef,
  onClose,
  closeLabel = 'Fermer',
  className = 'mb-4',
}) => (
  <header className={className}>
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        {overline && <p className="text-xs font-medium text-on-surface-variant">{overline}</p>}
        <h2
          ref={titleRef}
          tabIndex={-1}
          data-sheet-title
          className="text-sheet font-normal text-on-surface hyphens-auto break-words outline-none flex items-start gap-2"
        >
          {icon}
          <span className="min-w-0">{title}</span>
        </h2>
      </div>
      {onClose && <IconButton icon={X} label={closeLabel} onClick={onClose} className="-my-2.5 -mr-3" />}
    </div>
    {subtitle && <p className="mt-1 text-sm text-on-surface-variant">{subtitle}</p>}
  </header>
);
