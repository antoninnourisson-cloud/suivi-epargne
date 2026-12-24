// Ouvre l'explication d'un mot (glossary/GlossarySheet, montée dans App). Absent (tests, écran
// isolé) : le mot reste un simple texte.
import { createContext } from 'react';
import type { WordId } from '../../lib/glossary';

export const GlossaryContext = createContext<((word: WordId) => void) | null>(null);
