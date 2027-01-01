// @vitest-environment jsdom
// Routeur des écrans : chaque endroit montre son écran, les gestes partent au bon destinataire, et un écran en panne ou en attente le dit.
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ComponentProps, ComponentType } from 'react';
import { ScreenRouter } from './ScreenRouter';
import type { ScreenData } from './screenData';
import { useDerivedData } from './useDerivedData';
import { useAccountActions, type AccountActions } from './useAccountActions';
import { lazyWithRetry } from '../components/ErrorBoundary';
import type { Place, ScreenTab } from '../navigation';
import type { FiscalWatch } from '../hooks/useFiscalWatch';
import type { FiscalProposal } from '../lib/fiscalWatch';
import { storageKey } from '../lib/storageKeys';
import { must } from '../lib/must';
import { migrate } from '../lib/schema';
import { makeAccount, makeDoc } from '../test/factories';
import type { Dashboard } from '../components/Dashboard';
import type { AccountUpdate } from '../components/AccountUpdate';
import type { AccountsView } from '../components/AccountsView';
import type { Journal } from '../components/Journal';
import type { ParentalShare } from '../components/ParentalShare';
import type { Agenda } from '../components/Agenda';
import type { Settings } from '../components/Settings';
import type { StatementImport } from '../components/StatementImport';
import type { ShareTargetHost } from '../components/share/ShareTargetHost';
import type { RateChangesSheet } from '../components/rates/RateChangesSheet';
import type { AddToast, DialogApi } from './UiProviders';

/** Ce que chaque doublure a reçu au dernier rendu, et les écrans remplacés le temps d'un essai. */
const h = vi.hoisted(() => ({
  Dashboard: vi.fn<(p: ComponentProps<typeof Dashboard>) => void>(),
  AccountUpdate: vi.fn<(p: ComponentProps<typeof AccountUpdate>) => void>(),
  AccountsView: vi.fn<(p: ComponentProps<typeof AccountsView>) => void>(),
  Journal: vi.fn<(p: ComponentProps<typeof Journal>) => void>(),
  ParentalShare: vi.fn<(p: ComponentProps<typeof ParentalShare>) => void>(),
  Agenda: vi.fn<(p: ComponentProps<typeof Agenda>) => void>(),
  Settings: vi.fn<(p: ComponentProps<typeof Settings>) => void>(),
  StatementImport: vi.fn<(p: ComponentProps<typeof StatementImport>) => void>(),
  ShareTargetHost: vi.fn<(p: ComponentProps<typeof ShareTargetHost>) => void>(),
  RateChangesSheet: vi.fn<(p: ComponentProps<typeof RateChangesSheet>) => void>(),
  override: new Map<string, ComponentType>(),
  addToast: vi.fn<AddToast>(() => 'id'),
  openSettingsSection: vi.fn(),
}));

vi.mock('./screens', async importOriginal => {
  const actual = await importOriginal<typeof import('./screens')>();
  // Les feuilles communes restent les vraies : ce sont elles qui sont essayées, pas seulement ce qu'elles montrent.
  const REAL = ['Lazy', 'ViewLoader', 'RatesSheet', 'ClosingSheet', 'StatementSheet', 'ShareSheet'];
  const spies = new Map<string, unknown>(Object.entries(h));
  const stubs = Object.keys(actual)
    .filter(name => /^[A-Z]/.test(name) && !REAL.includes(name))
    .map(name => {
      const spy = spies.get(name);
      const Stub = (props: object) => {
        const Other = h.override.get(name);
        if (Other) return <Other />;
        if (typeof spy === 'function') spy(props);
        return <div data-testid={name} />;
      };
      return [name, Stub] as const;
    });
  return { ...actual, ...Object.fromEntries(stubs) };
});
vi.mock('./UiProviders', () => ({
  useAddToast: () => h.addToast,
  useDialog: () => ({ open: vi.fn(), confirm: vi.fn() }),
}));
vi.mock('../components/settings/sections', async importOriginal => ({
  ...(await importOriginal<typeof import('../components/settings/sections')>()),
  openSettingsSection: h.openSettingsSection,
}));

const doc = migrate(
  makeDoc({
    accounts: [makeAccount({ id: 'a', name: 'Livret A', totalAmount: 1000, ownedAmount: 1000 })],
  }),
);

const makeData = (): ScreenData => ({
  doc,
  geminiApiKey: '',
  setGeminiApiKey: vi.fn(),
  setAccounts: vi.fn(),
  setExpenses: vi.fn(),
  setPayslips: vi.fn(),
  setRecurringMovements: vi.fn(),
  setSubscriptions: vi.fn(),
  setDonations: vi.fn(),
  setAdvances: vi.fn(),
  setLoan: vi.fn(),
  setBankFees: vi.fn(),
  setWishes: vi.fn(),
  setActivePayslipId: vi.fn(),
  setFiscalConfig: vi.fn(),
  updateWorkBenefits: vi.fn(),
  patchConfig: vi.fn(),
  importData: vi.fn<ScreenData['importData']>(),
  recoverSetAside: vi.fn<ScreenData['recoverSetAside']>(),
  listDriveBackups: vi.fn<ScreenData['listDriveBackups']>(),
  restoreDriveBackup: vi.fn<ScreenData['restoreDriveBackup']>(),
  listSetAsideVersions: vi.fn<ScreenData['listSetAsideVersions']>(),
  clearSetAsideVersions: vi.fn<ScreenData['clearSetAsideVersions']>(),
  currentData: () => doc,
});

const proposal = (key: string): FiscalProposal => ({
  key,
  label: key,
  current: '1,7 %',
  proposed: '1,5 %',
  apply: s => s,
  ...(key.startsWith('rate.')
    ? {
        rate: {
          group: 'livretA',
          groupLabel: 'Livret A et LDDS',
          from: 'Livret A 1,7 %',
          value: 1.5,
          effectiveDate: '2027-02-01',
        },
      }
    : {}),
});

const makeWatch = (proposals: FiscalProposal[] = []): FiscalWatch => ({
  proposals,
  running: false,
  runningVia: undefined,
  run: vi.fn(async () => {}),
  dismiss: vi.fn(),
  restore: vi.fn(),
  checkedAt: undefined,
  source: undefined,
  serverReport: undefined,
  refusedScale: undefined,
  lastAttemptAt: undefined,
  lastError: undefined,
  hasKey: false,
  canRun: false,
});

type RouterProps = ComponentProps<typeof ScreenRouter>;

const setup = (place: Place, over: Partial<RouterProps> = {}, actionsOver: Partial<AccountActions> = {}) => {
  const data = makeData();
  const derived = renderHook(() => useDerivedData(doc, doc)).result.current;
  const dialog = { open: vi.fn<DialogApi['open']>(), confirm: vi.fn<DialogApi['confirm']>() };
  const real = renderHook(() =>
    useAccountActions(
      doc,
      { ...data, setClosedAccounts: vi.fn(), setPays: vi.fn(), setParentalRestitution: vi.fn(), exportData: vi.fn() },
      h.addToast,
      dialog,
    ),
  ).result.current;
  const hidden: ScreenTab[] = [];
  const props: RouterProps = {
    place,
    setView: vi.fn(),
    onSelectTab: vi.fn(),
    hiddenTabs: hidden,
    data,
    derived,
    actions: { ...real, ...actionsOver },
    fiscalWatch: makeWatch(),
    accountForm: { editingAccount: undefined, setEditingAccount: vi.fn(), showForm: false, setShowForm: vi.fn() },
    onSignedOutEverywhere: vi.fn(),
    onRequestLogout: vi.fn(),
    shareMarker: null,
    shareReady: false,
    onShareDone: vi.fn(),
    journal: { seq: 0, target: null, taken: vi.fn() },
    onOpenTransfer: vi.fn(),
    ...over,
  };
  const view = render(<ScreenRouter {...props} />);
  const go = (next: Place) => view.rerender(<ScreenRouter {...props} place={next} />);
  return { ...view, props, data, go };
};

/** Props reçues par une doublure à son dernier rendu. */
const last = <P,>(spy: { mock: { lastCall?: [P] } }): P => must(spy.mock.lastCall, 'écran affiché')[0];

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.clearAllMocks();
  h.override.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('ScreenRouter : un endroit, un écran', () => {
  it.each<[Place, string]>([
    [{ screen: 'dashboard' }, 'Dashboard'],
    [{ screen: 'update' }, 'AccountUpdate'],
    [{ screen: 'settings' }, 'Settings'],
    [{ screen: 'accounts', tab: 'balances' }, 'AccountsView'],
    [{ screen: 'accounts', tab: 'movements' }, 'Journal'],
    [{ screen: 'accounts', tab: 'parents' }, 'ParentalShare'],
    [{ screen: 'pilot', tab: 'month' }, 'AssistantPilot'],
    [{ screen: 'pilot', tab: 'subscriptions' }, 'Subscriptions'],
    [{ screen: 'pilot', tab: 'payslips' }, 'Payslips'],
    [{ screen: 'pilot', tab: 'wishes' }, 'Wishes'],
    [{ screen: 'analyses', tab: 'evolution' }, 'History'],
    [{ screen: 'analyses', tab: 'yield' }, 'Yield'],
    [{ screen: 'analyses', tab: 'agenda' }, 'Agenda'],
    [{ screen: 'analyses', tab: 'simulator' }, 'Simulator'],
    [{ screen: 'taxes', tab: 'donations' }, 'Donations'],
    [{ screen: 'taxes', tab: 'calendar' }, 'FiscalCalendar'],
  ])('%o affiche %s et lui seul', async (place, name) => {
    setup(place);
    expect(await screen.findByTestId(name)).toBeTruthy();
    const screens = ['Dashboard', 'AccountUpdate', 'Settings', 'AccountsView', 'Journal', 'ParentalShare'];
    for (const other of screens.filter(s => s !== name)) expect(screen.queryByTestId(other)).toBeNull();
  });

  it('un onglet masqué ne figure pas dans la barre', () => {
    setup({ screen: 'accounts', tab: 'balances' }, { hiddenTabs: ['parents'] });
    expect(screen.getAllByRole('tab').map(t => t.textContent)).toEqual(['Soldes', 'Mouvements']);
  });
});

describe('ScreenRouter : les gestes partent au bon endroit', () => {
  it("Accueil : « Importer mon avis » ouvre la carte de l'avis, les autres liens leur écran", () => {
    const { props } = setup({ screen: 'dashboard' });
    const home = last(h.Dashboard);
    act(() => home.actions?.navigate?.('settings'));
    expect(h.openSettingsSection).toHaveBeenCalledWith('tax-notice');
    expect(props.setView).toHaveBeenLastCalledWith('settings');
    act(() => home.actions?.navigate?.('update'));
    expect(props.setView).toHaveBeenLastCalledWith('update');
    expect(home.actions?.deleteAccount).toBe(props.actions.deleteAccount);
  });

  it('Accueil : « Ajouter un compte » ouvre Comptes avec un formulaire vierge', () => {
    const { props } = setup({ screen: 'dashboard' });
    act(() => last(h.Dashboard).actions?.addAccount?.());
    expect(props.setView).toHaveBeenCalledWith('accounts');
    expect(props.accountForm.setEditingAccount).toHaveBeenCalledWith(undefined);
    expect(props.accountForm.setShowForm).toHaveBeenCalledWith(true);
  });

  it.each([true, false])('formulaire de compte : fermé seulement si le compte est enregistré (%s)', saved => {
    const saveAccount = vi.fn(() => saved);
    const { props } = setup({ screen: 'accounts', tab: 'balances' }, {}, { saveAccount });
    const account = must(doc.accounts[0], 'compte');
    act(() => last(h.AccountsView).handleSaveAccount(account));
    expect(saveAccount).toHaveBeenCalledWith(account, undefined);
    expect(props.accountForm.setShowForm).toHaveBeenCalledTimes(saved ? 1 : 0);
  });

  it('les annulations et suppressions des écrans sont celles des actions sur les comptes', () => {
    const { props, go } = setup({ screen: 'accounts', tab: 'movements' });
    expect(last(h.Journal).onDeleteMovement).toBe(props.actions.deleteMovement);
    go({ screen: 'accounts', tab: 'parents' });
    expect(last(h.ParentalShare).onUndoRestitution).toBe(props.actions.undoRestitution);
    go({ screen: 'settings' });
    expect(last(h.Settings).onUndoImport).toBe(props.data.recoverSetAside);
    act(() => last(h.Settings).onRequestLogout?.());
    expect(props.onRequestLogout).toHaveBeenCalledWith(true);
  });

  it('Agenda : un lien inconnu ne mène nulle part, les Paramètres ouvrent la fiscalité', () => {
    const { props } = setup({ screen: 'analyses', tab: 'agenda' });
    act(() => last(h.Agenda).onOpen?.('pas-un-écran'));
    expect(props.setView).not.toHaveBeenCalled();
    act(() => last(h.Agenda).onOpen?.('settings'));
    expect(h.openSettingsSection).toHaveBeenCalledWith('fiscal');
    expect(props.setView).toHaveBeenCalledWith('settings');
  });

  it('Actualiser : la lecture d’un relevé s’ouvre par-dessus et se referme', async () => {
    setup({ screen: 'update' });
    expect(screen.queryByTestId('StatementImport')).toBeNull();
    act(() => last(h.AccountUpdate).onReadStatement?.());
    expect(await screen.findByTestId('StatementImport')).toBeTruthy();
    act(() => last(h.StatementImport).onClose());
    expect(screen.queryByTestId('StatementImport')).toBeNull();
  });

  it('partage reçu : facture vers les abonnements, fiche de paie vers les fiches', async () => {
    const { props } = setup({ screen: 'dashboard' }, { shareMarker: '1', shareReady: true });
    await screen.findByTestId('ShareTargetHost');
    const file = new File(['x'], 'x.pdf');
    act(() => last(h.ShareTargetHost).onBill(file));
    expect(props.setView).toHaveBeenLastCalledWith('subscriptions');
    act(() => last(h.ShareTargetHost).onPayslip(file));
    expect(props.setView).toHaveBeenLastCalledWith('payslips');
  });
});

describe('ScreenRouter : les taux ont changé', () => {
  const rate = proposal('rate.livretA');
  const openSheet = async (actionsOver: Partial<AccountActions> = {}) => {
    const fiscalWatch = makeWatch([rate]);
    const view = setup({ screen: 'dashboard' }, { fiscalWatch }, actionsOver);
    act(() => last(h.Dashboard).actions?.openRateChanges?.());
    await screen.findByTestId('RateChangesSheet');
    return { ...view, fiscalWatch };
  };
  const input = { groups: [{ key: 'livretA', rate: 1.5, date: '2027-02-01' }], accounts: [] };

  it('un taux de livret passe par la feuille, pas par la carte de la veille', async () => {
    await openSheet();
    expect(screen.queryByTestId('FiscalWatchCard')).toBeNull();
    expect(last(h.RateChangesSheet).proposals).toEqual([rate.rate]);
  });

  it('une autre proposition reste dans la carte de la veille sur l’Accueil', () => {
    setup({ screen: 'dashboard' }, { fiscalWatch: makeWatch([proposal('ceiling.livretA')]) });
    expect(screen.getByTestId('FiscalWatchCard')).toBeTruthy();
  });

  it('« Ignorer » écarte les taux et « Annuler » les rétablit', async () => {
    const { fiscalWatch } = await openSheet();
    act(() => last(h.RateChangesSheet).onIgnore?.());
    expect(fiscalWatch.dismiss).toHaveBeenCalledTimes(1);
    const toast = must(h.addToast.mock.lastCall, 'message')[0];
    expect(toast.message).toBe('Nouveau taux ignoré');
    act(() => toast.action?.onClick());
    expect(fiscalWatch.restore).toHaveBeenCalledWith([rate]);
  });

  it('taux appliqués : proposition retirée, et remise en attente si on annule', async () => {
    const applyRates = vi.fn<AccountActions['applyRates']>(() => null);
    const { fiscalWatch } = await openSheet({ applyRates });
    act(() => {
      last(h.RateChangesSheet).onApply(input);
    });
    expect(fiscalWatch.dismiss).toHaveBeenCalledTimes(1);
    expect(fiscalWatch.restore).not.toHaveBeenCalled();
    act(() => must(applyRates.mock.lastCall, 'application')[1]?.());
    expect(fiscalWatch.restore).toHaveBeenCalledWith([rate]);
  });

  it('taux refusés : la proposition reste, avec la raison rendue à la feuille', async () => {
    const { fiscalWatch } = await openSheet({ applyRates: () => 'Taux refusé.' });
    let refused: string | null = null;
    act(() => {
      refused = last(h.RateChangesSheet).onApply(input);
    });
    expect(refused).toBe('Taux refusé.');
    expect(fiscalWatch.dismiss).not.toHaveBeenCalled();
  });
});

describe('ScreenRouter : attente et pannes', () => {
  const Ready = () => <p>Écran arrivé</p>;

  it('en attendant le code d’un écran : squelette, onglets déjà là', async () => {
    let arrive = () => {};
    h.override.set(
      'History',
      lazyWithRetry(
        () =>
          new Promise<{ default: typeof Ready }>(resolve => {
            arrive = () => resolve({ default: Ready });
          }),
      ),
    );
    setup({ screen: 'analyses', tab: 'evolution' });
    expect(screen.getByLabelText('Chargement').getAttribute('aria-busy')).toBe('true');
    expect(screen.getAllByRole('tab')).toHaveLength(4);
    await act(async () => arrive());
    expect(await screen.findByText('Écran arrivé')).toBeTruthy();
    expect(screen.queryByLabelText('Chargement')).toBeNull();
  });

  it('écran jamais chargé et pas de réseau : dit tel quel, « Réessayer » le charge', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    let reachable = false;
    h.override.set(
      'Journal',
      lazyWithRetry(async () => {
        if (!reachable) throw new Error('Failed to fetch');
        return { default: Ready };
      }),
    );
    setup({ screen: 'accounts', tab: 'movements' });
    expect(await screen.findByText('Pas de réseau')).toBeTruthy();
    expect(screen.getAllByRole('tab')).toHaveLength(3);
    reachable = true;
    online.mockReturnValue(true);
    await act(async () => screen.getByRole('button', { name: 'Réessayer' }).click());
    expect(await screen.findByText('Écran arrivé')).toBeTruthy();
  });

  it('module qui ne se charge plus : message et « Recharger », effacé en changeant d’onglet', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    // La page vient déjà d'être rechargée pour cela : pas de second rechargement.
    sessionStorage.setItem(storageKey('chunkReloadAt'), String(Date.now()));
    h.override.set(
      'Agenda',
      lazyWithRetry(async (): Promise<{ default: typeof Ready }> => {
        throw new Error('module introuvable');
      }),
    );
    const { go } = setup({ screen: 'analyses', tab: 'agenda' });
    expect(await screen.findByText("Cet écran n'a pas pu s'afficher", {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Recharger' })).toBeTruthy();
    go({ screen: 'analyses', tab: 'yield' });
    expect(await screen.findByTestId('Yield')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
