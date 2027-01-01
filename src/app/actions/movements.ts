// Mouvements et soldes : actualiser, ajout rapide, virement, relevé, suppression, correction d'un écart.
import {
  quickAdd,
  type BalanceUpdate,
  updateBalances,
  linkedTransfer,
  planMovementDeletion,
  deleteMovement,
  renameMovement,
  setMovementNature,
  type MovementNature,
  removeCancellingMovements,
  type StatementImportItem,
  importStatement,
  type CommandResult,
  type CommandState,
} from '../../lib/commands';
import type { RecurringMovement } from '../../types';
import { formatEUR } from '../../lib/format';
import { isRestitutionMovement, type CancellingGroup } from '../../lib/accountOps';
import type { ActionContext } from './context';

export const movementsActions = ({
  state,
  s,
  toast,
  dialog,
  now,
  commit,
  record,
  undoAction,
  showCommandError,
}: ActionContext) => {
  /** Ajout rapide ; renvoie l'id du mouvement créé. */
  const addMovement = (
    accountId: string,
    amount: number,
    type: 'IN' | 'OUT',
    label: string,
    date: string,
  ): string | undefined => {
    // Garde-fou dans la commande : un retrait ne peut pas entamer la part des parents.
    const r = quickAdd(state(), { accountId, amount, type, label, date });
    if (!r.ok) {
      showCommandError(r);
      return undefined;
    }
    // « Annuler » comme pour toutes les autres opérations : une faute de frappe sur le
    // montant (affiché dans le message) se corrige sans aller chercher le mouvement.
    record(r);
    return r.movementId;
  };

  return {
    /** « Actualiser les soldes » : applique la commande sur l'état du moment, avec « Annuler » exact. */
    updateBalances: (updates: BalanceUpdate[]): string | null => {
      const notedAt = now();
      const r = updateBalances(state(), { updates: updates.map(u => ({ ...u, notedAt })) });
      if (!r.ok) return r.error;
      record(r);
      return null;
    },

    quickAdd: (accountId: string, amount: number, type: 'IN' | 'OUT', label: string, date: string) =>
      addMovement(accountId, amount, type, label, date),

    /**
     * Virement entre deux de vos comptes (bouton « Mouvement » › Virement) : part propre
     * seulement, le capital des parents n'est pas mobilisable ; annulable des deux côtés.
     * Renvoie le refus à afficher dans la feuille, `null` si le virement est enregistré.
     */
    transfer: ({
      sourceId,
      destId,
      amount,
      date,
    }: {
      sourceId: string;
      destId: string;
      amount: number;
      date: string;
    }): string | null => {
      const r = linkedTransfer(state(), { sourceId, destId, amount, date });
      if (!r.ok) return r.code === 'not-found' ? "Le compte de départ ou d'arrivée est introuvable." : r.error;
      record(r);
      return null;
    },

    recordRecurring: (r: RecurringMovement, date: string) => {
      addMovement(r.accountId, r.amount, r.type, r.label, date);
    },

    deleteMovement: (accountId: string, movementId: string) => {
      const plan = planMovementDeletion(state().accounts, accountId, movementId, state().closedAccounts);
      if (!plan.ok) {
        showCommandError(plan);
        return;
      }
      const { movement, legs, isTransfer, isGroup, isCorrected, balance, depositsLost } = plan;
      dialog().open({
        kind: 'confirm',
        danger: true,
        confirmLabel: 'Supprimer',
        title: isTransfer ? 'Supprimer le virement' : 'Supprimer le mouvement',
        message: `${
          isTransfer
            ? `« ${movement.label} » est un virement interne : les ${legs.length} lignes liées seront supprimées ensemble.`
            : balance
              ? `« ${movement.label} » ${isCorrected ? 'a été corrigé à la clôture' : 'est un solde relu, que la clôture a complété le même jour'} : ${legs.length === 2 ? 'les deux lignes' : `les ${legs.length} lignes`} seront supprimées ensemble. Le solde de ${balance.name} passera à ${formatEUR(balance.amount, 2)}.`
              : isGroup
                ? `« ${movement.label} » a été noté à la clôture avec ${legs.length === 2 ? 'une autre ligne qui le compense' : `${legs.length - 1} autres lignes qui le compensent`} : elles seront supprimées ensemble, et votre solde ne changera pas.`
                : `« ${movement.label} » sera supprimé.`
        }${
          depositsLost === undefined
            ? ''
            : ` Pécule ne peut pas retrouver les versements cumulés d'avant ce retrait sur ${depositsLost} : vous les ressaisirez dans sa fiche, d'après votre relevé.`
        }`,
        onConfirm: () => {
          const r = deleteMovement(state(), { accountId, movementId });
          if (!r.ok) {
            showCommandError(r);
            return;
          }
          commit(r.next);
          toast({ message: r.message, action: undoAction(r) });
        },
      });
    },

    renameMovement: (accountId: string, movementId: string, currentLabel: string) => {
      const m = state()
        .accounts.find(a => a.id === accountId)
        ?.movements.find(x => x.id === movementId);
      if (m && isRestitutionMovement(m)) return;
      dialog().open({
        kind: 'prompt',
        title: 'Renommer le mouvement',
        defaultValue: currentLabel,
        confirmLabel: 'Renommer',
        onConfirm: newLabel => {
          if (newLabel) s().setAccounts(prev => renameMovement(prev, accountId, movementId, newLabel));
        },
      });
    },

    /** Épargne, intérêts, ou ni l'un ni l'autre : annoncé, avec « Annuler ». */
    setNature: (accountId: string, movementId: string, nature: MovementNature) => {
      const r = setMovementNature(state(), { accountId, movementId, nature });
      if (!r.ok) {
        showCommandError(r);
        return;
      }
      record(r);
    },

    removeCancelling: (groups: CancellingGroup[]) => {
      // Mouvements qui s'annulent : leur somme est nulle, les soldes ne bougent pas.
      const r = removeCancellingMovements(state(), groups);
      if (!r.ok) {
        showCommandError(r);
        return;
      }
      record(r);
    },

    /**
     * « Lire un relevé » validé : soldes et opérations enregistrés en une fois, avec
     * « Annuler ». Renvoie le refus de la commande (affiché dans la fenêtre), sinon `null`.
     */
    importStatement: (items: StatementImportItem[]): string | null => {
      const r = importStatement(state(), { items });
      if (!r.ok) return r.code === 'not-found' ? null : r.error;
      record(r);
      return null;
    },

    /**
     * « Vérifier mes données » : écarts corrigés sans changer un solde ; `false` si rien n'a été fait. La
     * commande (`repairGaps`) vient de la carte qui la propose : rare, elle ne pèse pas sur l'ouverture.
     */
    repairData: (repair: (state: CommandState) => CommandResult): boolean => {
      const r = repair(state());
      if (!r.ok) {
        showCommandError(r);
        return false;
      }
      record(r);
      return true;
    },
  };
};
