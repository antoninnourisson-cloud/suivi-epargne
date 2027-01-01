// Comptes et taux : enregistrer, supprimer, appliquer ou défaire un changement de taux.
import type { SavingsAccount } from '../../types';
import { plainEUR } from '../../lib/format';
import {
  type AccountTouchedField,
  type DepositsChange,
  saveAccount,
  deleteAccount,
  revertRateChange,
  type RateChangesInput,
  applyRateChanges,
} from '../../lib/commands';
import { localTodayISO } from '../../lib/dates';
import { confirmRatesUnchanged } from '../../lib/finance';
import { tourAfterFirstAccount } from '../../lib/guidedTour';
import type { ActionContext } from './context';

// Ce que la suppression d'un compte efface : son solde et ses mouvements (rangés dans le compte).
const deletionStake = (acc: SavingsAccount): string => {
  const n = acc.movements.length;
  const moves = n === 0 ? '' : n === 1 ? ' et 1 mouvement' : ` et ${n} mouvements`;
  return `${acc.name} : ${plainEUR(acc.totalAmount)}${moves} seront effacés de Pécule, bilans compris. Compte fermé à la banque ? Notez d'abord le virement ou le retrait qui l'a vidé : ses mois passés resteront dans vos bilans.`;
};

export const accountsActions = ({
  state,
  doc,
  s,
  toast,
  dialog,
  now,
  commit,
  record,
  applyUndo,
  undoAction,
  showCommandError,
}: ActionContext) => {
  return {
    /** Enregistre un compte ; false si la commande le refuse (le formulaire reste ouvert). */
    saveAccount: (
      acc: SavingsAccount,
      meta?: { touched: ReadonlySet<AccountTouchedField>; rateEffectiveDate: string; depositsChange: DepositsChange },
    ): boolean => {
      const r = saveAccount(state(), {
        account: acc,
        today: localTodayISO(),
        notedAt: now(),
        ...(meta
          ? { touched: meta.touched, rateEffectiveDate: meta.rateEffectiveDate, depositsChange: meta.depositsChange }
          : {}),
      });
      if (!r.ok) {
        showCommandError(r);
        return false;
      }
      const tour = tourAfterFirstAccount(doc().config.guidedTour, state().accounts.length);
      record(r);
      if (tour) s().patchConfig({ guidedTour: tour });
      return true;
    },

    deleteAccount: (acc: SavingsAccount) => {
      const input = { accountId: acc.id, today: localTodayISO() };
      const plan = deleteAccount(state(), input);
      if (!plan.ok) {
        showCommandError(plan);
        return;
      }
      const isEmpty = acc.totalAmount === 0;
      dialog().open({
        kind: 'confirm',
        danger: true,
        confirmLabel: 'Supprimer',
        title: `Supprimer « ${acc.name} »`,
        message: isEmpty
          ? `Ce compte est vide : il disparaît de vos écrans.${acc.movements.length > 0 ? ' Ses mouvements passés restent comptés dans vos bilans.' : ''}`
          : deletionStake(acc),
        onConfirm: () => {
          // L'annulation remet le compte à sa place d'origine (voir deleteAccount).
          const r = deleteAccount(state(), input);
          if (!r.ok) {
            showCommandError(r);
            return;
          }
          commit(r.next);
          toast({ message: r.message, action: undoAction(r) });
        },
      });
    },

    /** Annule un changement de taux (tout le groupe Livret A / LDDS), avec « Rétablir ». */
    revertRate: (accountId: string, entryDate: string) => {
      const r = revertRateChange(state(), { accountId, entryDate });
      if (!r.ok) {
        showCommandError(r);
        return;
      }
      record(r, 'Rétablir');
    },

    /**
     * « Les taux ont changé » : taux réglementés et autres comptes datés en une fois, avec un
     * seul « Annuler » (qui rappelle aussi `onUndo`). Refus renvoyé, sinon `null`.
     */
    applyRates: (input: RateChangesInput, onUndo?: () => void): string | null => {
      const r = applyRateChanges(state(), input);
      if (!r.ok) return r.error;
      commit(r.next);
      toast({
        message: r.message,
        kind: 'success',
        action: {
          label: 'Annuler',
          onClick: () => {
            if (applyUndo(r)) onUndo?.();
          },
        },
      });
      return null;
    },

    /** « Taux inchangé » (assurance vie) : noté sur les comptes, la clôture de l'année le voit aussi. */
    confirmRates: (accountIds: string[]) =>
      commit({ accounts: confirmRatesUnchanged(state().accounts, accountIds, localTodayISO()) }),
  };
};
