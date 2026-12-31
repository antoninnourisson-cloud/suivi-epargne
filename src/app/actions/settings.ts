// Réglages : départ du suivi, veille fiscale, copie téléchargée, motivation.
import { slashDay } from '../../lib/format';
import type { FiscalProposal } from '../../lib/fiscalWatch';
import { revertFiscal } from '../../lib/fiscalUndo';
import { localTodayISO } from '../../lib/dates';
import { validRespites } from '../../lib/motivation';
import { withPayReviewed } from '../../lib/payRecords';
import type { ActionContext } from './context';

export const settingsActions = ({ doc, state, s, toast, commit }: ActionContext) => {
  return {
    /** « Repartir de zéro » dans le Journal, annulable. */
    setTrackingStart: (date: string | undefined) => {
      const prev = doc().config.trackingStartDate;
      s().patchConfig({ trackingStartDate: date });
      toast({
        message: date ? `Suivi de l'épargne reparti du ${slashDay(date)}` : 'Point de départ retiré',
        kind: 'success',
        action: { label: 'Annuler', onClick: () => s().patchConfig({ trackingStartDate: prev }) },
      });
    },

    /** Proposition de la veille fiscale acceptée. */
    applyFiscalProposal: (p: FiscalProposal) => {
      const { fiscalConfig, accounts } = doc();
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
                  const back = revertFiscal(doc().fiscalConfig, fiscalConfig, next.fiscal);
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

    /** Copie téléchargée : le rappel trimestriel repart de ce jour. */
    exportNow: () => {
      s().exportData();
      s().patchConfig({ lastExportAt: localTodayISO() });
    },

    // Motivation : jalons déjà montrés et points de paie validés (synchronisés sur Drive).
    markMilestonesSeen: (ids: string[]) =>
      s().patchConfig({ milestonesSeen: [...new Set([...(doc().config.milestonesSeen ?? []), ...ids])] }),

    /** Mois de répit pris ou annulé (deux par an, lib/motivation). */
    setRespite: (key: string, on: boolean) => {
      const others = validRespites(doc().config.respiteMonths).filter(k => k !== key);
      s().patchConfig({ respiteMonths: on ? [...others, key].sort() : others });
    },

    // Les 24 derniers suffisent : un point de paie ne revient jamais sur une paie plus ancienne.
    // La paie du mois validé, si elle est déclarée, le note aussi (reviewedAt).
    validatePayReview: (key: string) => {
      s().patchConfig({
        payReviewsDone: [...(doc().config.payReviewsDone ?? []).filter(k => k !== key), key].slice(-24),
      });
      const pays = state().pays ?? [];
      const next = withPayReviewed(pays, key, localTodayISO());
      if (next !== pays) commit({ pays: next });
    },
  };
};
