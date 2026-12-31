// Bas d'une feuille ou d'un parcours plein écran (Modal `sheet` ou `page`) : les boutons restent
// visibles pendant que le contenu défile, au même endroit partout. Se place en dernier dans la
// fenêtre ; il recouvre son rembourrage du bas (24 px et la barre de gestes du téléphone).
import React from 'react';

interface SheetFooterProps {
  children: React.ReactNode;
  /** Au-dessus des boutons : erreur, ou raison d'un bouton inactif. */
  note?: React.ReactNode;
  className?: string;
}

export const SheetFooter: React.FC<SheetFooterProps> = ({ children, note, className = '' }) => (
  <div
    data-sheet-footer
    className="sticky -bottom-[calc(1.5rem+env(safe-area-inset-bottom))] z-10 -mx-4 sm:-mx-6 -mb-[calc(1.5rem+env(safe-area-inset-bottom))] mt-6 px-4 sm:px-6 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] border-t border-outline-variant bg-surface-container-high"
  >
    {note}
    <div className={`flex flex-wrap items-center justify-end gap-2 ${className}`}>{children}</div>
  </div>
);
