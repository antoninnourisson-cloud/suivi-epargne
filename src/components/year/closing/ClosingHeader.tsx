// Titre de la feuille, compteur d'étapes et barre d'avancement.
import React from 'react';
import { SheetHeader } from '../../ui';

export const ClosingHeader: React.FC<{
  title: string;
  titleRef: React.Ref<HTMLHeadingElement>;
  onClose: () => void;
  progress: { total: number; percent: number; summary: string };
  closed: boolean;
}> = ({ title, titleRef, onClose, progress: { total, percent, summary }, closed }) => (
  <>
    <SheetHeader title={title} titleRef={titleRef} onClose={onClose} className="" />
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
