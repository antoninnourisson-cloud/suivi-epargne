// Ce que partagent les actions des écrans (voir useAccountActions) : l'état le plus récent, l'écriture d'une
// commande, son « Annuler » et ses messages. Chaque domaine (paie, mouvements, année…) a son fichier à côté.
import type { AppDoc } from '../../types';
import type { PortfolioData } from '../../hooks/usePortfolioData';
import type { CommandError, CommandOk, CommandPatch, CommandState } from '../../lib/commands';
import type { AddToast, DialogApi } from '../UiProviders';

export type Setters = Pick<
  PortfolioData,
  | 'setAccounts'
  | 'setClosedAccounts'
  | 'setPays'
  | 'setParentalRestitution'
  | 'setActivePayslipId'
  | 'setFiscalConfig'
  | 'patchConfig'
  | 'exportData'
>;

/**
 * Tout se lit au moment du geste : une confirmation ou une annulation s'applique à l'état du moment, pas à
 * celui du rendu qui l'a créée.
 */
export interface ActionContext {
  doc: () => AppDoc;
  /** Comptes, paies et restitution : l'entrée des commandes, à jour même entre deux rendus. */
  state: () => CommandState;
  s: () => Setters;
  toast: AddToast;
  dialog: () => DialogApi;
  /** Instant d'un geste : départage un solde noté et un virement coché le même jour (lib/lowPoint). */
  now: () => string;
  commit: (patch: CommandPatch) => void;
  /** Écrit le résultat d'une commande, avec son message et son « Annuler ». */
  record: (r: CommandOk, undoLabel?: string) => void;
  /** `false` : annulation refusée (la raison est dite). */
  applyUndo: (r: CommandOk) => boolean;
  undoAction: (r: CommandOk, label?: string) => { label: string; onClick: () => void };
  /** Compte ou mouvement disparu entre-temps : rien à signaler. */
  showCommandError: (e: CommandError) => void;
}
