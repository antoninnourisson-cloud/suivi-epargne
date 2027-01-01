// Couleur d'un mouvement, à un seul endroit : vert quand l'argent arrive, encre normale quand il
// part exprès, rouge seulement pour une perte (un cours qui baisse). Un virement entre deux comptes
// et l'argent des parents rendu ou gardé ne changent pas l'épargne : ni vert, ni rouge.
import type { AccountMovement } from '../types';
import { isRestitutionMovement } from './accountOps';

/**
 * - `auto` : vert ou rouge selon le signe (gain ou perte) ;
 * - `flow` : vert si l'argent arrive, encre normale s'il part (retrait voulu, prélèvement prévu) ;
 * - `neutral` : encre normale.
 */
export type MoneyTone = 'auto' | 'flow' | 'neutral';

export const movementTone = (m: AccountMovement): MoneyTone => {
  if (m.kind === 'valuation') return 'auto';
  return m.linkId || isRestitutionMovement(m) ? 'neutral' : 'flow';
};
