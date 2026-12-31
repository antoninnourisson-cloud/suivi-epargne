// Titre de la feuille, compteur d'étapes et barre d'avancement.
import React from 'react';
import { CalendarCheck, X } from 'lucide-react';
import { IconButton } from '../../ui';

export const ClosingHeader: React.FC<{
  title: string;
  titleRef: React.Ref<HTMLHeadingElement>;
  onClose: () => void;
  progress: { total: number; percent: number; summary: string };
  closed: boolean;
}> = ({ title, titleRef, onClose, progress: { total, percent, summary }, closed }) => (
  <>
    <div className="flex items-start justify-between gap-2">
      <h2
        ref={titleRef}
        tabIndex={-1}
        className="text-xl font-normal text-on-surface flex items-center gap-2 outline-hidden"
      >
        <CalendarCheck className="w-5 h-5 shrink-0 text-primary" aria-hidden="true" /> {title}
      </h2>
      <IconButton icon={X} label="Fermer" onClick={onClose} className="-mr-3 -mt-2" />
    </div>
    <p className="mt-1 text-sm text-on-surface-variant" aria-live="polite">
      {summary}
    </p>
    {!closed && total > 0 && (
      <div className="mt-3 h-1.5 rounded-full bg-surface-container-highest overflow-hidden" aria-hidden="true">
        <div className="h-full bg-primary rounded-full" style={{ width: `${percent}%` }} />
      </div>
    )}
  </>
);
