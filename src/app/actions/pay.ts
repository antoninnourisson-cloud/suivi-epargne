// Paie (lib/commands/pay) : liste « Où le placer », rituel « J'ai reçu ma paie », fiches de paie.
import { openPay, liveDone, payMovements, payForPayslipPeriod, payslipPeriodOf } from '../../lib/payRecords';
import type { PayChecklistLine, PayslipRecord } from '../../types';
import { computeMonthlyPay } from '../../lib/finance';
import {
  recordPay,
  uncheckPayLine,
  updatePay,
  type RecordPayInput,
  type UpdatePayInput,
  deletePay,
} from '../../lib/commands';
import { localTodayISO } from '../../lib/dates';
import { savingsMonthOfPay } from '../../lib/payCalendar';
import { plainEUR, elideDe, formatMonth, formatPeriod } from '../../lib/format';
import { recommendPayDistribution, payBalanceBefore, balanceForAmount, receivedTotal } from '../../lib/payDistribution';
import type { ActionContext } from './context';

export const payActions = ({
  doc,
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
  // Paie ouverte (mois d'épargne en cours), lue sur les paies les plus récentes.
  const currentOpenPay = () => openPay({ ...doc(), pays: state().pays });

  return {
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
      const estimated = computeMonthlyPay(doc(), Number(window.start.slice(0, 4)));
      const r = recordPay(state(), {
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
      const r = uncheckPayLine(state(), { payId: pay.id, key: line.key });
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
      if (!pay || Object.keys(liveDone(pay.done, state().accounts)).length > 0) return;
      const r = updatePay(state(), { payId: pay.id, lines: [] });
      if (r.ok) commit(r.next);
    },

    /**
     * « J'ai reçu ma paie » enregistré : la paie, ses lignes faites et tous les versements
     * en une fois, avec un seul « Annuler ». Renvoie le refus (affiché dans la feuille), sinon `null`.
     */
    recordPay: (input: RecordPayInput): string | null => {
      const r = recordPay(state(), {
        ...input,
        ...(input.transferDate === localTodayISO() ? { tickedAt: now() } : {}),
      });
      if (!r.ok) return r.error;
      record(r);
      return null;
    },

    /** « Modifier la paie » : montant, date, mois d'épargne, à placer. Refus renvoyé, sinon `null`. */
    updatePay: (input: UpdatePayInput): string | null => {
      const r = updatePay(state(), input);
      if (!r.ok) return r.error;
      record(r);
      return null;
    },

    /**
     * « Supprimer cette paie » : si elle a créé des versements (toujours présents), la fenêtre
     * demande s'il faut les supprimer aussi. Une seule annulation remet tout.
     */
    deletePay: (payId: string) => {
      const pay = (state().pays ?? []).find(p => p.id === payId);
      if (!pay) return;
      const run = (withMovements: boolean) => {
        const r = deletePay(state(), { payId, withMovements });
        if (!r.ok) {
          showCommandError(r);
          return;
        }
        commit(r.next);
        toast({ message: r.message, action: undoAction(r) });
      };
      const count = payMovements(pay, state().accounts).length;
      if (count === 0) {
        dialog().open({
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
      dialog().open({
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
    attachPayslip: (slip: PayslipRecord) => {
      if (slip.addsToPeriod) return;
      const pay = payForPayslipPeriod(state().pays, slip.extracted.period);
      if (!pay) return;
      const linked = updatePay(state(), { payId: pay.id, payslipId: slip.id });
      if (linked.ok) commit(linked.next);
      const net = slip.extracted.netPaid;
      if (net === undefined || !Number.isFinite(net) || net < 0 || Math.abs(net - pay.amount) < 0.5) return;
      const month = savingsMonthOfPay(pay);
      dialog().open({
        kind: 'confirm',
        confirmLabel: `Ajuster à ${plainEUR(net)}`,
        title: 'Ajuster la paie reçue ?',
        message: `La paie enregistrée pour l'épargne ${elideDe(formatMonth(month))} est de ${plainEUR(pay.amount)} ; la fiche ${elideDe(formatMonth(payslipPeriodOf(month)))} indique un net payé de ${plainEUR(net)}.`,
        onConfirm: () => {
          const current = (state().pays ?? []).find(p => p.id === pay.id);
          if (!current) return;
          // Plan pas encore figé : il suit le nouveau montant (updatePay ne le remplace que si rien n'est fait).
          const plan =
            current.lines.length > 0
              ? recommendPayDistribution(doc(), {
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
          const r = updatePay(state(), {
            payId: pay.id,
            amount: net,
            ...(plan ? { lines: plan.lines, unplaced: plan.unplaced } : {}),
          });
          if (!r.ok) {
            showCommandError(r);
            return;
          }
          record(r);
        },
      });
    },

    // Bascule le Pilotage sur les chiffres EXACTS de cette fiche de paie (brut, charges,
    // impôt réellement prélevé...), à la place de la formule théorique. Le brut annuel est
    // extrapolé (mois × 12) ; le reste n'est pas recalculé : ce sont les montants de la fiche.
    applyPayslip: (p: PayslipRecord) => {
      if (p.extracted.grossAmount === undefined) return;
      const estimate = Math.round(p.extracted.grossAmount * 12);
      const { period } = p.extracted;
      dialog().open({
        kind: 'confirm',
        confirmLabel: 'Appliquer',
        title: 'Utiliser les chiffres réels de cette fiche',
        message: `Le Pilotage budgétaire affichera les montants exacts ${period ? `de la fiche ${elideDe(formatPeriod(period))}` : 'de cette fiche'} (brut, charges, impôt réellement prélevé…) à la place de la formule théorique. Le brut annuel sera aussi mis à jour (${plainEUR(estimate)}, extrapolé), à la place de ${plainEUR(doc().config.grossAnnual)} actuellement.`,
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
  };
};
