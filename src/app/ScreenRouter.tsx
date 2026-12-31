// L'endroit courant (un seul écran, un seul onglet monté à la fois), chargé à la demande.
// Comptes, Pilotage, Analyses et Impôts ont des onglets (ScreenFrame) : les anciens écrans y
// sont rendus tels quels, leur en-tête devenu un titre de section. Composant mémoïsé : il ne
// se re-rend que si le document, l'endroit ou ce qui en dérive change, jamais pour un toast,
// une fenêtre, une bannière ou l'indicateur de sauvegarde (voir les props stables d'App).
import { memo, Suspense, useCallback, useMemo, useState } from 'react';
import type { PortfolioData } from '../hooks/usePortfolioData';
import { payChecklistOf } from '../lib/payRecords';
import { withSavedPayslip } from '../components/payslips/usePayslipImport';
import type { PayRitualProps } from '../components/pilot/PayReceivedSheet';
import type { FiscalWatch } from '../hooks/useFiscalWatch';
import type { BankFee, PayRecord, SavingsAccount, Wish } from '../types';
import type { NeedPrefill } from '../components/need/NeedMoneySheet';
import { isView, SCREEN_LABELS, tabsOf, type Place, type ScreenTab, type View } from '../navigation';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { openSettingsSection } from '../components/settings/sections';
import { PAY_SETTINGS_INCOME_ID, requestPaySettings } from '../components/pilot/paySettingsRequest';
import { revealElementById } from '../components/revealElement';
import {
  AccountUpdate,
  AccountsView,
  AdvancesCard,
  Agenda,
  AskPeculeEntry,
  AssistantPilot,
  CloudBackupPanel,
  Dashboard,
  Donations,
  DriveBackupsPanel,
  FiscalCalendar,
  FiscalWatchCard,
  History,
  Journal,
  Lazy,
  LoanCard,
  LowPointCard,
  MotivationSettings,
  ParentalShare,
  Payslips,
  RateChangesSheet,
  ServerSecurityPanel,
  DataCheckPanel,
  SetAsideVersionsPanel,
  Settings,
  ShareTargetHost,
  Simulator,
  SoloPlanCard,
  StatementImport,
  Subscriptions,
  SalaryPowerCard,
  JobOffersCard,
  TaxNoticePanel,
  TaxReturnHelper,
  TrustedPagePanel,
  WithholdingCard,
  TransferManager,
  ViewLoader,
  Wishes,
  Yield,
  YearClosingCard,
  YearClosingSheet,
} from './screens';
import type { DerivedData } from './useDerivedData';
import { lepStillEligible } from '../lib/idleCash';
import { clockDate } from '../lib/clock';
import { withBalanceCheck } from '../lib/commands/accounts';
import { localTodayISO } from '../lib/dates';
import { matchBalances } from '../lib/captures';
import type { StatementData } from '../lib/statementImport';
import { requestPaySheet } from '../components/pilot/paySheetRequest';
import { useSwipeTabs } from './useSwipeTabs';
import { StatementInsights } from '../components/statement/StatementInsights';
import type { StatementImportProps } from '../components/StatementImport';
import { storeCapturedBalances } from '../components/update/draft';
import { wishesToComplete } from '../lib/wishes';
import { keptParentalTotal } from '../lib/parentalMode';
import { reservableOf } from '../lib/loan';
import { requestLoanSheet } from '../components/loan/loanSheetRequest';
import { withTaxNoticeBalance } from '../lib/taxNoticeBalance';
import { splitFiscalProposals, type RateProposalInfo } from '../lib/rateChanges';
import type { AccountActions } from './useAccountActions';
import { usePayRaise } from './usePayRaise';
import { useAddToast, useDialog } from './UiProviders';
import { InTabPanelContext, PageHeader, Tabs } from '../components/ui';

/** Liste d'envies vide, toujours la même (pas de nouveau tableau à chaque rendu). */
const NO_WISHES: Wish[] = [];
const NO_PAYS: PayRecord[] = [];
const NO_FEES: BankFee[] = [];

/** Ce que les écrans lisent et modifient : le document et des fonctions stables. */
export const useScreenData = (data: PortfolioData) => {
  const {
    doc,
    geminiApiKey,
    setGeminiApiKey,
    setAccounts,
    setExpenses,
    setPayslips,
    setRecurringMovements,
    setSubscriptions,
    setDonations,
    setAdvances,
    setLoan,
    setBankFees,
    setWishes,
    setActivePayslipId,
    setFiscalConfig,
    updateWorkBenefits,
    patchConfig,
    importData,
    recoverSetAside,
    listDriveBackups,
    restoreDriveBackup,
    listSetAsideVersions,
    clearSetAsideVersions,
    currentData,
  } = data;
  return useMemo(
    () => ({
      doc,
      geminiApiKey,
      setGeminiApiKey,
      setAccounts,
      setExpenses,
      setPayslips,
      setRecurringMovements,
      setSubscriptions,
      setDonations,
      setAdvances,
      setLoan,
      setBankFees,
      setWishes,
      setActivePayslipId,
      setFiscalConfig,
      updateWorkBenefits,
      patchConfig,
      importData,
      recoverSetAside,
      listDriveBackups,
      restoreDriveBackup,
      listSetAsideVersions,
      clearSetAsideVersions,
      currentData,
    }),
    [
      doc,
      geminiApiKey,
      setGeminiApiKey,
      setAccounts,
      setExpenses,
      setPayslips,
      setRecurringMovements,
      setSubscriptions,
      setDonations,
      setAdvances,
      setLoan,
      setBankFees,
      setWishes,
      setActivePayslipId,
      setFiscalConfig,
      updateWorkBenefits,
      patchConfig,
      importData,
      recoverSetAside,
      listDriveBackups,
      restoreDriveBackup,
      listSetAsideVersions,
      clearSetAsideVersions,
      currentData,
    ],
  );
};
export type ScreenData = ReturnType<typeof useScreenData>;

/** Formulaire de compte (écran Mes comptes), ouvrable depuis l'Accueil et Actualiser. */
export interface AccountFormState {
  editingAccount: SavingsAccount | undefined;
  setEditingAccount: (a: SavingsAccount | undefined) => void;
  showForm: boolean;
  setShowForm: (v: boolean) => void;
}
export const useAccountForm = (): AccountFormState => {
  const [editingAccount, setEditingAccount] = useState<SavingsAccount | undefined>(undefined);
  const [showForm, setShowForm] = useState(false);
  return useMemo(() => ({ editingAccount, setEditingAccount, showForm, setShowForm }), [editingAccount, showForm]);
};

/**
 * Cadre d'un écran à onglets : titre de l'écran (h2, cible du focus à chaque changement
 * d'écran), onglets (tablist, flèches au clavier) et le contenu de l'onglet. Une erreur ou un
 * chargement dans l'onglet laisse les onglets en place. Écran sans onglets : le contenu seul.
 */
const ScreenFrame = ({
  place,
  hiddenTabs,
  onSelectTab,
  children,
}: {
  place: Place;
  hiddenTabs: readonly ScreenTab[];
  onSelectTab: (t: ScreenTab) => void;
  children: React.ReactNode;
}) => {
  const content = (
    <ErrorBoundary resetKey={`${place.screen}/${place.tab ?? ''}`}>
      <Suspense fallback={<ViewLoader />}>{children}</Suspense>
    </ErrorBoundary>
  );
  const tabs = tabsOf(place.screen).filter(t => !hiddenTabs.includes(t.key));
  const swipe = useSwipeTabs(
    tabs.map(t => t.key),
    place.tab,
    onSelectTab,
  );
  if (!place.tab || tabs.length === 0) return content;
  const label = SCREEN_LABELS[place.screen];
  return (
    <div className="animate-fade-in" {...swipe}>
      <PageHeader title={label} />
      <Tabs
        fill
        label={label}
        tabs={tabs.map(t => ({ value: t.key, label: t.label }))}
        value={place.tab}
        onChange={onSelectTab}
      >
        <InTabPanelContext.Provider value>{content}</InTabPanelContext.Provider>
      </Tabs>
    </div>
  );
};

interface ScreenRouterProps {
  /** Endroit affiché (onglet masqué déjà écarté, voir visiblePlace). */
  place: Place;
  /** Lien interne vers une clé d'écran : toujours l'onglet de l'alias (navigation.ts). */
  setView: (v: View) => void;
  /** Onglet touché dans l'écran. */
  onSelectTab: (t: ScreenTab) => void;
  /** Onglets masqués (mode solo : « Parents »). */
  hiddenTabs: readonly ScreenTab[];
  data: ScreenData;
  derived: DerivedData;
  actions: AccountActions;
  fiscalWatch: FiscalWatch;
  accountForm: AccountFormState;
  /** « Déconnecter tous les appareils » (Paramètres, sécurité). */
  onSignedOutEverywhere: () => void;
  /** « Se déconnecter » (Paramètres) : toujours confirmé (`alwaysConfirm`). */
  onRequestLogout: (alwaysConfirm: boolean) => void;
  /** « Partager vers Pécule » : valeur de `?partage=` (sinon `null`), données prêtes, fin du partage. */
  shareMarker: string | null;
  shareReady: boolean;
  onShareDone: () => void;
  /** « Faire un virement » (Comptes › Mouvements) : la feuille « Ajouter un mouvement » sur Virement. */
  onOpenTransfer: () => void;
  /** « J'ai besoin d'argent : où le prendre ? » (Comptes › Mouvements, près de « Faire un virement »). */
  onOpenNeed?: () => void;
  /** « Je l'achète » (Pilotage › Envies) : « J'ai besoin d'argent » prérempli avec le prix et le nom de l'envie. */
  onBuyWish?: (prefill: NeedPrefill) => void;
}

export const ScreenRouter = memo(function ScreenRouter({
  place,
  setView,
  onSelectTab,
  hiddenTabs,
  data,
  derived,
  actions,
  fiscalWatch,
  accountForm,
  onSignedOutEverywhere,
  onRequestLogout,
  shareMarker,
  shareReady,
  onShareDone,
  onOpenTransfer,
  onOpenNeed,
  onBuyWish,
}: ScreenRouterProps) {
  const addToast = useAddToast();
  const dialog = useDialog();
  const { doc } = data;
  const c = doc.config;
  // Paie du mois d'épargne en cours, sous sa forme de liste à cocher (lib/payRecords) :
  // carte « Ma paie » du Pilotage, routine de l'Accueil.
  const payCalendar = useMemo(() => ({ payslips: doc.payslips, pays: doc.pays }), [doc.payslips, doc.pays]);
  const payChecklist = payChecklistOf(doc);
  const { editingAccount, setEditingAccount, showForm, setShowForm } = accountForm;
  const raise = usePayRaise(doc, data, addToast);
  // « Confirmer le solde » : le solde affiché est celui d'aujourd'hui, à cet instant.
  const confirmBalance = (acc: SavingsAccount) => {
    actions.saveAccount(withBalanceCheck(acc, localTodayISO(), clockDate().toISOString()));
  };
  // « Lire un relevé » (Actualiser, fiche d'un compte) : une seule fenêtre, au-dessus de l'écran.
  const [statementFor, setStatementFor] = useState<{ accountId?: string } | null>(null);
  // Fiche de paie partagée vers Pécule, en attente de l'écran des fiches qui la prend.
  const [sharedPayslip, setSharedPayslip] = useState<File | null>(null);
  const sharedPayslipTaken = useCallback(() => setSharedPayslip(null), []);

  // Facture partagée vers Pécule, en attente de l'écran des abonnements.
  const [sharedBill, setSharedBill] = useState<File | null>(null);
  const sharedBillTaken = useCallback(() => setSharedBill(null), []);
  // Soldes lus sur une capture : Actualiser est rouvert avec eux (clé : le remonter s'il était déjà affiché).
  const [captureSeq, setCaptureSeq] = useState(0);
  const fillBalances = (read: StatementData): string | null => {
    const { found, unknown } = matchBalances(read, doc.accounts);
    const names = storeCapturedBalances(doc.accounts, found, localTodayISO());
    if (names.length === 0)
      return unknown.length > 0
        ? `Aucun de vos comptes n'est reconnu (lu : ${unknown.join(', ')}).`
        : 'Aucun solde lisible sur cette image.';
    setCaptureSeq(n => n + 1);
    setView('update');
    addToast({
      message: `Solde lu : ${names.join(', ')}. Relisez, puis « Tout enregistrer ».${unknown.length > 0 ? ` Pas reconnu : ${unknown.join(', ')}.` : ''}`,
      kind: 'success',
    });
    return null;
  };
  const statementInsights: StatementImportProps['insights'] = (read, { after, setAfter, onApplied }) => (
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
  );

  const openNewAccount = () => {
    setView('accounts');
    setEditingAccount(undefined);
    setShowForm(true);
  };
  const openSettings = (section: Parameters<typeof openSettingsSection>[0]) => {
    openSettingsSection(section);
    setView('settings');
  };
  const saveAccount = (acc: SavingsAccount, meta?: Parameters<typeof actions.saveAccount>[1]) => {
    if (!actions.saveAccount(acc, meta)) return;
    setShowForm(false);
    setEditingAccount(undefined);
  };
  // Le rituel « J'ai reçu ma paie » (carte « Ma paie » du Pilotage) : une fiche de paie relue
  // sur place rejoint la liste des fiches, comme depuis l'écran Fiches de paie.
  const payRitual: PayRitualProps = {
    doc,
    geminiApiKey: data.geminiApiKey,
    pickerApiKey: c.pickerApiKey ?? '',
    onRecordPay: actions.recordPay,
    onDeletePay: actions.deletePay,
    onValidateReview: actions.validatePayReview,
    onSavePayslip: (record, replaced) => {
      data.setPayslips(prev => withSavedPayslip(prev, record, replaced));
      if (doc.activePayslipId && replaced.has(doc.activePayslipId)) actions.clearActivePayslip();
    },
    onOpenKeys: () => openSettings('keys'),
  };
  const { screen, tab } = place;
  // Taux des livrets (`rate.*`) : le rituel « Les taux ont changé » (tâche de l'Accueil) ; les
  // autres propositions restent dans la carte de la veille.
  const { rates: rateProposals, others: otherProposals } = useMemo(
    () => splitFiscalProposals(fiscalWatch.proposals),
    [fiscalWatch.proposals],
  );
  const rateChanges = useMemo(
    () => rateProposals.map(p => p.rate).filter((r): r is RateProposalInfo => !!r),
    [rateProposals],
  );
  const genericWatch = useMemo(() => ({ ...fiscalWatch, proposals: otherProposals }), [fiscalWatch, otherProposals]);
  const fiscalWatchCard = (compact: boolean) => (
    <Lazy>
      <FiscalWatchCard compact={compact} watch={genericWatch} onApply={actions.applyFiscalProposal} />
    </Lazy>
  );
  // Feuille « Les taux ont changé » : depuis la tâche de l'Accueil, ou « Un taux a changé ? » (Actualiser).
  const [ratesOpen, setRatesOpen] = useState(false);
  const openRates = useCallback(() => setRatesOpen(true), []);
  // Feuille « Clôture de l'année » : depuis la tâche de l'Accueil, ou la carte de l'Historique.
  const [closingOpen, setClosingOpen] = useState(false);
  const openClosing = useCallback(() => setClosingOpen(true), []);
  const ignoreRates = () => {
    const ignored = rateProposals;
    ignored.forEach(fiscalWatch.dismiss);
    addToast({
      message: ignored.length > 1 ? 'Nouveaux taux ignorés' : 'Nouveau taux ignoré',
      action: { label: 'Annuler', onClick: () => fiscalWatch.restore(ignored) },
    });
  };
  const applyRates = (input: Parameters<typeof actions.applyRates>[0]) => {
    const applied = rateProposals;
    const refused = actions.applyRates(input, () => fiscalWatch.restore(applied));
    // Un taux corrigé ne correspond plus au relevé : la proposition est écartée (rétablie par « Annuler »).
    if (!refused) applied.forEach(fiscalWatch.dismiss);
    return refused;
  };

  return (
    <ScreenFrame place={place} hiddenTabs={hiddenTabs} onSelectTab={onSelectTab}>
      {screen === 'dashboard' && otherProposals.length > 0 && <div className="mb-6">{fiscalWatchCard(true)}</div>}
      {screen === 'dashboard' && (
        <Dashboard
          accounts={doc.accounts}
          closedAccounts={doc.closedAccounts}
          history={doc.history}
          fiscalConfig={doc.fiscalConfig}
          onDeleteAccount={actions.deleteAccount}
          monthPlan={derived.monthPlan}
          monthGoal={derived.monthGoal}
          monthlyPay={derived.monthlyPay}
          paydayDay={c.paydayDay}
          trackingStartDate={c.trackingStartDate}
          payRaise={raise.payRaise}
          onAcceptPayRaise={raise.accept}
          onDismissPayRaise={raise.dismiss}
          subscriptions={doc.subscriptions}
          onUpdateFiscalConfig={data.setFiscalConfig}
          onUpdateAccounts={data.setAccounts}
          onApplyRates={actions.applyRates}
          onOpenSettings={section => openSettings(section ?? 'fiscal')}
          recurringMovements={doc.recurringMovements}
          onRecordRecurring={actions.recordRecurring}
          // Depuis l'Accueil, le seul lien vers les Paramètres est « Importer mon avis » (LEP) :
          // il ouvre directement la carte de l'avis d'imposition.
          onNavigate={v => (v === 'settings' ? openSettings('tax-notice') : setView(v))}
          onAddAccount={openNewAccount}
          lastExportAt={c.lastExportAt}
          onExport={actions.exportNow}
          emergency={derived.emergency}
          onSetEmergencyMonths={m => data.patchConfig({ emergencyMonths: m })}
          agendaNext={derived.agendaNext}
          lepTimeline={derived.lepTimeline}
          taxReturnAlert={derived.taxReturnAlert}
          payslips={doc.payslips}
          gamification={c.gamification}
          goodMonthThreshold={c.goodMonthThreshold}
          respiteMonths={c.respiteMonths}
          onSetRespite={actions.setRespite}
          milestonesSeen={c.milestonesSeen}
          payReviewsDone={c.payReviewsDone}
          rfrByYear={c.rfrByYear}
          taxReturnFiledYear={c.taxReturnFiledYear}
          onMarkTaxReturnFiled={y => data.patchConfig({ taxReturnFiledYear: y })}
          loan={doc.loan}
          loanOut={derived.loanOut}
          reserveOut={derived.reserveOut}
          depositLeft={derived.depositLeft}
          restitutionDoneOn={doc.parentalRestitution?.done?.date}
          restitutionPlannedDate={doc.parentalRestitution?.plannedDate}
          yearClosing={derived.yearClosing}
          occasionalTodos={derived.occasionalTodos}
          pays={doc.pays}
          rateChanges={rateChanges}
          onOpenRateChanges={openRates}
          advances={doc.advances}
          onOpenYearClosing={openClosing}
          yearGoal={derived.yearGoal}
          donations={doc.donations}
          taxEstimate={derived.taxEstimate}
          retirementCeiling={c.retirementCeiling}
          wishesToComplete={wishesToComplete(doc.wishes ?? NO_WISHES)}
          plannedWithdrawals={c.plannedWithdrawals}
          onRecordPlannedWithdrawal={actions.recordPlannedWithdrawal}
          onDeletePlannedWithdrawal={actions.deletePlannedWithdrawal}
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
          savingsSplit={c.savingsSplit}
          assumedRates={derived.projectionHypotheses.rates}
          onMarkMilestonesSeen={actions.markMilestonesSeen}
          onValidatePayReview={actions.validatePayReview}
        />
      )}

      {tab === 'month' && (
        <AssistantPilot
          lowPoint={
            <Lazy>
              <LowPointCard
                doc={derived.fullData}
                onFloor={floor => data.patchConfig({ lowPointFloor: floor > 0 ? floor : undefined })}
                onUpdateBalance={() => setView('update')}
                onConfirmBalance={confirmBalance}
              />
            </Lazy>
          }
          hasLoan={!!doc.loan}
          loanSlot={
            <Lazy>
              <LoanCard
                loan={doc.loan}
                suggestedReserve={keptParentalTotal(doc.parentalRestitution)}
                owned={reservableOf(doc.accounts)}
                onUpdate={data.setLoan}
                current={() => data.currentData().loan}
                data={derived.fullData}
                geminiApiKey={data.geminiApiKey}
                onOpenKeys={() => openSettings('keys')}
              />
            </Lazy>
          }
          loanCharge={derived.loanCharge}
          accounts={doc.accounts}
          expenses={doc.expenses}
          onUpdateExpenses={data.setExpenses}
          config={c}
          onPatchConfig={data.patchConfig}
          fiscalConfig={doc.fiscalConfig}
          workBenefits={doc.workBenefits}
          activePayslip={derived.activePayslip}
          onClearActivePayslip={actions.clearActivePayslip}
          subscriptions={doc.subscriptions}
          onOpenSubscriptions={() => setView('subscriptions')}
          onOpenNotifications={() => openSettings('notifications')}
          payChecklist={payChecklist}
          onPayLineCheck={actions.checkPayLine}
          onPayLineUncheck={actions.uncheckPayLine}
          onPayPlanReset={actions.resetPayPlan}
          payCalendar={payCalendar}
          payRitual={payRitual}
        />
      )}

      {screen === 'update' && (
        <AccountUpdate
          key={captureSeq}
          accounts={doc.accounts}
          fiscalConfig={doc.fiscalConfig}
          yearClosings={c.yearClosings}
          onSave={actions.updateBalances}
          onAddAccount={openNewAccount}
          onReadStatement={() => setStatementFor({})}
          onRateChanged={openRates}
        />
      )}
      {ratesOpen && (
        <Lazy>
          <RateChangesSheet
            accounts={doc.accounts}
            proposals={rateChanges}
            onApply={applyRates}
            onIgnore={rateChanges.length > 0 ? ignoreRates : undefined}
            onClose={() => setRatesOpen(false)}
          />
        </Lazy>
      )}
      {closingOpen && (
        <Lazy>
          <YearClosingSheet
            key={localTodayISO().slice(0, 4)}
            year={Number(localTodayISO().slice(0, 4)) - 1}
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
            onClose={() => setClosingOpen(false)}
          />
        </Lazy>
      )}
      {statementFor && (
        <Lazy>
          <StatementImport
            accounts={doc.accounts}
            geminiApiKey={data.geminiApiKey}
            preferredAccountId={statementFor.accountId}
            onClose={() => setStatementFor(null)}
            onImport={actions.importStatement}
            onOpenKeys={() => openSettings('keys')}
            insights={statementInsights}
          />
        </Lazy>
      )}

      {tab === 'yield' && (
        <Yield
          yearClosings={c.yearClosings}
          loanOut={derived.loanOut}
          accounts={doc.accounts}
          closedAccounts={doc.closedAccounts}
          hypotheses={derived.projectionHypotheses}
          fiscalConfig={doc.fiscalConfig}
          monthPlan={derived.monthPlan}
          savingsSplit={c.savingsSplit}
          restitutionInMonths={derived.restitutionInMonths}
          taxableIncome={derived.taxEstimate?.taxableIncome}
          retirementCeiling={c.retirementCeiling}
          monthlySpending={derived.emergency?.monthlySpending}
          lepEligible={lepStillEligible(derived.lepTimeline)}
          onSaveRetirementCeiling={retirementCeiling => data.patchConfig({ retirementCeiling })}
          onConfirmBalance={confirmBalance}
        />
      )}
      {tab === 'simulator' && (
        <>
          <Simulator
            loan={doc.loan}
            loanOut={derived.loanOut}
            pays={doc.pays}
            fixedSavings={derived.fixedSavings}
            accounts={doc.accounts}
            closedAccounts={doc.closedAccounts}
            hypotheses={derived.projectionHypotheses}
            fiscalConfig={doc.fiscalConfig}
            monthPlan={derived.monthPlan}
            savingsSplit={c.savingsSplit}
            paydayDay={c.paydayDay}
            payslips={doc.payslips}
            trackingStartDate={c.trackingStartDate}
            parentalRestitution={doc.parentalRestitution}
          />
          <div className="mt-6">
            <Lazy>
              <JobOffersCard
                grossAnnual={c.grossAnnual}
                workBenefits={doc.workBenefits}
                fiscalConfig={doc.fiscalConfig}
              />
            </Lazy>
          </div>
        </>
      )}
      {tab === 'evolution' && (
        <History
          history={doc.history}
          expensesHistory={doc.expensesHistory}
          reviewData={derived.fullData}
          closingSlot={
            doc.accounts.length > 0 ? (
              <Lazy>
                <YearClosingCard data={derived.fullData} onOpen={openClosing} />
              </Lazy>
            ) : undefined
          }
        />
      )}
      {tab === 'movements' && (
        <Journal
          accounts={doc.accounts}
          closedAccounts={doc.closedAccounts}
          restitution={doc.parentalRestitution}
          onDeleteMovement={actions.deleteMovement}
          trackingStartDate={c.trackingStartDate}
          onSetTrackingStart={actions.setTrackingStart}
          onToggleAdjustment={actions.toggleAdjustment}
          onRemoveCancelling={actions.removeCancelling}
          onRevertRate={actions.revertRate}
          toolsSlot={
            <TransferManager
              accounts={doc.accounts}
              onOpenTransfer={onOpenTransfer}
              onOpenNeed={onOpenNeed}
              recurringMovements={doc.recurringMovements}
              onUpdateRecurring={data.setRecurringMovements}
            />
          }
        />
      )}
      {tab === 'calendar' && <FiscalCalendar accounts={doc.accounts} fiscalConfig={doc.fiscalConfig} />}
      {tab === 'agenda' && (
        <Agenda
          data={derived.fullData}
          onOpen={v => {
            if (!isView(v)) return;
            if (v === 'settings') openSettingsSection('fiscal');
            setView(v);
          }}
        />
      )}
      {tab === 'parents' && (
        <ParentalShare
          accounts={doc.accounts}
          fiscalConfig={doc.fiscalConfig}
          restitution={doc.parentalRestitution}
          monthPlan={derived.monthPlan}
          loanOut={derived.loanOut}
          hasCustomSplit={!!c.savingsSplit?.length}
          onPlanRestitution={actions.planRestitution}
          onRestitute={actions.restitute}
          onUndoRestitution={actions.undoRestitution}
          onKeepMoney={actions.keepParentalMoney}
          onOpenLoan={
            doc.loan
              ? undefined
              : () => {
                  requestLoanSheet();
                  setView('pilot');
                }
          }
          onOpenAccounts={() => setView('accounts')}
          soloPlanSlot={
            doc.parentalRestitution?.plannedDate && !doc.parentalRestitution.done ? (
              <Lazy>
                <SoloPlanCard
                  loan={doc.loan}
                  loanReserve={derived.loanReserve}
                  loanOut={derived.loanOut}
                  depositLeft={derived.depositLeft}
                  accounts={doc.accounts}
                  hypotheses={derived.projectionHypotheses}
                  fiscalConfig={doc.fiscalConfig}
                  monthPlan={derived.monthPlan}
                  restitutionISO={doc.parentalRestitution.plannedDate}
                  split={c.savingsSplit}
                  emergencyTarget={derived.emergency?.target}
                  cashBuffer={derived.emergency?.cashBuffer}
                />
              </Lazy>
            ) : undefined
          }
        />
      )}
      {tab === 'donations' && (
        <Donations
          donations={doc.donations}
          onUpdate={data.setDonations}
          pickerApiKey={c.pickerApiKey ?? ''}
          taxEstimates={derived.taxEstimates}
          ceiling75={doc.fiscalConfig.donation75Ceiling}
          withholdingSlot={
            <Lazy>
              <WithholdingCard
                payslips={doc.payslips}
                donations={doc.donations}
                fiscalConfig={doc.fiscalConfig}
                onOpenPayslips={() => setView('payslips')}
              />
            </Lazy>
          }
          taxHelper={
            <Lazy>
              <TaxReturnHelper
                data={derived.fullData}
                taxEstimates={derived.taxEstimates}
                allowanceRate={doc.fiscalConfig.standardAllowance}
                allowanceCap={doc.fiscalConfig.standardAllowanceCap}
                ceiling75={doc.fiscalConfig.donation75Ceiling}
              />
            </Lazy>
          }
        />
      )}
      {tab === 'subscriptions' && (
        <Subscriptions
          subscriptions={doc.subscriptions}
          onUpdate={data.setSubscriptions}
          monthlyPay={derived.monthlyPay}
          bankFees={doc.bankFees}
          onUpdateBankFees={data.setBankFees}
          geminiApiKey={data.geminiApiKey}
          onOpenKeys={() => openSettings('keys')}
          sharedBill={sharedBill}
          onSharedBillTaken={sharedBillTaken}
        />
      )}
      {tab === 'wishes' && (
        <Wishes
          wishes={doc.wishes ?? NO_WISHES}
          categories={c.wishCategories}
          onUpdateWishes={data.setWishes}
          onUpdateCategories={wishCategories => data.patchConfig({ wishCategories })}
          emergency={derived.emergency}
          monthlyPay={derived.monthlyPay}
          onBuy={prefill => onBuyWish?.(prefill)}
        />
      )}
      {tab === 'payslips' && (
        <Payslips
          payslips={doc.payslips}
          onUpdatePayslips={data.setPayslips}
          geminiApiKey={data.geminiApiKey}
          pickerApiKey={c.pickerApiKey ?? ''}
          onApplyToPilotage={actions.applyPayslip}
          activePayslipId={doc.activePayslipId}
          onClearActivePayslip={actions.clearActivePayslip}
          onOpenKeys={() => {
            openSettingsSection('keys');
            setView('settings');
          }}
          sharedFile={sharedPayslip}
          onSharedFileTaken={sharedPayslipTaken}
          onPayslipSaved={actions.attachPayslip}
          raiseSlot={
            <Lazy>
              <SalaryPowerCard
                payslips={doc.payslips}
                income={{ grossAnnual: c.grossAnnual, extraMonthlyIncome: c.extraMonthlyIncome ?? 0, taxRateManual: 0 }}
                fiscalConfig={doc.fiscalConfig}
                workBenefits={doc.workBenefits}
              />
            </Lazy>
          }
        />
      )}
      {shareMarker !== null && (
        <Lazy>
          <ShareTargetHost
            marker={shareMarker}
            ready={shareReady}
            data={data}
            onImportStatement={actions.importStatement}
            insights={statementInsights}
            onBalances={fillBalances}
            onBill={file => {
              setSharedBill(file);
              setView('subscriptions');
            }}
            onPayslip={file => {
              setSharedPayslip(file);
              setView('payslips');
            }}
            onOpenKeys={() => openSettings('keys')}
            onDone={onShareDone}
          />
        </Lazy>
      )}

      {screen === 'settings' && (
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
          fiscalWatchSlot={fiscalWatchCard(false)}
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
        />
      )}

      {tab === 'balances' && (
        <AccountsView
          accounts={doc.accounts}
          fiscalConfig={doc.fiscalConfig}
          onApplyRates={actions.applyRates}
          setView={setView}
          editingAccount={editingAccount}
          setEditingAccount={setEditingAccount}
          showForm={showForm}
          setShowForm={setShowForm}
          handleSaveAccount={saveAccount}
          handleDeleteAccount={actions.deleteAccount}
          handleDeleteMovement={actions.deleteMovement}
          handleRenameMovement={actions.renameMovement}
          hasParental={derived.hasParental}
          onReadStatement={accountId => setStatementFor({ accountId })}
        />
      )}
      {tab === 'balances' && !showForm && (doc.advances?.length ?? 0) > 0 && (
        <div className="mt-6">
          <Lazy>
            <AdvancesCard advances={doc.advances!} pays={doc.pays ?? NO_PAYS} onUpdate={data.setAdvances} />
          </Lazy>
        </div>
      )}
    </ScreenFrame>
  );
});
