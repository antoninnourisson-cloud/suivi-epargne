import { FiscalWatchCard, Lazy } from '../screens';
import type { RouteProps } from './context';

/** Propositions de la veille fiscale, hors taux des livrets : en bref sur l'Accueil, en entier dans Paramètres. */
export const FiscalWatchSlot = ({ ctx, compact = false }: RouteProps & { compact?: boolean }) => (
  <Lazy>
    <FiscalWatchCard compact={compact} watch={ctx.genericWatch} onApply={ctx.actions.applyFiscalProposal} />
  </Lazy>
);
