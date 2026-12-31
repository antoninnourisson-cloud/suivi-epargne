// Ce que l'Accueil lit (le document, ce qui en dérive) et ce qu'il sait faire. Une tâche de plus s'écrit dans
// lib/homeTodos (ou lib/occasionalTodos) ; si elle demande un geste nouveau, il s'ajoute dans homeActions.
import type React from 'react';
import type { AppDoc, FiscalConfig, RecurringMovement, SavingsAccount } from '../../types';
import type { DerivedData } from '../../app/useDerivedData';
import type { RateChangesInput } from '../../lib/commands/rates';
import type { RateProposalInfo } from '../../lib/rateChanges';
import type { View } from '../../navigation';
import type { SettingsSection } from '../settings/sections';

/** Le document, ou la part qui en compte ici (les tests n'en donnent que ce qu'ils regardent). */
export type HomeDoc = Pick<AppDoc, 'accounts' | 'history' | 'fiscalConfig'> &
  Partial<
    Pick<
      AppDoc,
      | 'closedAccounts'
      | 'recurringMovements'
      | 'subscriptions'
      | 'payslips'
      | 'pays'
      | 'loan'
      | 'parentalRestitution'
      | 'advances'
      | 'donations'
      | 'wishes'
    >
  > & { config?: Partial<AppDoc['config']> };

/** Ce qui dérive du document, calculé une fois pour toute l'app (useDerivedData). */
export type HomeDerived = Partial<
  Pick<
    DerivedData,
    | 'monthPlan'
    | 'monthGoal'
    | 'monthlyPay'
    | 'emergency'
    | 'agendaNext'
    | 'lepTimeline'
    | 'taxReturnAlert'
    | 'loanOut'
    | 'reserveOut'
    | 'depositLeft'
    | 'yearClosing'
    | 'occasionalTodos'
    | 'yearGoal'
    | 'taxEstimate'
    | 'projectionHypotheses'
  >
>;

/** Les gestes de l'Accueil. Un geste absent retire les boutons qui s'en servent. */
export interface HomeActions {
  /** Ouvre un autre écran. */
  navigate?: (view: View) => void;
  addAccount?: () => void;
  /** Ouvre les Paramètres : la carte des réglages fiscaux, ou celle demandée. */
  openSettings?: (section?: SettingsSection) => void;
  /** Feuille « Les taux ont changé ». */
  openRateChanges?: () => void;
  /** Feuille « Clôture de l'année » (sinon : la carte de l'Historique). */
  openYearClosing?: () => void;
  deleteAccount?: (account: SavingsAccount) => void;
  /** Échéance enregistrée, par le même chemin que l'ajout rapide. */
  recordRecurring?: (r: RecurringMovement, date: string) => void;
  updateFiscalConfig?: (update: (prev: FiscalConfig) => FiscalConfig) => void;
  /** « Taux inchangé » (assurance vie), noté sur ces comptes. */
  confirmRates?: (accountIds: string[]) => void;
  applyRates?: (input: RateChangesInput, onUndo?: () => void) => string | null;
  acceptPayRaise?: () => void;
  dismissPayRaise?: () => void;
  /** Télécharge une copie : le rappel trimestriel repart de ce jour. */
  exportNow?: () => void;
  setEmergencyMonths?: (months: number) => void;
  setRespite?: (key: string, on: boolean) => void;
  /** « C'est déclaré » : noté dans le fichier (le serveur s'en sert) en plus de l'appareil. */
  markTaxReturnFiled?: (incomeYear: number) => void;
  markMilestonesSeen?: (ids: string[]) => void;
  validatePayReview?: (key: string) => void;
  recordPlannedWithdrawal?: (id: string) => void;
  deletePlannedWithdrawal?: (id: string) => void;
}

export interface DashboardProps {
  doc: HomeDoc;
  derived?: HomeDerived;
  actions?: HomeActions;
  /** Augmentation repérée sur les fiches de paie. */
  payRaise?: { delta: number; period: string; hasFixedAmount: boolean } | null;
  /** Taux réglementés relevés par la veille fiscale : la tâche « Les taux ont changé ». */
  rateChanges?: RateProposalInfo[];
  /** « Demander à Pécule » (entrée et fenêtre chargées à part), sous l'épargne nette. */
  askSlot?: React.ReactNode;
}
