// Comptes (soldes, mouvements, part des parents) et « Actualiser les soldes ».
import {
  AccountUpdate,
  AccountsView,
  Lazy,
  AdvancesCard,
  Journal,
  TransferManager,
  ParentalShare,
  SoloPlanCard,
} from '../screens';
import type { Advance, PayRecord, SavingsAccount } from '../../types';
import { requestLoanSheet } from '../../components/loan/loanSheetRequest';
import type { RouteProps } from './context';
import { useMovementEditor } from './useMovementEditor';

export const UpdateRoute = ({ ctx }: RouteProps) => {
  const { data, actions, captureSeq, openNewAccount, openRates, openStatement } = ctx;
  const { doc } = data;
  const c = doc.config;
  return (
    <AccountUpdate
      key={captureSeq}
      accounts={doc.accounts}
      fiscalConfig={doc.fiscalConfig}
      yearClosings={c.yearClosings}
      onSave={actions.updateBalances}
      onAddAccount={openNewAccount}
      onReadStatement={() => openStatement({})}
      onRateChanged={openRates}
    />
  );
};

const NO_ADVANCES: Advance[] = [];
const NO_PAYS: PayRecord[] = [];

export const BalancesRoute = ({ ctx }: RouteProps) => {
  const { data, derived, actions, accountForm, setView, openStatement, onAddMovement } = ctx;
  const { doc } = data;
  const { editingAccount, setEditingAccount, showForm, setShowForm } = accountForm;
  const { openEditor, editor } = useMovementEditor(ctx);
  const advances = doc.advances ?? NO_ADVANCES;
  const saveAccount = (acc: SavingsAccount, meta?: Parameters<typeof actions.saveAccount>[1]) => {
    if (!actions.saveAccount(acc, meta)) return;
    setShowForm(false);
    setEditingAccount(undefined);
  };
  return (
    <>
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
        onEditMovement={openEditor}
        onExplain={actions.repairData}
        hasParental={derived.hasParental}
        onReadStatement={accountId => openStatement({ accountId })}
        onAddMovement={onAddMovement}
      />
      {editor}
      {!showForm && advances.length > 0 && (
        <div className="mt-6">
          <Lazy>
            <AdvancesCard advances={advances} pays={doc.pays ?? NO_PAYS} onUpdate={data.setAdvances} />
          </Lazy>
        </div>
      )}
    </>
  );
};

export const MovementsRoute = ({ ctx }: RouteProps) => {
  const { data, actions, onOpenTransfer, onAddMovement, onOpenNeed, journal } = ctx;
  const { openEditor, editor } = useMovementEditor(ctx);
  const { doc } = data;
  const c = doc.config;
  return (
    <>
      <Journal
        key={journal.seq}
        target={journal.target}
        onTargetTaken={journal.taken}
        accounts={doc.accounts}
        closedAccounts={doc.closedAccounts}
        restitution={doc.parentalRestitution}
        onDeleteMovement={actions.deleteMovement}
        onEditMovement={openEditor}
        trackingStartDate={c.trackingStartDate}
        onSetTrackingStart={actions.setTrackingStart}
        onSetNature={actions.setNature}
        onRemoveCancelling={actions.removeCancelling}
        onRevertRate={actions.revertRate}
        toolsSlot={
          <TransferManager
            accounts={doc.accounts}
            onOpenTransfer={onOpenTransfer}
            onAddMovement={onAddMovement}
            onOpenNeed={onOpenNeed}
            recurringMovements={doc.recurringMovements}
            onUpdateRecurring={data.setRecurringMovements}
          />
        }
      />
      {editor}
    </>
  );
};

export const ParentsRoute = ({ ctx }: RouteProps) => {
  const { data, derived, actions, setView } = ctx;
  const { doc } = data;
  const c = doc.config;
  return (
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
  );
};
