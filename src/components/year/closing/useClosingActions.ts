// Ce que font les boutons des étapes : naviguer, télécharger l'archive, confirmer, clôturer, rouvrir.
import {
  addClosingChecks,
  remainingSteps,
  setClosingCheck,
  setYearClosed,
  yearArchiveCsv,
  CLOSING_CHECKS,
  type YearClosingAction,
} from '../../../lib/yearClosing';
import { applyTaxScale, findFiscalReview } from '../../../lib/finance';
import { downloadCsv, downloadJSON } from '../../../services/fileDownload';
import type { View } from '../../../navigation';
import type { FiscalConfig, GlobalAppData } from '../../../types';
import { revealElementById } from '../../revealElement';
import { closeYearWarning } from './closingSteps';
import type { ClosingForm } from './useYearClosingForm';

export const useClosingActions = (
  form: ClosingForm,
  {
    data,
    onPatchConfig,
    onUpdateFiscalConfig,
    onNavigate,
    getArchiveData,
    confirm,
  }: {
    data: GlobalAppData;
    onPatchConfig: (patch: Partial<GlobalAppData['config']>) => void;
    onUpdateFiscalConfig: (update: (prev: FiscalConfig) => FiscalConfig) => void;
    onNavigate: (view: View) => void;
    getArchiveData: () => GlobalAppData;
    confirm: (title: string, message: string, onConfirm: () => void, danger?: boolean, confirmLabel?: string) => void;
  },
) => {
  const { year, today, now, closing, closings, close } = form;
  const leave = (view: View) => {
    close();
    onNavigate(view);
  };
  const run = (a: YearClosingAction) => {
    form.forgetAnchor();
    switch (a.type) {
      case 'navigate':
        leave(a.view);
        break;
      // L'aide est en bas de l'écran « Dons et impôts » : on l'amène à l'écran.
      case 'show-tax-return':
        leave('donations');
        revealElementById('tax-return');
        break;
      case 'open-review':
        // « Votre année » (Analyses › Évolution) s'ouvre sur l'année, comme depuis sa notification.
        if (!closings?.[String(year)]?.checked?.includes(CLOSING_CHECKS.review))
          onPatchConfig({ yearClosings: setClosingCheck(closings, year, CLOSING_CHECKS.review) });
        window.history.replaceState(window.history.state, '', `${window.location.pathname}?year=${year}`);
        window.dispatchEvent(new CustomEvent('pecule:open-year', { detail: year }));
        leave('history');
        break;
      case 'download-json':
        downloadJSON(`pecule-archive-${year}.json`, getArchiveData());
        onPatchConfig({
          yearClosings: addClosingChecks(closings, year, [CLOSING_CHECKS.archiveJson]),
          lastExportAt: today,
        });
        break;
      case 'download-csv': {
        const csv = yearArchiveCsv(data, year);
        downloadCsv(csv.fileName, csv.rows);
        onPatchConfig({ yearClosings: addClosingChecks(closings, year, [CLOSING_CHECKS.archiveCsv]) });
        break;
      }
      // Le taux servi se saisit dans la feuille (« Taux inchangé » remplit le champ).
      case 'confirm-rate':
        break;
      case 'apply-tax-scale':
        onUpdateFiscalConfig(prev => {
          const scale = findFiscalReview(prev, now).newScale;
          return scale ? applyTaxScale(prev, scale, now) : prev;
        });
        break;
      case 'confirm-fiscal-params':
        onUpdateFiscalConfig(prev => ({ ...prev, paramsReviewedYear: Math.max(prev.paramsReviewedYear ?? 0, a.year) }));
        break;
      case 'close': {
        const closeYear = () => onPatchConfig({ yearClosings: setYearClosed(form.latestClosings(), year, today) });
        const left = remainingSteps(closing);
        const said = closeYearWarning(left, form.pending.somethingToSave);
        if (!said) {
          closeYear();
          break;
        }
        confirm(`Clôturer l'année ${year} ?`, said, closeYear, false, `Clôturer ${year}`);
        break;
      }
      case 'reopen':
        onPatchConfig({ yearClosings: setYearClosed(closings, year, null) });
        break;
    }
  };
  return run;
};
