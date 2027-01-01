// L'endroit courant (un seul écran, un seul onglet monté à la fois), chargé à la demande.
// Comptes, Pilotage, Analyses et Impôts ont des onglets (ScreenFrame) : les anciens écrans y
// sont rendus tels quels, leur en-tête devenu un titre de section. Composant mémoïsé : il ne
// se re-rend que si le document, l'endroit ou ce qui en dérive change, jamais pour un toast,
// une fenêtre, une bannière ou l'indicateur de sauvegarde (voir les props stables d'App).
//
// Chaque écran est un composant de ./routes, qui reçoit le même contexte ; ici, le choix de
// l'écran et les feuilles ouvertes depuis plusieurs d'entre eux.
import type { JournalRequest } from '../components/journal/target';
import type { ScreenTab, Screen, Place, View } from '../navigation';
import type { DerivedData } from './useDerivedData';
import type { AccountActions } from './useAccountActions';
import type { FiscalWatch } from '../hooks/useFiscalWatch';
import type { NeedPrefill } from '../components/need/NeedMoneySheet';
import { useAddToast } from './UiProviders';
import { usePayRaise } from './usePayRaise';
import { splitFiscalProposals, type RateProposalInfo } from '../lib/rateChanges';
import { openSettingsSection } from '../components/settings/sections';
import { withBalanceCheck } from '../lib/commands/accounts';
import { localTodayISO } from '../lib/dates';
import { clockDate } from '../lib/clock';
import { memo, useCallback, useMemo, useState, type ComponentType } from 'react';
import { BalancesRoute, MovementsRoute, ParentsRoute, UpdateRoute } from './routes/AccountRoutes';
import { EvolutionRoute, SimulatorRoute, YieldRoute } from './routes/AnalysisRoutes';
import type { RouteContext, RouteProps } from './routes/context';
import { HomeRoute } from './routes/HomeRoute';
import { MonthRoute, PayslipsRoute, SubscriptionsRoute, WishesRoute } from './routes/PilotRoutes';
import { ClosingSheet, GuidedTour, Lazy, RatesSheet, ShareSheet, StatementSheet } from './screens';
import { SettingsRoute } from './routes/SettingsRoute';
import { AgendaRoute, CalendarRoute, DonationsRoute } from './routes/TaxRoutes';
import { ScreenFrame } from './ScreenFrame';
import type { AccountFormState, ScreenData } from './screenData';

/** Un écran sans onglets, ou un onglet, et le composant qui l'affiche. */
const ROUTES: Record<ScreenTab, ComponentType<RouteProps>> & Partial<Record<Screen, ComponentType<RouteProps>>> = {
  dashboard: HomeRoute,
  update: UpdateRoute,
  settings: SettingsRoute,
  balances: BalancesRoute,
  movements: MovementsRoute,
  parents: ParentsRoute,
  month: MonthRoute,
  subscriptions: SubscriptionsRoute,
  payslips: PayslipsRoute,
  wishes: WishesRoute,
  evolution: EvolutionRoute,
  yield: YieldRoute,
  simulator: SimulatorRoute,
  calendar: CalendarRoute,
  agenda: AgendaRoute,
  donations: DonationsRoute,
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
  /** Mouvement ou recherche demandés par la loupe. */
  journal: JournalRequest;
  /** « Faire un virement » (Comptes › Mouvements) : la feuille « Ajouter un mouvement » sur Virement. */
  onOpenTransfer: () => void;
  /** « Mouvement », en tête de Comptes (téléphone) : la feuille « Ajouter un mouvement ». */
  onAddMovement?: () => void;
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
  journal,
  onOpenTransfer,
  onAddMovement,
  onOpenNeed,
  onBuyWish,
}: ScreenRouterProps) {
  const addToast = useAddToast();
  const raise = usePayRaise(data.doc, data, addToast);
  const [ratesOpen, setRatesOpen] = useState(false);
  const openRates = useCallback(() => setRatesOpen(true), []);
  const [closingOpen, setClosingOpen] = useState(false);
  const openClosing = useCallback(() => setClosingOpen(true), []);
  const [statementFor, setStatementFor] = useState<{ accountId?: string } | null>(null);
  // Fiche de paie et facture partagées vers Pécule, en attente de l'écran qui les prend.
  const [sharedPayslip, setSharedPayslip] = useState<File | null>(null);
  const sharedPayslipTaken = useCallback(() => setSharedPayslip(null), []);
  const [sharedBill, setSharedBill] = useState<File | null>(null);
  const sharedBillTaken = useCallback(() => setSharedBill(null), []);
  const [captureSeq, setCaptureSeq] = useState(0);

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

  const ctx: RouteContext = {
    data,
    derived,
    actions,
    accountForm,
    raise,
    rateChanges,
    genericWatch,
    captureSeq,
    setView,
    openSettings: section => {
      openSettingsSection(section);
      setView('settings');
    },
    openNewAccount: () => {
      setView('accounts');
      accountForm.setEditingAccount(undefined);
      accountForm.setShowForm(true);
    },
    openRates,
    openClosing,
    openStatement: setStatementFor,
    journal,
    onOpenTransfer,
    onAddMovement,
    onOpenNeed,
    onBuyWish,
    confirmBalance: acc => {
      actions.saveAccount(withBalanceCheck(acc, localTodayISO(), clockDate().toISOString()));
    },
    onSignedOutEverywhere,
    onRequestLogout,
    sharedPayslip,
    sharedPayslipTaken,
    sharedBill,
    sharedBillTaken,
  };
  const Route = ROUTES[place.tab ?? place.screen];
  const tour = data.doc.config.guidedTour;

  return (
    <ScreenFrame place={place} hiddenTabs={hiddenTabs} onSelectTab={onSelectTab}>
      {tour && !tour.done && data.doc.accounts.length > 0 && (
        <Lazy>
          <GuidedTour
            state={tour}
            place={place}
            setView={setView}
            onChange={guidedTour => data.patchConfig({ guidedTour })}
          />
        </Lazy>
      )}
      {Route && <Route ctx={ctx} />}
      {ratesOpen && (
        <Lazy>
          <RatesSheet
            ctx={ctx}
            proposals={rateProposals}
            fiscalWatch={fiscalWatch}
            onClose={() => setRatesOpen(false)}
          />
        </Lazy>
      )}
      {closingOpen && (
        <Lazy>
          <ClosingSheet ctx={ctx} onClose={() => setClosingOpen(false)} />
        </Lazy>
      )}
      {statementFor && (
        <Lazy>
          <StatementSheet ctx={ctx} accountId={statementFor.accountId} onClose={() => setStatementFor(null)} />
        </Lazy>
      )}
      {shareMarker !== null && (
        <Lazy>
          <ShareSheet
            ctx={ctx}
            shareMarker={shareMarker}
            shareReady={shareReady}
            onShareDone={onShareDone}
            onCapture={() => setCaptureSeq(n => n + 1)}
            onBill={setSharedBill}
            onPayslip={setSharedPayslip}
          />
        </Lazy>
      )}
    </ScreenFrame>
  );
});
