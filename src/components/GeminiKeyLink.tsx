// Lien « Créer une clé Gemini » (Google AI Studio), affiché sous une erreur de clé et dans les
// Paramètres. L'adresse n'est écrite qu'ici.
import React from 'react';
import { ExternalLink } from 'lucide-react';

export const GEMINI_KEY_URL = 'https://aistudio.google.com/apikey';

export const GeminiKeyLink: React.FC<{ className?: string }> = ({ className = '' }) => (
  <a
    href={GEMINI_KEY_URL}
    target="_blank"
    rel="noopener noreferrer"
    className={`touch-target min-h-10 inline-flex items-center gap-1.5 text-sm font-medium underline underline-offset-2 ${className}`}
  >
    Créer une clé Gemini <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
    <span className="sr-only">(nouvel onglet)</span>
  </a>
);
