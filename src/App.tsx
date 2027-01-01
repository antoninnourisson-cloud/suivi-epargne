// Assemblage de l'app. Chaque morceau vit dans src/app :
//  - UiProviders : toasts et fenêtre de confirmation (état à part, hors d'App) ;
//  - useAuthSession : démarrage, connexion, déconnexion ; useLockFlow : verrou de l'appareil ;
//  - useAppNavigation : écran courant, liens directs, focus ;
//  - SyncBanners, SyncStatus, SyncDialogs : tout ce qui montre la synchronisation ;
//  - ScreenRouter (mémoïsé) : l'écran courant, qui n'est re-rendu que si ses données changent ;
//  - useAccountActions, useDerivedData : actions sur les données et valeurs calculées.
import React, { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { usePortfolioData } from './hooks/usePortfolioData';
import { useTheme } from './hooks/useTheme';
import { useDiscreetMode } from './hooks/useDiscreetMode';
import { useAppLock } from './hooks/useAppLock';
import { useFiscalWatch } from './hooks/useFiscalWatch';
import { LastSaveContext } from './hooks/useSaveFeedback';
import { BootSkeleton } from './components/BootSkeleton';
import { BottomNav } from './components/BottomNav';
import { BackupDeletionNotice } from './components/BackupDeletionNotice';
import { QuickAddFab, QuickAddNavButton, quickAddInPage, showQuickAddFab } from './components/QuickAddFab';
import { AskNavButton } from './components/AskNavButton';
import { whatsNewPending } from './components/whatsNewGate';
import { SoloWelcomeHost } from './app/SoloWelcomeHost';
import { registerReloadBlocker } from './services/swUpdates';
import { localTodayISO } from './lib/dates';
import { isSettledOnDrive, syncPhase } from './lib/sync/syncStatus';
import { wishCategoriesOf } from './lib/wishes';
import type { Advance, Wish } from './types';
// Importé ici (et pas dans l'écran, chargé à la demande) pour capter l'invitation d'installation dès le démarrage.
import './services/installPrompt';
import { UiProviders, useAddToast, useDialog, useMainUiShown } from './app/UiProviders';
import { useAuthSession } from './app/useAuthSession';
import { useLockFlow } from './app/useLockFlow';
import { useDeepLinks, useViewFocus, useViewState } from './app/useAppNavigation';
import { useDerivedData } from './app/useDerivedData';
import { useAccountActions } from './app/useAccountActions';
import { useAppBadge, useCloudBackup, usePersistentStorage } from './app/useBackgroundTasks';
import type { JournalTarget } from './components/journal/target';
import type { NeedPrefill } from './components/need/NeedMoneySheet';
import { knownPeople } from './lib/advances';
import {
  AdvanceSheet,
  AppLockScreen,
  AskPeculeSheet,
  GlossarySheet,
  Lazy,
  MovedNotice,
  NeedMoneySheet,
  QuickAddModal,
  SearchSheet,
  WhatsNewModal,
  startPlace,
  usePreloadScreens,
} from './app/screens';
import { skeletonOf } from './app/skeletons';
import { openSettingsSection } from './components/settings/sections';
import { requestPaySheet } from './components/pilot/paySheetRequest';
import type { SearchTarget } from './lib/searchIndex';
import type { WordId } from './lib/glossary';
import { GlossaryContext } from './components/glossary/glossaryContext';
import { ScreenRouter } from './app/ScreenRouter';
import { useAccountForm, useScreenData } from './app/screenData';
import { NoDataScreen } from './app/NoDataScreen';
import { SyncBanners, useSyncToasts } from './app/SyncBanners';
import { SyncDialogsHost, useSyncDialogs } from './app/SyncDialogs';
import { LoginScreen } from './app/LoginScreen';
import { AppShell } from './app/AppShell';
import { encodePlace, visiblePlace, type ScreenTab } from './navigation';
import type { QuickAddKind } from './components/QuickAddModal';

// Barre du bas (mobile) mémoïsée : re-rendue seulement au changement d'écran ou du menu « Plus ».
const StableBottomNav = memo(BottomNav);

const AppRoot: React.FC = () => {
  const addToast = useAddToast();
  const dialog = useDialog();
  // Verrou de l'appareil : verrouillé à l'ouverture et après un passage en arrière-plan plus
  // long que le délai choisi ; « Code oublié » ne le retire qu'après une reconnexion Google et
  // un chargement Drive réussi.
  const lock = useAppLock();
  const { locked } = lock;
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const data = usePortfolioData(isAuthenticated);
  // Mise à jour de l'app : jamais de rechargement tant que des saisies ne sont pas sur Drive.
  const { hasPendingEdits, buildData } = data;
  useEffect(() => registerReloadBlocker(hasPendingEdits), [hasPendingEdits]);
  const { isDark, toggleTheme } = useTheme();
  // Mode discret (montants en « •••• € ») : au basculement, l'écran courant est reconstruit
  // (clé ci-dessous) pour que tout montant déjà formaté, même mémoïsé, soit réécrit.
  const { discreet, toggleDiscreet } = useDiscreetMode();
  // « Quoi de neuf » (et tout l'historique) n'est chargé que s'il a quelque chose à montrer.
  const [showWhatsNew] = useState(whatsNewPending);
  // « Partager vers Pécule » : l'app a été ouverte par un partage (`?partage=`, laissé par
  // public/share-sw.js). La fenêtre de choix (ScreenRouter, chargée à la demande) ne prend le
  // fichier qu'une fois l'app déverrouillée et les données chargées.
  const [shareMarker, setShareMarker] = useState(() => new URLSearchParams(window.location.search).get('partage'));
  const endShare = useCallback(() => setShareMarker(null), []);
  const [moreNavOpen, setMoreNavOpen] = useState(false);
  // Feuille « Ajouter un mouvement » : fermée (null) ou ouverte sur un choix (dépôt par défaut,
  // Virement depuis « Faire un virement » ou `?action=transfer`).
  const [quickAddKind, setQuickAddKind] = useState<QuickAddKind | null>(null);
  const openQuickAdd = useCallback((kind: QuickAddKind = 'IN') => setQuickAddKind(kind), []);
  const openTransfer = useCallback(() => setQuickAddKind('TRANSFER'), []);
  const openMovement = useCallback(() => setQuickAddKind('IN'), []);
  // Envie notée à la volée (choix « Envie » de la feuille) : « Annuler » la retire.
  const { setWishes } = data;
  const addWish = useCallback(
    (wish: Wish) => {
      setWishes(list => [...list, { ...wish, addedAt: localTodayISO() }]);
      addToast({
        message: 'Envie ajoutée',
        kind: 'success',
        action: { label: 'Annuler', onClick: () => setWishes(list => list.filter(w => w.id !== wish.id)) },
      });
    },
    [setWishes, addToast],
  );
  // « J'ai avancé de l'argent » (bouton « Mouvement ») : un pense-bête, visible dans Comptes.
  const [advanceOpen, setAdvanceOpen] = useState(false);
  const openAdvance = useCallback(() => {
    setQuickAddKind(null);
    setAdvanceOpen(true);
  }, []);
  const { setAdvances } = data;
  const addAdvance = useCallback(
    (advance: Advance) => {
      setAdvances(list => [...list, advance]);
      setAdvanceOpen(false);
      addToast({
        message: 'Noté, à retrouver dans Comptes',
        kind: 'success',
        action: { label: 'Annuler', onClick: () => setAdvances(list => list.filter(a => a.id !== advance.id)) },
      });
    },
    [setAdvances, addToast],
  );
  const closeQuickAdd = useCallback(() => setQuickAddKind(null), []);
  // « J'ai besoin d'argent : où le prendre ? » (lien du bouton « Mouvement » et de Comptes › Mouvements).
  const [needOpen, setNeedOpen] = useState(false);
  // « Je l'achète » (Pilotage › Envies) ouvre le même parcours, prérempli ; le bouton simple l'ouvre vide.
  const [needPrefill, setNeedPrefill] = useState<NeedPrefill | null>(null);
  const openNeed = useCallback(() => {
    setQuickAddKind(null);
    setNeedPrefill(null);
    setNeedOpen(true);
  }, []);
  const openNeedFor = useCallback((prefill: NeedPrefill) => {
    setQuickAddKind(null);
    setNeedPrefill(prefill);
    setNeedOpen(true);
  }, []);
  const closeNeed = useCallback(() => {
    setNeedOpen(false);
    setNeedPrefill(null);
  }, []);
  // « Demander à Pécule » depuis la navigation : la fenêtre (et sa conversation) est retirée à
  // la déconnexion, et ne se rouvre pas d'elle-même ensuite. Le verrou, posé par-dessus, la
  // laisse en place comme les autres fenêtres.
  const [askOpen, setAskOpen] = useState(false);
  if (askOpen && !isAuthenticated) setAskOpen(false);
  const openAsk = useCallback(() => setAskOpen(true), []);
  const closeAsk = useCallback(() => setAskOpen(false), []);

  const syncDialogs = useSyncDialogs(data.syncConflict, !!data.conflict);
  const auth = useAuthSession({
    isAuthenticated,
    setIsAuthenticated,
    data,
    lock,
    addToast,
    dialog,
    openLogoutDialog: syncDialogs.openLogout,
  });
  const nav = useViewState(data.lastView, data.setLastView);
  const { navigate: setView, openLinkedView, openScreen, selectTab, seq } = nav;
  // Accueil tiré vers le bas : reprend un envoi en échec, puis relit Drive.
  const syncNow = async () => {
    data.retrySync();
    await data.checkRemote();
  };
  // Loupe de l'en-tête : la feuille se ferme, puis l'endroit trouvé s'ouvre.
  const [searchOpen, setSearchOpen] = useState(false);
  if (searchOpen && !isAuthenticated) setSearchOpen(false);
  const openSearch = useCallback(() => setSearchOpen(true), []);
  // Mouvement trouvé avec la loupe : le journal l'ouvre dans sa liste.
  const [journalAsked, setJournalAsked] = useState<{ seq: number; target: JournalTarget | null }>({
    seq: 0,
    target: null,
  });
  const journalTaken = useCallback(() => setJournalAsked(j => (j.target ? { ...j, target: null } : j)), []);
  const journal = useMemo(() => ({ ...journalAsked, taken: journalTaken }), [journalAsked, journalTaken]);
  const openJournal = (target: JournalTarget) => {
    setSearchOpen(false);
    setJournalAsked(j => ({ seq: j.seq + 1, target }));
    setView('journal');
  };
  // Mot de finance expliqué : touché dans un texte (glossary/Term) ou trouvé avec la loupe.
  const [word, setWord] = useState<WordId | null>(null);
  if (word && !isAuthenticated) setWord(null);
  const goTo = (t: SearchTarget) => {
    setSearchOpen(false);
    if (t.kind === 'view') setView(t.view);
    else if (t.kind === 'section') {
      openSettingsSection(t.section);
      setView('settings');
    } else if (t.kind === 'word') setWord(t.word);
    else if (t.action === 'pay') {
      requestPaySheet();
      setView('pilot');
    } else
      ({ quickadd: () => openQuickAdd(), transfer: openTransfer, need: openNeed, advance: openAdvance, ask: openAsk })[
        t.action
      ]();
  };
  const lockFlow = useLockFlow({
    lock,
    load: { isLoading: data.isLoadingData, isAuthenticated, loadFailed: data.loadFailed },
    addToast,
    setView,
    logout: auth.logout,
  });
  useDeepLinks(isAuthenticated && !locked, openLinkedView, openQuickAdd);
  const mainRef = useRef<HTMLElement>(null);
  usePreloadScreens(isAuthenticated);
  useSyncToasts(data.lastSave, data.remoteUpdatedAt, addToast);

  // Instantané complet des données (agenda, bilan annuel, projections) : recalculé seulement
  // quand le document change, jamais pour un changement de l'état de synchronisation.
  const fullData = useMemo(() => buildData(), [buildData]);
  const derived = useDerivedData(data.doc, fullData, discreet);
  const screenData = useScreenData(data);
  const actions = useAccountActions(data.doc, data, addToast, dialog);
  const accountForm = useAccountForm();
  // Veille fiscale hebdomadaire (serveur + Workers AI, sinon Gemini) : propositions à valider.
  const fiscalWatch = useFiscalWatch(
    data.geminiApiKey,
    data.doc.fiscalConfig,
    data.doc.accounts,
    isAuthenticated && data.dataShown && !data.isLoadingData && !locked,
  );
  useAppBadge(
    fullData,
    isAuthenticated && !data.isLoadingData && data.dataShown,
    !isAuthenticated && !auth.sessionPending,
  );
  usePersistentStorage(isAuthenticated && data.dataShown);
  useCloudBackup(
    fullData,
    isAuthenticated &&
      !locked &&
      isSettledOnDrive(data.syncStatus, {
        dataShown: data.dataShown,
        offlineCopyShown: !!data.offlineDataAt,
        conflictOpen: data.syncConflict,
        hasLocalBackup: !!data.localBackup,
      }),
  );

  // Données pas encore là (ou rechargées depuis Drive) : la structure de l'app avec des cartes
  // en attente. La copie hors ligne, elle, reste affichée pendant qu'on rejoint Drive.
  // Fichier Drive inutilisable : la fenêtre de choix reste ouverte pendant « Chercher à nouveau ».
  const choosingFile = useSyncExternalStore(data.missingFile.subscribe, data.missingFile.getSnapshot) !== null;
  const booting =
    !choosingFile && ((data.isLoadingData && !data.offlineDataAt) || (!data.dataShown && !data.loadFailed));
  // Onglet masqué (mode solo : « Parents ») : l'endroit retombe sur l'onglet par défaut.
  const hiddenTabs = useMemo<ScreenTab[]>(
    () => (derived.showParentalScreen ? [] : ['parents']),
    [derived.showParentalScreen],
  );
  const place = useMemo(() => visiblePlace(nav.place, hiddenTabs), [nav.place, hiddenTabs]);
  useViewFocus(place, seq, isAuthenticated, mainRef);
  // Toasts et confirmations seulement par-dessus l'app ouverte (jamais sur le verrou).
  useMainUiShown(!locked && isAuthenticated && !booting);

  // Pendant le chargement du verrou : une surface vide, rien des données ni de la session.
  const lockScreen = locked && (
    <React.Suspense fallback={<div className="min-h-screen bg-surface" aria-busy="true" />}>
      <AppLockScreen
        onUnlock={lockFlow.unlock}
        hasUnsyncedChanges={data.hasUnsyncedChanges()}
        resetRequest={lock.resetRequest}
        onRequestReset={lock.requestReset}
        onCancelRequest={lock.cancelResetRequest}
        onForgot={lockFlow.forgotCode}
      />
    </React.Suspense>
  );
  // Verrou à l'ouverture : en tout premier, seul, avant même de décider s'il faut afficher
  // l'écran de connexion ou les données, pour ne jamais laisser filtrer d'information (y
  // compris le simple fait qu'une session Google est déjà active) tant que ce n'est pas
  // déverrouillé.
  if (locked && !lock.revealed) return lockScreen;

  // Verrou revenu une fois l'app affichée : posé PAR-DESSUS, opaque et plein écran, sans rien
  // démonter (saisies, fenêtres et imports en cours sont retrouvés). Derrière, l'app est
  // `inert` et masquée aux lecteurs d'écran : ni clavier, ni pointeur, ni lecture. Toasts et
  // confirmations attendent le déverrouillage (useMainUiShown). Même structure verrouillé ou
  // non : React ne démonte rien en passant de l'un à l'autre.
  return (
    <>
      <div inert={locked} aria-hidden={locked || undefined}>
        {renderApp()}
      </div>
      {locked && (
        <div className="fixed inset-0 z-200 overflow-y-auto overscroll-contain bg-sapin" data-app-lock>
          {lockScreen}
        </div>
      )}
    </>
  );

  function renderApp() {
    // Session enregistrée en cours de vérification : la structure de l'app tout de suite.
    if (!isAuthenticated && auth.sessionPending)
      return <BootSkeleton kind={skeletonOf(startPlace())} message="Ouverture de votre session…" />;
    if (!isAuthenticated) {
      return (
        <LoginScreen
          ready={auth.isApiLoaded}
          apiError={auth.apiError}
          lockResetPending={lock.resetPending}
          onCancelLockReset={lock.cancelReset}
          onLogin={() => void auth.login()}
        />
      );
    }
    if (booting) return <BootSkeleton kind={skeletonOf(startPlace())} />;

    return (
      <LastSaveContext.Provider value={data.lastSave}>
        <GlossaryContext.Provider value={setWord}>
          <AppShell
            place={place}
            onNavigate={setView}
            onOpenScreen={openScreen}
            syncPhase={syncPhase(
              data.syncStatus,
              { conflictOpen: data.syncConflict, hasLocalBackup: !!data.localBackup },
              data.lastSavedAt,
            )}
            lastSavedAt={data.lastSavedAt}
            hasPendingEdits={hasPendingEdits}
            entriesAtRisk={data.entriesAtRisk}
            onRetrySync={data.retrySync}
            onReconnect={() => void auth.reconnect()}
            isDark={isDark}
            onToggleTheme={toggleTheme}
            discreet={discreet}
            onToggleDiscreet={toggleDiscreet}
            onRequestLogout={auth.requestLogout}
            onSearch={openSearch}
            onPullSync={syncNow}
            mainRef={mainRef}
            navAction={
              <>
                {data.doc.accounts.length > 0 && <QuickAddNavButton onClick={() => openQuickAdd()} />}
                <AskNavButton onClick={openAsk} className={data.doc.accounts.length > 0 ? 'mt-3' : ''} />
              </>
            }
            overlays={
              <>
                {/* Ajout rapide flottant (téléphone), masqué là où l'écran a déjà son propre ajout ou
                sa barre d'enregistrement (voir showQuickAddFab). Sur ordinateur : navAction. */}
                {data.doc.accounts.length > 0 && showQuickAddFab(place) && (
                  <QuickAddFab
                    scrollRef={mainRef}
                    resetKey={encodePlace(place)}
                    inPage={quickAddInPage(place)}
                    onClick={() => openQuickAdd()}
                  />
                )}
                {quickAddKind && (
                  <Lazy>
                    <QuickAddModal
                      open
                      accounts={data.doc.accounts}
                      fiscalConfig={data.doc.fiscalConfig}
                      initialKind={quickAddKind}
                      onClose={closeQuickAdd}
                      onSubmit={actions.quickAdd}
                      onTransfer={actions.transfer}
                      onOpenNeed={openNeed}
                      onOpenAdvance={openAdvance}
                      onAddWish={addWish}
                      wishCategories={wishCategoriesOf(data.doc.config.wishCategories)}
                    />
                  </Lazy>
                )}
                {advanceOpen && (
                  <Lazy>
                    <AdvanceSheet
                      people={knownPeople(data.doc.advances)}
                      onSave={addAdvance}
                      onClose={() => setAdvanceOpen(false)}
                    />
                  </Lazy>
                )}
                {needOpen && (
                  <Lazy>
                    <NeedMoneySheet
                      accounts={data.doc.accounts}
                      config={data.doc.config}
                      fiscalConfig={data.doc.fiscalConfig}
                      emergency={derived.emergency}
                      loanReserve={derived.loanReserve}
                      onClose={closeNeed}
                      onRecord={actions.recordNeed}
                      onPlan={actions.planNeed}
                      prefill={needPrefill ?? undefined}
                    />
                  </Lazy>
                )}
                <StableBottomNav
                  place={place}
                  onOpenScreen={openScreen}
                  moreOpen={moreNavOpen}
                  setMoreOpen={setMoreNavOpen}
                  onAsk={openAsk}
                />
                {searchOpen && (
                  <Lazy>
                    <SearchSheet
                      accounts={data.doc.accounts}
                      hasParental={!hiddenTabs.includes('parents')}
                      onClose={() => setSearchOpen(false)}
                      onGo={goTo}
                      onOpenJournal={openJournal}
                      onOpenAccount={a => {
                        setSearchOpen(false);
                        accountForm.setShowForm(false);
                        accountForm.setEditingAccount(a);
                        setView('accounts');
                      }}
                    />
                  </Lazy>
                )}
                {word && (
                  <Lazy>
                    <GlossarySheet
                      wordId={word}
                      onClose={() => setWord(null)}
                      data={fullData}
                      taxEstimate={derived.taxEstimate}
                      emergency={derived.emergency}
                    />
                  </Lazy>
                )}
                {askOpen && (
                  <Lazy>
                    <AskPeculeSheet
                      data={fullData}
                      geminiApiKey={data.geminiApiKey}
                      taxEstimate={derived.taxEstimate}
                      monthPlan={derived.monthPlan}
                      onClose={closeAsk}
                      onOpenSettings={section => {
                        openSettingsSection(section);
                        setView('settings');
                      }}
                    />
                  </Lazy>
                )}
                {/* Une fois après chaque mise à jour : ce qui a changé. */}
                {showWhatsNew && (
                  <Lazy>
                    <WhatsNewModal isNewUser={data.doc.accounts.length === 0} />
                  </Lazy>
                )}
                {/* Première ouverture après la restitution aux parents : une page à lire, une seule fois. */}
                {!showWhatsNew && data.dataShown && !data.isLoadingData && (
                  <SoloWelcomeHost restitution={data.doc.parentalRestitution} accounts={data.doc.accounts} />
                )}
                {window.location.hostname.endsWith('.github.io') && (
                  <Lazy>
                    <MovedNotice />
                  </Lazy>
                )}
                <SyncDialogsHost data={data} dialogs={syncDialogs} addToast={addToast} onLogout={auth.logout} />
              </>
            }
          >
            <SyncBanners
              data={data}
              shown={fullData}
              onReconnect={() => void auth.reconnect()}
              onOpenConflict={syncDialogs.openConflict}
            />
            <BackupDeletionNotice
              active={data.dataShown && !data.isLoadingData}
              onOpenSettings={() => setView('settings')}
            />
            {/* Rien n'a pu être chargé : aucun écran sur un document vide (il se remplirait, s'exporterait
              ou partirait en sauvegarde comme si c'étaient vos données). */}
            {!data.dataShown ? (
              <NoDataScreen />
            ) : (
              <ScreenRouter
                key={discreet ? 'montants-masques' : 'montants'}
                place={place}
                setView={setView}
                onSelectTab={selectTab}
                hiddenTabs={hiddenTabs}
                data={screenData}
                derived={derived}
                actions={actions}
                fiscalWatch={fiscalWatch}
                accountForm={accountForm}
                onSignedOutEverywhere={auth.signedOutEverywhere}
                onRequestLogout={auth.requestLogout}
                shareMarker={shareMarker}
                shareReady={data.dataShown && !data.isLoadingData}
                onShareDone={endShare}
                onAddMovement={openMovement}
                journal={journal}
                onOpenTransfer={openTransfer}
                onOpenNeed={openNeed}
                onBuyWish={openNeedFor}
              />
            )}
          </AppShell>
        </GlossaryContext.Provider>
      </LastSaveContext.Provider>
    );
  }
};

const App: React.FC = () => (
  <UiProviders>
    <AppRoot />
  </UiProviders>
);

export default App;
