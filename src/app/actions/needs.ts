// « J'ai besoin d'argent » (lib/needMoney, lib/commands/withdrawal) : retrait d'aujourd'hui, ou prévu plus tard.
import type { PlannedWithdrawal, PlannedWithdrawalLine } from '../../types';
import { recordNeedWithdrawal } from '../../lib/commands';
import { payAccountOf } from '../../lib/payDistribution';
import { frenchDay } from '../../lib/format';
import { parseISODate, localTodayISO } from '../../lib/dates';
import type { ActionContext } from './context';

export const needsActions = ({ doc, state, s, toast, commit, record, applyUndo, showCommandError }: ActionContext) => {
  // Retraits prévus (config) : retiré, ou remis à sa place après un « Annuler ».
  const removePlanned = (id: string) => {
    const list = (doc().config.plannedWithdrawals ?? []).filter(p => p.id !== id);
    s().patchConfig({ plannedWithdrawals: list.length > 0 ? list : undefined });
  };
  const restorePlanned = (plan: PlannedWithdrawal) => {
    const list = doc().config.plannedWithdrawals ?? [];
    if (!list.some(p => p.id === plan.id)) s().patchConfig({ plannedWithdrawals: [...list, plan] });
  };

  return {
    /**
     * Besoin d'aujourd'hui : chaque ligne virée sur le compte courant de la paie (sinon un
     * simple retrait), en une fois, avec un seul « Annuler ». Refus renvoyé, sinon `null`.
     */
    recordNeed: (lines: PlannedWithdrawalLine[], date: string): string | null => {
      const r = recordNeedWithdrawal(state(), {
        lines,
        date,
        destId: payAccountOf(doc())?.id,
      });
      if (!r.ok) return r.error;
      record(r);
      return null;
    },

    /** Besoin futur : le retrait prévu attend son jour (tâche de l'Accueil). */
    planNeed: (plan: PlannedWithdrawal) => {
      s().patchConfig({ plannedWithdrawals: [...(doc().config.plannedWithdrawals ?? []), plan] });
      toast({
        message: `Retrait prévu le ${frenchDay(parseISODate(plan.date))} : Pécule vous le rappellera sur l'Accueil`,
        kind: 'success',
        action: { label: 'Annuler', onClick: () => removePlanned(plan.id) },
      });
    },

    /** Tâche de l'Accueil : le retrait prévu enregistré aujourd'hui, la tâche retirée ; un seul « Annuler » remet tout. */
    recordPlannedWithdrawal: (id: string) => {
      const plan = (doc().config.plannedWithdrawals ?? []).find(p => p.id === id);
      if (!plan) return;
      const r = recordNeedWithdrawal(state(), {
        lines: plan.lines,
        date: localTodayISO(),
        destId: payAccountOf(doc())?.id,
      });
      if (!r.ok) {
        if (r.code === 'not-found')
          toast({ message: "Ce compte n'existe plus : supprimez ce retrait prévu.", kind: 'error' });
        else showCommandError(r);
        return;
      }
      commit(r.next);
      removePlanned(id);
      toast({
        message: r.message,
        kind: 'success',
        action: {
          label: 'Annuler',
          onClick: () => {
            if (applyUndo(r)) restorePlanned(plan);
          },
        },
      });
    },

    /** Tâche de l'Accueil : « Supprimer » (avec « Annuler »). */
    deletePlannedWithdrawal: (id: string) => {
      const plan = (doc().config.plannedWithdrawals ?? []).find(p => p.id === id);
      if (!plan) return;
      removePlanned(id);
      toast({ message: 'Retrait prévu supprimé', action: { label: 'Annuler', onClick: () => restorePlanned(plan) } });
    },
  };
};
