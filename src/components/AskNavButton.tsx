// « Demander à Pécule » dans la navigation : un bouton à contour, pour ne pas ressembler à l'écran ouvert ; sous l'ajout rapide du menu latéral (ordinateur)
// et en tête du panneau « Plus » (téléphone). La fenêtre elle-même est chargée à la demande.
import React from 'react';
import { MessageCircleQuestion } from 'lucide-react';

export const AskNavButton: React.FC<{ onClick: () => void; className?: string }> = ({ onClick, className = '' }) => (
  <button
    type="button"
    onClick={onClick}
    aria-haspopup="dialog"
    className={`w-full h-12 px-4 rounded-full border border-outline text-primary flex items-center gap-3 text-sm font-medium hover:bg-primary/8 transition-colors ${className}`}
  >
    <MessageCircleQuestion className="w-5 h-5" aria-hidden="true" /> Demander à Pécule
  </button>
);
