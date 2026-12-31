// Actions des écrans sur les données : confirmation, toast, annulation, écriture. Tout ce qui
// change les soldes passe par les commandes de src/lib/commands (pures et testées : elles
// appliquent elles-mêmes les règles du capital des parents et préparent l'annulation exacte).
// Ici et dans src/app/actions, seulement l'interface autour, un fichier par domaine.
//
// Les actions ont une identité stable (elles lisent l'état le plus récent dans une réf) : les
// écrans mémoïsés ne sont pas re-rendus quand seul App change.
import { useMemo, useRef } from 'react';
import type { AppDoc } from '../types';
import { clockDate } from '../lib/clock';
import { isUndoError, type CommandOk, type CommandPatch, type CommandState } from '../lib/commands';
import { accountsActions } from './actions/accounts';
import type { ActionContext, Setters } from './actions/context';
import { movementsActions } from './actions/movements';
import { needsActions } from './actions/needs';
import { parentalActions } from './actions/parental';
import { payActions } from './actions/pay';
import { settingsActions } from './actions/settings';
import { yearActions } from './actions/year';
import type { AddToast, DialogApi } from './UiProviders';

export const useAccountActions = (doc: AppDoc, setters: Setters, addToast: AddToast, dialog: DialogApi) => {
  // État le plus récent : une confirmation ou une annulation (toast) s'applique à l'état du
  // moment, pas à celui du rendu qui l'a créée.
  const docRef = useRef(doc);
  docRef.current = doc;
  const commandStateRef = useRef<CommandState>(doc);
  commandStateRef.current = {
    accounts: doc.accounts,
    closedAccounts: doc.closedAccounts,
    parentalRestitution: doc.parentalRestitution,
    pays: doc.pays,
  };
  const deps = useRef({ setters, addToast, dialog });
  deps.current = { setters, addToast, dialog };

  return useMemo(() => {
    const s = () => deps.current.setters;
    const toast: AddToast = t => deps.current.addToast(t);
    const commit = (patch: CommandPatch) => {
      commandStateRef.current = { ...commandStateRef.current, ...patch };
      if (patch.accounts) s().setAccounts(patch.accounts);
      if ('closedAccounts' in patch) s().setClosedAccounts(patch.closedAccounts);
      if ('parentalRestitution' in patch) s().setParentalRestitution(patch.parentalRestitution);
      if ('pays' in patch) s().setPays(patch.pays ?? []);
    };
    const applyUndo = (r: CommandOk): boolean => {
      const patch = r.undo(commandStateRef.current);
      if (isUndoError(patch)) {
        if (patch.code !== 'not-found') toast({ message: patch.error, kind: 'error' });
        return false;
      }
      commit(patch);
      return true;
    };
    const undoAction: ActionContext['undoAction'] = (r, label = 'Annuler') => ({
      label,
      onClick: () => {
        applyUndo(r);
      },
    });
    const ctx: ActionContext = {
      doc: () => docRef.current,
      state: () => commandStateRef.current,
      s,
      toast,
      dialog: () => deps.current.dialog,
      now: () => clockDate().toISOString(),
      commit,
      record: (r, undoLabel) => {
        commit(r.next);
        toast({ message: r.message, kind: 'success', action: undoAction(r, undoLabel) });
      },
      applyUndo,
      undoAction,
      showCommandError: e => {
        if (e.code !== 'not-found') toast({ message: e.error, kind: 'error' });
      },
    };
    return {
      commit,
      ...movementsActions(ctx),
      ...needsActions(ctx),
      ...payActions(ctx),
      ...accountsActions(ctx),
      ...parentalActions(ctx),
      ...yearActions(ctx),
      ...settingsActions(ctx),
    };
  }, []);
};

export type AccountActions = ReturnType<typeof useAccountActions>;
