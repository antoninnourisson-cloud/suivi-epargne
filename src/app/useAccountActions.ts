// Actions des écrans sur les données : confirmation, toast, annulation, écriture. Tout ce qui
// change les soldes passe par les commandes de src/lib/commands (pures et testées : elles
// appliquent elles-mêmes les règles du capital des parents et préparent l'annulation exacte).
// Ici, seulement l'interface autour.
//
// Les actions ont une identité stable (elles lisent l'état le plus récent dans une réf) : les
// écrans mémoïsés ne sont pas re-rendus quand seul App change.
import { useMemo, useRef } from 'react';
import type {
  AppDoc,
  PayChecklistLine,
  PayslipRecord,
  PlannedWithdrawal,
  PlannedWithdrawalLine,
  RecurringMovement,
  SavingsAccount,
} from '../types';
import type { PortfolioData } from '../hooks/usePortfolioData';
import { revertFiscal } from '../lib/fiscalUndo';
import type { FiscalProposal } from '../lib/fiscalWatch';
import type { CancellingGroup } from '../lib/accountOps';
import { isRestitutionMovement } from '../lib/accountOps';
import { localTodayISO, parseISODate } from '../lib/dates';
import { elideDe, formatEUR, formatMonth, frenchDay, plainEUR } from '../lib/format';
import { computeMonthlyPay } from '../lib/finance';
import {
  liveDone,
  openPay,
  payForPayslipPeriod,
  payMovements,
  payslipPeriodOf,
  withPayReviewed,
} from '../lib/payRecords';
import {
  balanceForAmount,
  payAccountOf,
  payBalanceBefore,
  receivedTotal,
  recommendPayDistribution,
} from '../lib/payDistribution';
import { clockDate } from '../lib/clock';
import { validRespites } from '../lib/motivation';
import { savingsMonthOfPay } from '../lib/payCalendar';
import {
  type AccountTouchedField,
  type BalanceUpdate,
  type CommandError,
  type CommandOk,
  type CommandPatch,
  type CommandState,
  type DepositsChange,
  isUndoError,
  saveAccount,
  deleteAccount,
  quickAdd,
  linkedTransfer,
  planMovementDeletion,
  deleteMovement,
  removeCancellingMovements,
  keepParentalMoney,
  recordRestitution,
  undoRestitution,
  revertRateChange,
  renameMovement,
  toggleMovementAdjustment,
  importStatement,
  type StatementImportItem,
  updateBalances,
  recordPay,
  uncheckPayLine,
  updatePay,
  deletePay,
  type RecordPayInput,
  type UpdatePayInput,
  recordNeedWithdrawal,
  applyRateChanges,
  type RateChangesInput,
  recordYearClosing,
  yearClosingSummary,
  type YearClosingInput,
  repairGaps,
} from '../lib/commands';
import { addClosingChecks, noInterestCheck, setClosingCheck } from '../lib/closingChecks';
import type { AddToast, DialogApi } from './UiProviders';

type Setters = Pick<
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

// Ce que la suppression d'un compte efface : son solde et ses mouvements (rangés dans le compte).
const deletionStake = (acc: SavingsAccount): string => {
  const n = acc.movements.length;
  const moves = n === 0 ? '' : n === 1 ? ' et 1 mouvement' : ` et ${n} mouvements`;
  return `${acc.name} : ${plainEUR(acc.totalAmount)}${moves} seront effacés de Pécule, bilans compris. Compte fermé à la banque ? Notez d'abord le virement ou le retrait qui l'a vidé : ses mois passés resteront dans vos bilans.`;
};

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
    const undoAction = (r: CommandOk, label = 'Annuler') => ({
      label,
      onClick: () => {
        applyUndo(r);
      },
    });
    // Compte ou mouvement disparu entre-temps : rien à signaler.
    const showCommandError = (e: CommandError) => {
      if (e.code !== 'not-found') toast({ message: e.error, kind: 'error' });
    };

    /** Ajout rapide ; renvoie l'id du mouvement créé. */
    const addMovement = (
      accountId: string,
      amount: number,
      type: 'IN' | 'OUT',
      label: string,
      date: string,
    ): string | undefined => {
      // Garde-fou dans la commande : un retrait ne peut pas entamer la part des parents.
      const r = quickAdd(commandStateRef.current, { accountId, amount, type, label, date });
      if (!r.ok) {
        showCommandError(r);
        return undefined;
      }
      commit(r.next);
      // « Annuler » comme pour toutes les autres opérations : une faute de frappe sur le
      // montant (affiché dans le message) se corrige sans aller chercher le mouvement.
      toast({ message: r.message, kind: 'success', action: undoAction(r) });
      return r.movementId;
    };

    // Retraits prévus (config) : retiré, ou remis à sa place après un « Annuler ».
    const removePlanned = (id: string) => {
      const list = (docRef.current.config.plannedWithdrawals ?? []).filter(p => p.id !== id);
      s().patchConfig({ plannedWithdrawals: list.length > 0 ? list : undefined });
    };
    const restorePlanned = (plan: PlannedWithdrawal) => {
      const list = docRef.current.config.plannedWithdrawals ?? [];
      if (!list.some(p => p.id === plan.id)) s().patchConfig({ plannedWithdrawals: [...list, plan] });
    };

    // Instant d'un geste : départage un solde noté et un virement coché le même jour (lib/lowPoint).
    const now = () => clockDate().toISOString();

    // Paie ouverte (mois d'épargne en cours), lue sur les paies les plus récentes.
    const currentOpenPay = () => openPay({ ...docRef.current, pays: commandStateRef.current.pays });

    return {
      commit,
      /** « Actualiser les soldes » : applique la commande sur l'état du moment, avec « Annuler » exact. */
      updateBalances: (updates: BalanceUpdate[]): string | null => {
        const notedAt = now();
        const r = updateBalances(commandStateRef.current, { updates: updates.map(u => ({ ...u, notedAt })) });
        if (!r.ok) return r.error;
        commit(r.next);
        toast({ message: r.message, kind: 'success', action: undoAction(r) });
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
        const r = linkedTransfer(commandStateRef.current, { sourceId, destId, amount, date });
        if (!r.ok) return r.code === 'not-found' ? "Le compte de départ ou d'arrivée est introuvable." : r.error;
        commit(r.next);
        toast({ message: r.message, kind: 'success', action: undoAction(r) });
        return null;
      },

      // --- « J'AI BESOIN D'ARGENT » (lib/needMoney, lib/commands/withdrawal) ---
      /**
       * Besoin d'aujourd'hui : chaque ligne virée sur le compte courant de la paie (sinon un
       * simple retrait), en une fois, avec un seul « Annuler ». Refus renvoyé, sinon `null`.
       */
      recordNeed: (lines: PlannedWithdrawalLine[], date: string): string | null => {
        const r = recordNeedWithdrawal(commandStateRef.current, {
          lines,
          date,
          destId: payAccountOf(docRef.current)?.id,
        });
        if (!r.ok) return r.error;
        commit(r.next);
        toast({ message: r.message, kind: 'success', action: undoAction(r) });
        return null;
      },
      /** Besoin futur : le retrait prévu attend son jour (tâche de l'Accueil). */
      planNeed: (plan: PlannedWithdrawal) => {
        s().patchConfig({ plannedWithdrawals: [...(docRef.current.config.plannedWithdrawals ?? []), plan] });
        toast({
          message: `Retrait prévu le ${frenchDay(parseISODate(plan.date))} : Pécule vous le rappellera sur l'Accueil`,
          kind: 'success',
          action: { label: 'Annuler', onClick: () => removePlanned(plan.id) },
        });
      },
      /** Tâche de l'Accueil : le retrait prévu enregistré aujourd'hui, la tâche retirée ; un seul « Annuler » remet tout. */
      recordPlannedWithdrawal: (id: string) => {
        const plan = (docRef.current.config.plannedWithdrawals ?? []).find(p => p.id === id);
        if (!plan) return;
        const r = recordNeedWithdrawal(commandStateRef.current, {
          lines: plan.lines,
          date: localTodayISO(),
          destId: payAccountOf(docRef.current)?.id,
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
        const plan = (docRef.current.config.plannedWithdrawals ?? []).find(p => p.id === id);
        if (!plan) return;
        removePlanned(id);
        toast({ message: 'Retrait prévu supprimé', action: { label: 'Annuler', onClick: () => restorePlanned(plan) } });
      },

      // --- PAIE (lib/commands/pay) ---
      /**
       * Coche une ligne de « Où le placer » : la paie du mois d'épargne en cours (créée au
       * besoin, reçue au début du mois d'épargne, au montant de la paie estimée) fige `lines`,
       * et une ligne d'épargne crée son versement, daté du jour et rattaché à la paie. Pas de
       * « Annuler » ici : c'est en décochant la ligne qu'on annule. false si c'est refusé.
       */
      checkPayLine: (
        lines: PayChecklistLine[],
        line: PayChecklistLine,
        amount: number,
        alreadyRecorded = false,
        unplaced?: number,
      ): boolean => {
        const { window, pay } = currentOpenPay();
        const estimated = computeMonthlyPay(docRef.current, Number(window.start.slice(0, 4)));
        const r = recordPay(commandStateRef.current, {
          pay: pay
            ? { id: pay.id }
            : {
                receivedOn: window.start,
                savingsMonth: window.key,
                amount: Number.isFinite(estimated) ? Math.max(0, estimated) : 0,
              },
          lines,
          unplaced,
          done: [{ key: line.key, amount, alreadyRecorded }],
          transferDate: localTodayISO(),
          tickedAt: now(),
        });
        if (!r.ok) {
          showCommandError(r);
          return false;
        }
        commit(r.next);
        if (r.movementIds.length > 0 || r.verifyCurrent) toast({ message: r.message, kind: 'success' });
        return true;
      },
      /** Décoche une ligne de la paie ouverte : son versement est annulé. */
      uncheckPayLine: (line: PayChecklistLine) => {
        const { pay } = currentOpenPay();
        if (!pay) return;
        const r = uncheckPayLine(commandStateRef.current, { payId: pay.id, key: line.key });
        if (!r.ok) {
          showCommandError(r);
          return;
        }
        commit(r.next);
        // Compte courant relu depuis : il n'a pas été ajusté, il faut le dire.
        if (r.verifyCurrent) toast({ message: r.message, kind: 'success' });
      },
      /** « Recalculer le plan » : défige la liste de la paie ouverte (seulement si rien n'est fait). */
      resetPayPlan: () => {
        const { pay } = currentOpenPay();
        if (!pay || Object.keys(liveDone(pay.done, commandStateRef.current.accounts)).length > 0) return;
        const r = updatePay(commandStateRef.current, { payId: pay.id, lines: [] });
        if (r.ok) commit(r.next);
      },
      /**
       * « J'ai reçu ma paie » enregistré : la paie, ses lignes faites et tous les versements
       * en une fois, avec un seul « Annuler ». Renvoie le refus (affiché dans la feuille), sinon `null`.
       */
      recordPay: (input: RecordPayInput): string | null => {
        const r = recordPay(commandStateRef.current, {
          ...input,
          ...(input.transferDate === localTodayISO() ? { tickedAt: now() } : {}),
        });
        if (!r.ok) return r.error;
        commit(r.next);
        toast({ message: r.message, kind: 'success', action: undoAction(r) });
        return null;
      },
      /** « Modifier la paie » : montant, date, mois d'épargne, à placer. Refus renvoyé, sinon `null`. */
      updatePay: (input: UpdatePayInput): string | null => {
        const r = updatePay(commandStateRef.current, input);
        if (!r.ok) return r.error;
        commit(r.next);
        toast({ message: r.message, kind: 'success', action: undoAction(r) });
        return null;
      },
      /**
       * « Supprimer cette paie » : si elle a créé des versements (toujours présents), la fenêtre
       * demande s'il faut les supprimer aussi. Une seule annulation remet tout.
       */
      deletePay: (payId: string) => {
        const pay = (commandStateRef.current.pays ?? []).find(p => p.id === payId);
        if (!pay) return;
        const run = (withMovements: boolean) => {
          const r = deletePay(commandStateRef.current, { payId, withMovements });
          if (!r.ok) {
            showCommandError(r);
            return;
          }
          commit(r.next);
          toast({ message: r.message, action: undoAction(r) });
        };
        const count = payMovements(pay, commandStateRef.current.accounts).length;
        if (count === 0) {
          deps.current.dialog.open({
            kind: 'confirm',
            danger: true,
            confirmLabel: 'Supprimer',
            title: 'Supprimer cette paie',
            message: 'La paie et ses coches seront supprimées.',
            onConfirm: () => run(false),
          });
          return;
        }
        const them = count === 1 ? 'le versement enregistré' : `les ${count} versements enregistrés`;
        deps.current.dialog.open({
          kind: 'confirm',
          danger: true,
          title: 'Supprimer cette paie',
          message: `Elle a créé ${count === 1 ? 'un versement' : `${count} versements`} sur vos comptes. Supprimer aussi ${them}, ou les garder comme versements ordinaires ?`,
          confirmLabel: count === 1 ? 'Supprimer aussi le versement' : 'Supprimer aussi les versements',
          onConfirm: () => run(true),
          alternative: {
            label: count === 1 ? 'Garder le versement' : 'Garder les versements',
            onClick: () => run(false),
          },
        });
      },

      /**
       * Fiche de paie enregistrée depuis l'écran Fiches de paie : elle se rattache à la paie
       * déclarée du même mois (payslipId) et, si son net payé diffère du montant reçu
       * enregistré, propose de l'ajuster (avec « Annuler »). Une fiche qui s'ajoute (deuxième
       * employeur, rappel) ne remplace pas celle de la paie.
       */
      attachPayslip: (record: PayslipRecord) => {
        if (record.addsToPeriod) return;
        const pay = payForPayslipPeriod(commandStateRef.current.pays, record.extracted.period);
        if (!pay) return;
        const linked = updatePay(commandStateRef.current, { payId: pay.id, payslipId: record.id });
        if (linked.ok) commit(linked.next);
        const net = record.extracted.netPaid;
        if (net === undefined || !Number.isFinite(net) || net < 0 || Math.abs(net - pay.amount) < 0.5) return;
        const month = savingsMonthOfPay(pay);
        deps.current.dialog.open({
          kind: 'confirm',
          confirmLabel: `Ajuster à ${plainEUR(net)}`,
          title: 'Ajuster la paie reçue ?',
          message: `La paie enregistrée pour l'épargne ${elideDe(formatMonth(month))} est de ${plainEUR(pay.amount)} ; la fiche ${elideDe(formatMonth(payslipPeriodOf(month)))} indique un net payé de ${plainEUR(net)}.`,
          onConfirm: () => {
            const current = (commandStateRef.current.pays ?? []).find(p => p.id === pay.id);
            if (!current) return;
            // Plan pas encore figé : il suit le nouveau montant (updatePay ne le remplace que si rien n'est fait).
            const plan =
              current.lines.length > 0
                ? recommendPayDistribution(docRef.current, {
                    amount: net,
                    bonus: current.bonus,
                    toSave: current.toSave,
                    kind: current.kind,
                    before: payBalanceBefore({
                      kind: current.kind,
                      balance: balanceForAmount(
                        current.balance,
                        receivedTotal(current),
                        receivedTotal({ ...current, amount: net }),
                      ),
                    }),
                    savingsMonth: savingsMonthOfPay(current),
                    receivedOn: current.receivedOn,
                  })
                : undefined;
            const r = updatePay(commandStateRef.current, {
              payId: pay.id,
              amount: net,
              ...(plan ? { lines: plan.lines, unplaced: plan.unplaced } : {}),
            });
            if (!r.ok) {
              showCommandError(r);
              return;
            }
            commit(r.next);
            toast({ message: r.message, kind: 'success', action: undoAction(r) });
          },
        });
      },

      recordRecurring: (r: RecurringMovement, date: string) => {
        addMovement(r.accountId, r.amount, r.type, r.label, date);
      },

      /** Enregistre un compte ; false si la commande le refuse (le formulaire reste ouvert). */
      saveAccount: (
        acc: SavingsAccount,
        meta?: { touched: ReadonlySet<AccountTouchedField>; rateEffectiveDate: string; depositsChange: DepositsChange },
      ): boolean => {
        const r = saveAccount(commandStateRef.current, {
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
        commit(r.next);
        toast({ message: r.message, kind: 'success', action: undoAction(r) });
        return true;
      },

      deleteAccount: (acc: SavingsAccount) => {
        const input = { accountId: acc.id, today: localTodayISO() };
        const plan = deleteAccount(commandStateRef.current, input);
        if (!plan.ok) {
          showCommandError(plan);
          return;
        }
        const isEmpty = acc.totalAmount === 0;
        deps.current.dialog.open({
          kind: 'confirm',
          danger: true,
          confirmLabel: 'Supprimer',
          title: `Supprimer « ${acc.name} »`,
          message: isEmpty
            ? `Ce compte est vide : il disparaît de vos écrans.${acc.movements.length > 0 ? ' Ses mouvements passés restent comptés dans vos bilans.' : ''}`
            : deletionStake(acc),
          onConfirm: () => {
            // L'annulation remet le compte à sa place d'origine (voir deleteAccount).
            const r = deleteAccount(commandStateRef.current, input);
            if (!r.ok) {
              showCommandError(r);
              return;
            }
            commit(r.next);
            toast({ message: r.message, action: undoAction(r) });
          },
        });
      },

      deleteMovement: (accountId: string, movementId: string) => {
        const plan = planMovementDeletion(
          commandStateRef.current.accounts,
          accountId,
          movementId,
          commandStateRef.current.closedAccounts,
        );
        if (!plan.ok) {
          showCommandError(plan);
          return;
        }
        const { movement, legs, isTransfer, isGroup, isCorrected, balance, depositsLost } = plan;
        deps.current.dialog.open({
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
            const r = deleteMovement(commandStateRef.current, { accountId, movementId });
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
        const m = commandStateRef.current.accounts
          .find(a => a.id === accountId)
          ?.movements.find(x => x.id === movementId);
        if (m && isRestitutionMovement(m)) return;
        deps.current.dialog.open({
          kind: 'prompt',
          title: 'Renommer le mouvement',
          defaultValue: currentLabel,
          confirmLabel: 'Renommer',
          onConfirm: newLabel => {
            if (newLabel) s().setAccounts(prev => renameMovement(prev, accountId, movementId, newLabel));
          },
        });
      },

      toggleAdjustment: (accountId: string, movementId: string) =>
        s().setAccounts(prev => toggleMovementAdjustment(prev, accountId, movementId)),

      /** Annule un changement de taux (tout le groupe Livret A / LDDS), avec « Rétablir ». */
      revertRate: (accountId: string, entryDate: string) => {
        const r = revertRateChange(commandStateRef.current, { accountId, entryDate });
        if (!r.ok) {
          showCommandError(r);
          return;
        }
        commit(r.next);
        toast({ message: r.message, kind: 'success', action: undoAction(r, 'Rétablir') });
      },

      removeCancelling: (groups: CancellingGroup[]) => {
        // Mouvements qui s'annulent : leur somme est nulle, les soldes ne bougent pas.
        const r = removeCancellingMovements(commandStateRef.current, groups);
        if (!r.ok) {
          showCommandError(r);
          return;
        }
        commit(r.next);
        toast({ message: r.message, kind: 'success', action: undoAction(r) });
      },

      // --- RESTITUTION DU CAPITAL PARENTAL (lib/commands/restitution) ---
      planRestitution: (date: string | undefined) =>
        s().setParentalRestitution(prev => ({ ...prev, plannedDate: date })),
      /** Vrai si la restitution est enregistrée ; sinon le message dit pourquoi, et l'écran garde la saisie. */
      restitute: (date: string): boolean => {
        const r = recordRestitution(commandStateRef.current, {
          date,
          today: localTodayISO(),
          fiscal: docRef.current.fiscalConfig,
        });
        if (!r.ok) {
          showCommandError(r);
          return false;
        }
        commit(r.next);
        toast({ message: r.message, kind: 'success', action: undoAction(r) });
        return true;
      },
      /** Vos parents vous laissent leur part (confirmé dans KeepParentalCard). */
      keepParentalMoney: () => {
        const r = keepParentalMoney(commandStateRef.current, {
          today: localTodayISO(),
          fiscal: docRef.current.fiscalConfig,
        });
        if (!r.ok) return showCommandError(r);
        commit(r.next);
        toast({ message: r.message, kind: 'success', action: undoAction(r) });
      },
      // Annulation après coup (confirmée dans RestitutionPanel) ; « Rétablir » la rejoue à l'identique.
      undoRestitution: () => {
        const r = undoRestitution(commandStateRef.current);
        // Rien à annuler (déjà fait sur un autre appareil) : silence. Un vrai refus dit pourquoi.
        if (!r.ok) return r.code === 'nothing-to-do' ? undefined : showCommandError(r);
        commit(r.next);
        toast({ message: r.message, kind: 'success', action: undoAction(r, 'Rétablir') });
      },

      /** « Repartir de zéro » dans le Journal, annulable. */
      setTrackingStart: (date: string | undefined) => {
        const prev = docRef.current.config.trackingStartDate;
        s().patchConfig({ trackingStartDate: date });
        toast({
          message: date
            ? `Suivi de l'épargne reparti du ${parseISODate(date).toLocaleDateString('fr-FR')}`
            : 'Point de départ retiré',
          kind: 'success',
          action: { label: 'Annuler', onClick: () => s().patchConfig({ trackingStartDate: prev }) },
        });
      },

      // Bascule le Pilotage sur les chiffres EXACTS de cette fiche de paie (brut, charges,
      // impôt réellement prélevé...), à la place de la formule théorique. Le brut annuel est
      // extrapolé (mois × 12) ; le reste n'est pas recalculé : ce sont les montants de la fiche.
      applyPayslip: (p: PayslipRecord) => {
        if (p.extracted.grossAmount === undefined) return;
        const estimate = Math.round(p.extracted.grossAmount * 12);
        deps.current.dialog.open({
          kind: 'confirm',
          confirmLabel: 'Appliquer',
          title: 'Utiliser les chiffres réels de cette fiche',
          message: `Le Pilotage budgétaire affichera les montants exacts de la fiche de ${p.extracted.period || 'cette fiche'} (brut, charges, impôt réellement prélevé…) à la place de la formule théorique. Le brut annuel sera aussi mis à jour (${plainEUR(estimate)}, extrapolé), à la place de ${plainEUR(docRef.current.config.grossAnnual)} actuellement.`,
          onConfirm: () => {
            s().patchConfig({ grossAnnual: estimate });
            s().setActivePayslipId(p.id);
            toast({ message: 'Pilotage basé sur votre fiche de paie réelle', kind: 'success' });
          },
        });
      },
      clearActivePayslip: () => {
        s().setActivePayslipId(undefined);
        toast({ message: "Retour à l'estimation théorique", kind: 'success' });
      },

      /**
       * « Clôture de l'année » : soldes, intérêts, relevés et taux servi en une commande, et
       * l'objectif de l'année qui commence (réglages), avec un seul « Annuler » pour le tout.
       * Refus renvoyé, sinon `null`.
       */
      recordYearClosing: (
        input: YearClosingInput,
        goal: { year: number; amount: number | null } | null,
      ): string | null => {
        const none = input.noInterest;
        const r =
          input.updates.length > 0 || input.rates.length > 0 ? recordYearClosing(commandStateRef.current, input) : null;
        if (r && !r.ok && !(r.code === 'nothing-to-do' && (goal || none))) return r.error;
        if (!r?.ok && !goal && !none) return 'Rien à enregistrer.';
        const goalsBefore = docRef.current.config.yearGoals;
        if (r?.ok) commit(r.next);
        // « La banque n'a rien crédité » : une réponse gardée, sans mouvement.
        if (none)
          s().patchConfig({
            yearClosings: addClosingChecks(
              docRef.current.config.yearClosings,
              none.year,
              none.accountIds.map(noInterestCheck),
            ),
          });
        if (goal) {
          const next = { ...(goalsBefore ?? {}) };
          if (goal.amount === null) delete next[String(goal.year)];
          else next[String(goal.year)] = goal.amount;
          s().patchConfig({ yearGoals: Object.keys(next).length > 0 ? next : undefined });
        }
        const goalMessage = goal
          ? goal.amount === null
            ? `Objectif ${goal.year} retiré`
            : `Objectif ${goal.year} : ${plainEUR(goal.amount)}`
          : null;
        const noneMessage = none ? yearClosingSummary({ updates: [], rates: [], noInterest: none }) : null;
        // Soldes déjà à jour, retapés à l'identique : rien n'a changé, rien à annuler.
        const changed = !!goal || !!none || (r?.ok && r.accountIds.length > 0);
        toast({
          message: [r?.ok ? r.message : null, noneMessage, goalMessage].filter(Boolean).join(' · '),
          kind: 'success',
          action: !changed
            ? undefined
            : {
                label: 'Annuler',
                onClick: () => {
                  if (r?.ok && !applyUndo(r)) return;
                  if (goal) s().patchConfig({ yearGoals: goalsBefore });
                  // Seules ces réponses sont retirées : ce qui a été coché depuis reste.
                  if (none)
                    s().patchConfig({
                      yearClosings: none.accountIds.reduce(
                        (all, id) => setClosingCheck(all, none.year, noInterestCheck(id), false),
                        docRef.current.config.yearClosings ?? {},
                      ),
                    });
                },
              },
        });
        return null;
      },

      /**
       * « Les taux ont changé » : taux réglementés et autres comptes datés en une fois, avec un
       * seul « Annuler » (qui rappelle aussi `onUndo`). Refus renvoyé, sinon `null`.
       */
      applyRates: (input: RateChangesInput, onUndo?: () => void): string | null => {
        const r = applyRateChanges(commandStateRef.current, input);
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

      /** « Vérifier mes données » : écarts corrigés sans changer un solde ; `false` si rien n'a été fait. */
      repairData: (keys: readonly string[]): boolean => {
        const r = repairGaps(commandStateRef.current, { keys });
        if (!r.ok) {
          showCommandError(r);
          return false;
        }
        commit(r.next);
        toast({ message: r.message, kind: 'success', action: undoAction(r) });
        return true;
      },

      /** Proposition de la veille fiscale acceptée. */
      applyFiscalProposal: (p: FiscalProposal) => {
        const { fiscalConfig, accounts } = docRef.current;
        const next = p.apply({ fiscal: fiscalConfig, accounts });
        s().setFiscalConfig(next.fiscal);
        if (next.accounts !== accounts) s().setAccounts(next.accounts);
        toast({
          message: `${p.label} mis à jour`,
          kind: 'success',
          // Une proposition ne touche que les réglages : les comptes suivent d'eux-mêmes, à l'aller comme au retour.
          ...(next.accounts === accounts
            ? {
                action: {
                  label: 'Annuler',
                  onClick: () => {
                    const back = revertFiscal(docRef.current.fiscalConfig, fiscalConfig, next.fiscal);
                    if (back) s().setFiscalConfig(back);
                    else
                      toast({
                        message: 'Annulation impossible : ce réglage a changé depuis. Corrigez-le dans Paramètres.',
                        kind: 'error',
                      });
                  },
                },
              }
            : {}),
        });
      },

      /**
       * « Lire un relevé » validé : soldes et opérations enregistrés en une fois, avec
       * « Annuler ». Renvoie le refus de la commande (affiché dans la fenêtre), sinon `null`.
       */
      importStatement: (items: StatementImportItem[]): string | null => {
        const r = importStatement(commandStateRef.current, { items });
        if (!r.ok) return r.code === 'not-found' ? null : r.error;
        commit(r.next);
        toast({ message: r.message, kind: 'success', action: undoAction(r) });
        return null;
      },

      /** Copie téléchargée : le rappel trimestriel repart de ce jour. */
      exportNow: () => {
        s().exportData();
        s().patchConfig({ lastExportAt: localTodayISO() });
      },

      // Motivation : jalons déjà montrés et points de paie validés (synchronisés sur Drive).
      markMilestonesSeen: (ids: string[]) =>
        s().patchConfig({ milestonesSeen: [...new Set([...(docRef.current.config.milestonesSeen ?? []), ...ids])] }),
      /** Mois de répit pris ou annulé (deux par an, lib/motivation). */
      setRespite: (key: string, on: boolean) => {
        const others = validRespites(docRef.current.config.respiteMonths).filter(k => k !== key);
        s().patchConfig({ respiteMonths: on ? [...others, key].sort() : others });
      },
      // Les 24 derniers suffisent : un point de paie ne revient jamais sur une paie plus ancienne.
      // La paie du mois validé, si elle est déclarée, le note aussi (reviewedAt).
      validatePayReview: (key: string) => {
        s().patchConfig({
          payReviewsDone: [...(docRef.current.config.payReviewsDone ?? []).filter(k => k !== key), key].slice(-24),
        });
        const pays = commandStateRef.current.pays ?? [];
        const next = withPayReviewed(pays, key, localTodayISO());
        if (next !== pays) commit({ pays: next });
      },
    };
  }, []);
};

export type AccountActions = ReturnType<typeof useAccountActions>;
