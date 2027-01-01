// Bas d'une feuille ou d'un parcours plein écran (Modal `sheet` ou `page`) : les boutons restent
// visibles pendant que le contenu défile, au même endroit partout. Se place en dernier dans la
// fenêtre ; il recouvre son rembourrage du bas (24 px et la barre de gestes du téléphone).
import React from 'react';
import { WhyDisabled } from './WhyDisabled';

interface SheetFooterProps {
  children: React.ReactNode;
  /** Pourquoi le bouton principal est inactif (WhyDisabled). */
  reason?: string | null | false;
  /** Autre message au-dessus des boutons : erreur, confirmation. */
  note?: React.ReactNode;
  className?: string;
}

export const SheetFooter: React.FC<SheetFooterProps> = ({ children, reason, note, className = '' }) => (
  <div
    data-sheet-footer
    className="sticky -bottom-[calc(1.5rem+env(safe-area-inset-bottom))] z-10 -mx-4 sm:-mx-6 -mb-[calc(1.5rem+env(safe-area-inset-bottom))] mt-6 px-4 sm:px-6 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] border-t border-outline-variant bg-surface-container-high"
  >
    {note}
    <WhyDisabled reason={reason} className="mb-2 text-sm text-on-surface-variant text-center">
      <div className={`flex flex-wrap items-center justify-end gap-2 ${className}`}>{children}</div>
    </WhyDisabled>
  </div>
);
