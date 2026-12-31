// Argent des parents (lib/commands/restitution) : date prévue, argent rendu ou gardé.
import { recordRestitution, keepParentalMoney, undoRestitution } from '../../lib/commands';
import { localTodayISO } from '../../lib/dates';
import type { ActionContext } from './context';

export const parentalActions = ({ doc, state, s, record, showCommandError }: ActionContext) => {
  return {
    planRestitution: (date: string | undefined) => s().setParentalRestitution(prev => ({ ...prev, plannedDate: date })),

    /** Vrai si la restitution est enregistrée ; sinon le message dit pourquoi, et l'écran garde la saisie. */
    restitute: (date: string): boolean => {
      const r = recordRestitution(state(), {
        date,
        today: localTodayISO(),
        fiscal: doc().fiscalConfig,
      });
      if (!r.ok) {
        showCommandError(r);
        return false;
      }
      record(r);
      return true;
    },

    /** Vos parents vous laissent leur part (confirmé dans KeepParentalCard). */
    keepParentalMoney: () => {
      const r = keepParentalMoney(state(), {
        today: localTodayISO(),
        fiscal: doc().fiscalConfig,
      });
      if (!r.ok) return showCommandError(r);
      record(r);
    },

    // Annulation après coup (confirmée dans RestitutionPanel) ; « Rétablir » la rejoue à l'identique.
    undoRestitution: () => {
      const r = undoRestitution(state());
      // Rien à annuler (déjà fait sur un autre appareil) : silence. Un vrai refus dit pourquoi.
      if (!r.ok) return r.code === 'nothing-to-do' ? undefined : showCommandError(r);
      record(r, 'Rétablir');
    },
  };
};
