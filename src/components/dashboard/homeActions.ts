// Les gestes de l'Accueil : ce que l'écran sait faire, et ce que déclenche chaque bouton de « À faire ».
import type { HomeCapabilities, HomeAction } from '../../lib/home';
import type { SavingsAccount } from '../../types';
import type { useHomeChoices } from './useHomeChoices';
import { findFiscalReview, applyTaxScale } from '../../lib/finance';
import { revealElementById } from '../revealElement';
import { requestPaySheet } from '../pilot/paySheetRequest';
import type { RoutineStepKey } from '../../lib/monthRoutine';
import type { HomeActions } from './homeProps';

/** Un bouton n'est proposé que si son geste existe. */
export const homeCapabilities = (actions: HomeActions): HomeCapabilities => ({
  navigate: !!actions.navigate,
  recordRecurring: !!actions.recordRecurring,
  deleteAccount: !!actions.deleteAccount,
  updateFiscalConfig: !!actions.updateFiscalConfig,
  updateAccounts: !!actions.confirmRates,
  openSettings: !!actions.openSettings,
  acceptPayRaise: !!actions.acceptPayRaise,
  dismissPayRaise: !!actions.dismissPayRaise,
  exportData: !!actions.exportNow,
  plannedWithdrawals: !!actions.recordPlannedWithdrawal && !!actions.deletePlannedWithdrawal,
  rateChanges: !!actions.openRateChanges,
});

/** Ce dont un bouton a besoin en plus des gestes de l'app : les choix gardés sur l'appareil, l'éditeur de taux. */
export interface HomeActionContext {
  actions: HomeActions;
  accounts: SavingsAccount[];
  choices: Pick<ReturnType<typeof useHomeChoices>, 'skipRecurring' | 'dismissRateRevision' | 'markTaxReturnFiled'>;
  toggleRatesEditor: () => void;
  openStep: (step: RoutineStepKey) => void;
}

/** Bouton d'une tâche touché. */
export const runHomeAction = (
  a: HomeAction,
  { actions, accounts, choices, toggleRatesEditor, openStep }: HomeActionContext,
): void => {
  switch (a.type) {
    case 'navigate':
      actions.navigate?.(a.view);
      break;
    case 'record-recurring':
      actions.recordRecurring?.(a.due.recurring, a.due.dueDate);
      break;
    case 'skip-recurring':
      choices.skipRecurring(a.recurringId);
      break;
    case 'toggle-rates-editor':
      toggleRatesEditor();
      break;
    case 'dismiss-rate-reminder':
      choices.dismissRateRevision(a.revisionKey);
      break;
    case 'delete-account': {
      const acc = accounts.find(x => x.id === a.accountId);
      if (acc) actions.deleteAccount?.(acc);
      break;
    }
    case 'apply-tax-scale':
      actions.updateFiscalConfig?.(prev => {
        const scale = findFiscalReview(prev).newScale;
        return scale ? applyTaxScale(prev, scale) : prev;
      });
      break;
    case 'confirm-fiscal-params':
      actions.updateFiscalConfig?.(prev => ({
        ...prev,
        paramsReviewedYear: Math.max(prev.paramsReviewedYear ?? 0, a.year),
      }));
      break;
    case 'open-settings':
      actions.openSettings?.();
      break;
    // Carte « Sauvegardes et données » : la sauvegarde de secours y propose de retaper le code.
    case 'check-backup-code':
      actions.openSettings?.('data');
      break;
    // L'aide est en bas de l'écran « Dons et impôts » : on l'amène à l'écran.
    case 'show-tax-return':
      actions.navigate?.('donations');
      revealElementById('tax-return');
      break;
    case 'mark-tax-return-filed':
      choices.markTaxReturnFiled(a.incomeYear);
      actions.markTaxReturnFiled?.(a.incomeYear);
      break;
    case 'accept-pay-raise':
      actions.acceptPayRaise?.();
      break;
    case 'dismiss-pay-raise':
      actions.dismissPayRaise?.();
      break;
    // Noté sur les comptes (fichier, tous les appareils) : la clôture de l'année le voit aussi.
    case 'confirm-av-rates':
      actions.confirmRates?.(a.accountIds);
      break;
    case 'export':
      actions.exportNow?.();
      break;
    // La clôture est en tête de l'Historique : on l'amène à l'écran.
    case 'open-year-closing':
      if (actions.openYearClosing) actions.openYearClosing();
      else {
        actions.navigate?.('history');
        revealElementById('year-closing');
      }
      break;
    case 'record-planned-withdrawal':
      actions.recordPlannedWithdrawal?.(a.id);
      break;
    case 'delete-planned-withdrawal':
      actions.deletePlannedWithdrawal?.(a.id);
      break;
    case 'open-rate-changes':
      actions.openRateChanges?.();
      break;
    case 'show-withholding':
      actions.navigate?.('donations');
      revealElementById('withholding');
      break;
    case 'routine-step':
      openStep(a.step);
      break;
    case 'open-url':
      window.open(a.url, '_blank', 'noopener,noreferrer');
      break;
  }
};

/** Rituel « J'ai reçu ma paie » : il vit dans la carte « Ma paie » du Pilotage, qui s'ouvre. */
export const paySheetOpener = (actions: HomeActions): (() => void) | undefined => {
  const { navigate } = actions;
  if (!navigate) return undefined;
  return () => {
    requestPaySheet();
    navigate('pilot');
  };
};

/**
 * Étape touchée dans la routine du mois. Paie pas encore déclarée : le rituel. Déclarée : le bilan resté sur
 * l'Accueil, sinon les virements qui restent, dans la carte « Ma paie » du Pilotage.
 */
export const openRoutineStep = (
  step: RoutineStepKey,
  {
    actions,
    payDeclared,
    showPayReview,
    openReview,
  }: { actions: HomeActions; payDeclared: boolean; showPayReview: boolean; openReview: () => void },
): void => {
  if (step === 'payslip') actions.navigate?.('payslips');
  else if (step === 'balances') actions.navigate?.('update');
  else if (!payDeclared) paySheetOpener(actions)?.();
  else if (showPayReview) {
    openReview();
    revealElementById('pay-review');
  } else {
    actions.navigate?.('pilot');
    revealElementById('pay-checklist');
  }
};
