// Ce que les écrans lisent et modifient (document et fonctions stables), et le formulaire de compte partagé.
import type { PortfolioData } from '../hooks/usePortfolioData';
import type { SavingsAccount } from '../types';
import { useMemo, useState } from 'react';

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
