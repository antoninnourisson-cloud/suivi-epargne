// Section : un titre et une liste (ou un tableau), sans cadre ni fond. Le blanc sépare ; une bordure
// (`Card`) veut dire « ici, on décide quelque chose ». Titre et lignes partent du même bord : une ligne
// posée dedans n'a pas de marge à gauche ni à droite.
import React, { useId } from 'react';

interface SectionProps extends Omit<React.HTMLAttributes<HTMLElement>, 'title'> {
  title?: React.ReactNode;
  /** Seulement quand elle aide à reconnaître la section parmi d'autres (catégorie d'envies). */
  icon?: React.ComponentType<{ className?: string }>;
  /** À droite du titre : un total, un lien. */
  action?: React.ReactNode;
  headingLevel?: 2 | 3 | 4;
}

export const Section: React.FC<SectionProps> = ({
  title,
  icon: Icon,
  action,
  headingLevel = 3,
  className = '',
  children,
  ...rest
}) => {
  const titleId = useId();
  const H = `h${headingLevel}` as 'h2' | 'h3' | 'h4';
  return (
    <section aria-labelledby={title ? titleId : undefined} className={`text-on-surface ${className}`} {...rest}>
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 mb-1 min-h-8">
          <H id={titleId} className="text-base font-medium text-on-surface flex items-center gap-2 min-w-0">
            {Icon && <Icon className="w-5 h-5 shrink-0 text-primary" aria-hidden="true" />}
            <span className="min-w-0">{title}</span>
          </H>
          {action && <div className="shrink-0 flex items-center gap-2">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
};
