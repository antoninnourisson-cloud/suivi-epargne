// Feuilles qui s'ouvrent au-dessus de l'écran, depuis plusieurs endroits : taux, clôture de l'année, relevé, partage.
import type { PayRecord, BankFee } from '../../types';
import { useAddToast, useDialog } from '../UiProviders';
import {
  Lazy,
  RateChangesSheet,
  YearClosingSheet,
  StatementImport,
  StatementInsights,
  ShareTargetHost,
} from '../screens';
import { localTodayISO } from '../../lib/dates';
import { openSettingsSection } from '../../components/settings/sections';
import type { StatementImportProps } from '../../components/StatementImport';
import { requestPaySheet } from '../../components/pilot/paySheetRequest';
import type { StatementData } from '../../lib/statementImport';
import { matchBalances } from '../../lib/captures';
import { storeCapturedBalances } from '../../components/update/draft';
import type { FiscalProposal } from '../../lib/fiscalWatch';
import type { FiscalWatch } from '../../hooks/useFiscalWatch';
import type { RouteProps } from './context';

const NO_PAYS: PayRecord[] = [];
const NO_FEES: BankFee[] = [];

/** « Les taux ont changé » : depuis la tâche de l'Accueil, ou « Un taux a changé ? » (Actualiser). */
export const RatesSheet = ({
  ctx,
  proposals,
  fiscalWatch,
  onClose,
}: RouteProps & { proposals: FiscalProposal[]; fiscalWatch: FiscalWatch; onClose: () => void }) => {
  const addToast = useAddToast();
  const { rateChanges, actions } = ctx;
  const ignoreRates = () => {
    proposals.forEach(fiscalWatch.dismiss);
    addToast({
      message: proposals.length > 1 ? 'Nouveaux taux ignorés' : 'Nouveau taux ignoré',
      action: { label: 'Annuler', onClick: () => fiscalWatch.restore(proposals) },
    });
  };
  const applyRates = (input: Parameters<typeof actions.applyRates>[0]) => {
    const refused = actions.applyRates(input, () => fiscalWatch.restore(proposals));
    // Un taux corrigé ne correspond plus au relevé : la proposition est écartée (rétablie par « Annuler »).
    if (!refused) proposals.forEach(fiscalWatch.dismiss);
    return refused;
  };
  return (
    <Lazy>
      <RateChangesSheet
        accounts={ctx.data.doc.accounts}
        proposals={rateChanges}
        onApply={applyRates}
        onIgnore={rateChanges.length > 0 ? ignoreRates : undefined}
        onClose={onClose}
      />
    </Lazy>
  );
};

/** « Clôture de l'année » : depuis la tâche de l'Accueil, ou la carte de l'Historique. */
export const ClosingSheet = ({ ctx, onClose }: RouteProps & { onClose: () => void }) => {
  const { data, derived, actions, setView } = ctx;
  const dialog = useDialog();
  const year = Number(localTodayISO().slice(0, 4));
  return (
    <Lazy>
      <YearClosingSheet
        key={year}
        year={year - 1}
        data={derived.fullData}
        geminiApiKey={data.geminiApiKey}
        onRecord={actions.recordYearClosing}
        onPatchConfig={data.patchConfig}
        onUpdateFiscalConfig={data.setFiscalConfig}
        onNavigate={v => {
          if (v === 'settings') openSettingsSection('fiscal');
          setView(v);
        }}
        getArchiveData={data.currentData}
        confirm={dialog.confirm}
        onClose={onClose}
      />
    </Lazy>
  );
};

/** Ce que Pécule repère dans un relevé lu : frais, abonnements, paie reçue. */
const useStatementInsights = ({ data, derived, setView }: RouteProps['ctx']): StatementImportProps['insights'] => {
  const { doc } = data;
  return (read, { after, setAfter, onApplied }) => (
    <Lazy>
      <StatementInsights
        data={read}
        subscriptions={doc.subscriptions}
        expenses={doc.expenses}
        pays={doc.pays ?? NO_PAYS}
        bankFees={doc.bankFees ?? NO_FEES}
        expectedPay={derived.monthlyPay}
        paydayDay={doc.config.paydayDay}
        today={localTodayISO()}
        onUpdateSubscriptions={data.setSubscriptions}
        onUpdateBankFees={data.setBankFees}
        payChosen={after?.pay ?? null}
        onApplied={onApplied}
        onChoosePay={pay =>
          setAfter(
            pay && {
              pay,
              run: () => {
                requestPaySheet({ amount: pay.amount, receivedOn: pay.date });
                setView('pilot');
              },
            },
          )
        }
      />
    </Lazy>
  );
};

/** « Lire un relevé » (Actualiser, fiche d'un compte). */
export const StatementSheet = ({
  ctx,
  accountId,
  onClose,
}: RouteProps & { accountId?: string; onClose: () => void }) => {
  const { data, actions, openSettings } = ctx;
  const { doc } = data;
  const statementInsights = useStatementInsights(ctx);
  return (
    <Lazy>
      <StatementImport
        accounts={doc.accounts}
        geminiApiKey={data.geminiApiKey}
        preferredAccountId={accountId}
        onClose={onClose}
        onImport={actions.importStatement}
        onOpenKeys={() => openSettings('keys')}
        insights={statementInsights}
      />
    </Lazy>
  );
};

/** « Partager vers Pécule » : un relevé, une capture de soldes, une facture ou une fiche de paie. */
export const ShareSheet = ({
  ctx,
  shareMarker,
  shareReady,
  onShareDone,
  onCapture,
  onBill,
  onPayslip,
}: RouteProps & {
  shareMarker: string;
  shareReady: boolean;
  onShareDone: () => void;
  /** Soldes lus sur une capture : Actualiser est rouvert avec eux. */
  onCapture: () => void;
  onBill: (file: File) => void;
  onPayslip: (file: File) => void;
}) => {
  const { data, actions, setView, openSettings } = ctx;
  const { doc } = data;
  const addToast = useAddToast();
  const statementInsights = useStatementInsights(ctx);
  const fillBalances = (read: StatementData): string | null => {
    const { found, unknown } = matchBalances(read, doc.accounts);
    const names = storeCapturedBalances(doc.accounts, found, localTodayISO());
    if (names.length === 0)
      return unknown.length > 0
        ? `Aucun de vos comptes n'est reconnu (lu : ${unknown.join(', ')}).`
        : 'Aucun solde lisible sur cette image.';
    onCapture();
    setView('update');
    addToast({
      message: `Solde lu : ${names.join(', ')}. Relisez, puis « Tout enregistrer ».${unknown.length > 0 ? ` Pas reconnu : ${unknown.join(', ')}.` : ''}`,
      kind: 'success',
    });
    return null;
  };
  return (
    <Lazy>
      <ShareTargetHost
        marker={shareMarker}
        ready={shareReady}
        data={data}
        onImportStatement={actions.importStatement}
        insights={statementInsights}
        onBalances={fillBalances}
        onBill={file => {
          onBill(file);
          setView('subscriptions');
        }}
        onPayslip={file => {
          onPayslip(file);
          setView('payslips');
        }}
        onOpenKeys={() => openSettings('keys')}
        onDone={onShareDone}
      />
    </Lazy>
  );
};
