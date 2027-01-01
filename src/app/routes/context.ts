// Ce que reçoit chaque écran du routeur (voir ScreenRouter) : le document, ce qui en dérive, les actions, et les
// gestes qui mènent d'un écran ou d'une feuille à l'autre. Un écran de plus : un composant ici, une ligne dans ROUTES.
import type { SavingsAccount } from '../../types';
import type { View } from '../../navigation';
import type { FiscalWatch } from '../../hooks/useFiscalWatch';
import type { JournalRequest } from '../../components/journal/target';
import type { NeedPrefill } from '../../components/need/NeedMoneySheet';
import type { SettingsSection } from '../../components/settings/sections';
import type { RateProposalInfo } from '../../lib/rateChanges';
import type { DerivedData } from '../useDerivedData';
import type { AccountActions } from '../useAccountActions';
import type { AccountFormState, ScreenData } from '../screenData';
import type { usePayRaise } from '../usePayRaise';

export interface RouteContext {
  data: ScreenData;
  derived: DerivedData;
  actions: AccountActions;
  accountForm: AccountFormState;
  /** Augmentation repérée sur les fiches de paie (carte de l'Accueil). */
  raise: ReturnType<typeof usePayRaise>;
  /** Taux réglementés relevés par la veille fiscale. */
  rateChanges: RateProposalInfo[];
  /** La veille fiscale, sans ces taux (ils ont leur feuille). */
  genericWatch: FiscalWatch;
  /** Change à chaque capture lue : Actualiser est remonté avec ses soldes. */
  captureSeq: number;
  setView: (v: View) => void;
  openSettings: (section: SettingsSection) => void;
  openNewAccount: () => void;
  openRates: () => void;
  openClosing: () => void;
  /** « Lire un relevé », pour un compte précis ou non. */
  openStatement: (forAccount: { accountId?: string }) => void;
  /** Mouvement ou recherche demandés par la loupe. */
  journal: JournalRequest;
  onOpenTransfer: () => void;
  onAddMovement?: () => void;
  onOpenNeed?: () => void;
  onBuyWish?: (prefill: NeedPrefill) => void;
  /** « Confirmer le solde » : le solde affiché est celui d'aujourd'hui, à cet instant. */
  confirmBalance: (acc: SavingsAccount) => void;
  onSignedOutEverywhere: () => void;
  onRequestLogout: (alwaysConfirm: boolean) => void;
  /** Fiche de paie et facture partagées vers Pécule, en attente de l'écran qui les prend. */
  sharedPayslip: File | null;
  sharedPayslipTaken: () => void;
  sharedBill: File | null;
  sharedBillTaken: () => void;
}

export interface RouteProps {
  ctx: RouteContext;
}
