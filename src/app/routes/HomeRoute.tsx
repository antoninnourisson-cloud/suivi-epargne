// Accueil : la veille fiscale en bref, puis l'écran.
import { FiscalWatchSlot } from './FiscalWatchSlot';
import { Dashboard, Lazy, AskPeculeEntry } from '../screens';
import type { RouteProps } from './context';

export const HomeRoute = ({ ctx }: RouteProps) => {
  const { data, derived, actions, raise, setView, openSettings } = ctx;
  return (
    <>
      {ctx.genericWatch.proposals.length > 0 && (
        <div className="mb-6">
          <FiscalWatchSlot ctx={ctx} compact />
        </div>
      )}
      <Dashboard
        doc={data.doc}
        derived={derived}
        payRaise={raise.payRaise}
        rateChanges={ctx.rateChanges}
        actions={{
          // Depuis l'Accueil, le seul lien vers les Paramètres est « Importer mon avis » (LEP) :
          // il ouvre directement la carte de l'avis d'imposition.
          navigate: v => (v === 'settings' ? openSettings('tax-notice') : setView(v)),
          addAccount: ctx.openNewAccount,
          openSettings: section => openSettings(section ?? 'fiscal'),
          openRateChanges: ctx.openRates,
          openYearClosing: ctx.openClosing,
          deleteAccount: actions.deleteAccount,
          recordRecurring: actions.recordRecurring,
          updateFiscalConfig: data.setFiscalConfig,
          confirmRates: actions.confirmRates,
          applyRates: actions.applyRates,
          acceptPayRaise: raise.accept,
          dismissPayRaise: raise.dismiss,
          exportNow: actions.exportNow,
          setEmergencyMonths: m => data.patchConfig({ emergencyMonths: m }),
          setRespite: actions.setRespite,
          markTaxReturnFiled: y => data.patchConfig({ taxReturnFiledYear: y }),
          markMilestonesSeen: actions.markMilestonesSeen,
          validatePayReview: actions.validatePayReview,
          recordPlannedWithdrawal: actions.recordPlannedWithdrawal,
          deletePlannedWithdrawal: actions.deletePlannedWithdrawal,
        }}
        askSlot={
          <Lazy>
            <AskPeculeEntry
              data={derived.fullData}
              geminiApiKey={data.geminiApiKey}
              taxEstimate={derived.taxEstimate}
              monthPlan={derived.monthPlan}
              onOpenSettings={openSettings}
            />
          </Lazy>
        }
      />
    </>
  );
};
