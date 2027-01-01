// Paramètres : chaque carte lourde est chargée à part.
import { useDialog } from '../UiProviders';
import {
  Settings,
  Lazy,
  DataCheckPanel,
  DriveBackupsPanel,
  CloudBackupPanel,
  SetAsideVersionsPanel,
  TrustedPagePanel,
  TaxNoticePanel,
  ServerSecurityPanel,
  MotivationSettings,
} from '../screens';
import { FiscalWatchSlot } from './FiscalWatchSlot';
import { withTaxNoticeBalance } from '../../lib/taxNoticeBalance';
import { requestPaySettings, PAY_SETTINGS_INCOME_ID } from '../../components/pilot/paySettingsRequest';
import { revealElementById } from '../../components/revealElement';
import { TOUR_STEPS } from '../../lib/guidedTour';
import type { RouteProps } from './context';

export const SettingsRoute = ({ ctx }: RouteProps) => {
  const { data, derived, actions, setView, onSignedOutEverywhere, onRequestLogout } = ctx;
  const { doc } = data;
  const c = doc.config;
  const dialog = useDialog();
  return (
    <Settings
      payslips={doc.payslips}
      notificationPrefs={c.notificationPrefs}
      onChangeNotificationPrefs={p => data.patchConfig({ notificationPrefs: p })}
      hasParental={derived.hasParental}
      config={doc.fiscalConfig}
      workBenefits={doc.workBenefits}
      geminiApiKey={data.geminiApiKey}
      pickerApiKey={c.pickerApiKey ?? ''}
      onExport={actions.exportNow}
      onImport={data.importData}
      onUndoImport={data.recoverSetAside}
      backupSlot={
        <Lazy>
          <DataCheckPanel doc={doc} onRepair={actions.repairData} onOpen={setView} />
          <DriveBackupsPanel
            getData={data.currentData}
            list={data.listDriveBackups}
            restore={data.restoreDriveBackup}
            undo={data.recoverSetAside}
            confirm={(t, m, ok, label) => dialog.confirm(t, m, ok, true, label)}
          />
          <CloudBackupPanel
            getData={data.currentData}
            onImport={data.importData}
            undo={data.recoverSetAside}
            confirm={dialog.confirm}
          />
          <SetAsideVersionsPanel
            list={data.listSetAsideVersions}
            recover={data.recoverSetAside}
            clear={data.clearSetAsideVersions}
            confirm={dialog.confirm}
          />
          <TrustedPagePanel accounts={doc.accounts} subscriptions={doc.subscriptions} />
        </Lazy>
      }
      fiscalWatchSlot={<FiscalWatchSlot ctx={ctx} />}
      taxNoticeSlot={
        <Lazy>
          <TaxNoticePanel
            geminiApiKey={data.geminiApiKey}
            rfrByYear={c.rfrByYear || {}}
            householdParts={doc.fiscalConfig.lepHouseholdParts}
            onSave={(y, v) => data.patchConfig({ rfrByYear: { ...(c.rfrByYear || {}), [String(y)]: v } })}
            balances={c.taxNoticeBalances}
            onSaveBalance={(y, b) =>
              data.patchConfig({ taxNoticeBalances: withTaxNoticeBalance(c.taxNoticeBalances, y, b) })
            }
            onSetParts={parts => data.setFiscalConfig(prev => ({ ...prev, lepHouseholdParts: parts }))}
          />
        </Lazy>
      }
      securitySlot={
        <Lazy>
          <ServerSecurityPanel
            discreet={!!c.discreetNotifications}
            onToggleDiscreet={v => data.patchConfig({ discreetNotifications: v || undefined })}
            confirm={dialog.confirm}
            onSignedOutEverywhere={onSignedOutEverywhere}
          />
        </Lazy>
      }
      motivationSlot={
        <Lazy>
          <MotivationSettings
            gamification={c.gamification}
            goodMonthThreshold={c.goodMonthThreshold}
            onChange={patch => data.patchConfig(patch)}
          />
        </Lazy>
      }
      paydayDay={c.paydayDay}
      // « Modifier : Pilotage › Paie habituelle » : Ce mois › Réglages de la paie › Paie habituelle, ouvert.
      onOpenPayday={() => {
        requestPaySettings();
        setView('pilot');
        revealElementById(PAY_SETTINGS_INCOME_ID);
      }}
      // Champ par champ, à partir de l'état le plus récent : une saisie ne défait jamais ce
      // qui a changé entre-temps (veille fiscale, avis, import).
      onUpdateFiscal={update => data.setFiscalConfig(update)}
      onUpdateBenefits={data.updateWorkBenefits}
      onSaveGeminiKey={data.setGeminiApiKey}
      onSavePickerKey={key => data.patchConfig({ pickerApiKey: key })}
      onRequestLogout={() => onRequestLogout(true)}
      onReplayTour={
        doc.accounts.length === 0
          ? undefined
          : () => {
              data.patchConfig({ guidedTour: { step: 0 } });
              setView(TOUR_STEPS[0]?.view ?? 'accounts');
            }
      }
    />
  );
};
