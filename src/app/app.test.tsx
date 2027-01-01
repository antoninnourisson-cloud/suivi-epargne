// @vitest-environment jsdom
// Morceaux d'App (src/app) : liens directs, écran courant, indicateur de synchronisation,
// actions sur les données (confirmation, toast, annulation) et écran mémoïsé (pas de rendu
// inutile quand seul App change).
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { lazy, Suspense, useState } from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { emptyData } from '../lib/schema';
import { AccountType, type AppDoc, type PayRecord, type PayslipRecord, type SavingsAccount } from '../types';
import { stripParam, useDeepLinks, useViewFocus, useViewState } from './useAppNavigation';
import { clearRequestedSection, OPEN_SECTION_EVENT, peekRequestedSection } from '../components/settings/sections';
import { OPEN_PAY_SHEET_EVENT, takePaySheetRequest } from '../components/pilot/paySheetRequest';
import { syncLabel, syncTitle } from './SyncStatus';
import { useAccountActions } from './useAccountActions';
import { UiProviders, useAddToast, useDialog, useMainUiShown, type AddToast, type DialogApi } from './UiProviders';

const renders: Record<string, number> = {};
const lastProps: Record<string, Record<string, unknown>> = {};
vi.mock('./screens', () => {
  const stub = (name: string) => (props: Record<string, unknown>) => {
    renders[name] = (renders[name] ?? 0) + 1;
    lastProps[name] = props;
    return <div data-testid={name} />;
  };
  const names = [
    'AccountUpdate',
    'AccountsView',
    'AdvancesCard',
    'Agenda',
    'AskPeculeEntry',
    'AssistantPilot',
    'CloudBackupPanel',
    'Dashboard',
    'Donations',
    'DriveBackupsPanel',
    'FiscalCalendar',
    'FiscalWatchCard',
    'History',
    'Journal',
    'LoanCard',
    'LowPointCard',
    'MotivationSettings',
    'ParentalShare',
    'Payslips',
    'SearchSheet',
    'ServerSecurityPanel',
    'DataCheckPanel',
    'SetAsideVersionsPanel',
    'Settings',
    'ShareTargetHost',
    'Simulator',
    'SoloPlanCard',
    'Subscriptions',
    'TaxNoticePanel',
    'TaxReturnHelper',
    'WithholdingCard',
    'SalaryPowerCard',
    'GlossarySheet',
    'JobOffersCard',
    'TrustedPagePanel',
    'TransferManager',
    'Wishes',
    'Yield',
    'ViewLoader',
  ];
  return {
    ...Object.fromEntries(names.map(n => [n, stub(n)])),
    // La vraie feuille de partage : c'est son aiguillage qui est essayé.
    ShareSheet: lazy(() => import('./routes/RouterSheets').then(m => ({ default: m.ShareSheet }))),
    Lazy: ({ children }: { children: React.ReactNode }) => <Suspense fallback={null}>{children}</Suspense>,
  };
});
import { ScreenRouter } from './ScreenRouter';
import type { AccountFormState, ScreenData } from './screenData';
import { placeOf, type Place, type ScreenTab } from '../navigation';
import type { DerivedData } from './useDerivedData';
import type { AccountActions } from './useAccountActions';
import type { FiscalWatch } from '../hooks/useFiscalWatch';

afterEach(() => {
  cleanup();
  window.history.replaceState({}, '', '/');
});

describe('liens directs', () => {
  it('stripParam retire un seul paramètre de l’adresse', () => {
    window.history.replaceState({}, '', '/?view=pilot&demo=1');
    stripParam('view');
    expect(window.location.search).toBe('?demo=1');
    stripParam('demo');
    expect(window.location.search).toBe('');
  });

  it('ajout rapide et écran demandés : traités une fois prêt, puis retirés de l’adresse', () => {
    window.history.replaceState({}, '', '/?action=quickadd&view=history&demo=1');
    const openView = vi.fn();
    const openQuickAdd = vi.fn();
    const { rerender } = renderHook(({ ready }) => useDeepLinks(ready, openView, openQuickAdd), {
      initialProps: { ready: false },
    });
    expect(openQuickAdd).not.toHaveBeenCalled();
    expect(openView).not.toHaveBeenCalled();
    rerender({ ready: true });
    expect(openQuickAdd).toHaveBeenCalledTimes(1);
    expect(openView).toHaveBeenCalledWith('history');
    expect(window.location.search).toBe('?demo=1');
  });

  it('« Faire un virement » (`?action=transfer`) : la feuille du bouton « Mouvement » sur Virement', () => {
    window.history.replaceState({}, '', '/?action=transfer');
    const openQuickAdd = vi.fn();
    renderHook(() => useDeepLinks(true, vi.fn(), openQuickAdd));
    expect(openQuickAdd).toHaveBeenCalledWith('TRANSFER');
    expect(window.location.search).toBe('');
  });

  it('« Noter une envie » (`?action=wish`) : la feuille du bouton « Mouvement » sur Envie', () => {
    window.history.replaceState({}, '', '/?action=wish');
    const openQuickAdd = vi.fn();
    renderHook(() => useDeepLinks(true, vi.fn(), openQuickAdd));
    expect(openQuickAdd).toHaveBeenCalledWith('WISH');
    expect(window.location.search).toBe('');
  });

  it('« J’ai reçu ma paie » (raccourci, notification) : Pilotage et rituel demandés, adresse nettoyée', () => {
    const onRequest = vi.fn();
    window.addEventListener(OPEN_PAY_SHEET_EVENT, onRequest);
    window.history.replaceState({}, '', '/?view=pilot&action=pay');
    const openView = vi.fn();
    renderHook(() => useDeepLinks(true, openView, () => {}));
    expect(openView).toHaveBeenCalledWith('pilot');
    expect(onRequest).toHaveBeenCalledTimes(1);
    expect(window.location.search).toBe('');
    // La demande attend le Pilotage, servie une seule fois.
    expect(takePaySheetRequest()).toBe(true);
    expect(takePaySheetRequest()).toBe(false);
    // Sans écran : le Pilotage s'ouvre quand même.
    window.history.replaceState({}, '', '/?action=pay');
    const openView2 = vi.fn();
    renderHook(() => useDeepLinks(true, openView2, () => {}));
    expect(openView2).toHaveBeenCalledWith('pilot');
    expect(takePaySheetRequest()).toBe(true);
    window.removeEventListener(OPEN_PAY_SHEET_EVENT, onRequest);
  });

  it('ancienne clé ou écran, avec `&tab=` facultatif : transmis, puis retirés de l’adresse', () => {
    window.history.replaceState({}, '', '/?view=taxes&tab=calendar');
    const openView = vi.fn();
    renderHook(() => useDeepLinks(true, openView, () => {}));
    expect(openView).toHaveBeenCalledWith('taxes', 'calendar');
    expect(window.location.search).toBe('');
  });

  it('écran inconnu de cette version : le lien reste dans l’adresse pour la version suivante', () => {
    window.history.replaceState({}, '', '/?view=ecran-futur');
    const openView = vi.fn();
    renderHook(() => useDeepLinks(true, openView, () => {}));
    expect(openView).not.toHaveBeenCalled();
    expect(window.location.search).toBe('?view=ecran-futur');
  });

  describe('message du service worker (app déjà ouverte)', () => {
    const sw = new EventTarget();
    beforeEach(() => {
      Object.defineProperty(navigator, 'serviceWorker', { value: sw, configurable: true });
    });
    afterEach(() => {
      cleanup();
      Reflect.deleteProperty(navigator, 'serviceWorker');
    });
    it('ouvre l’écran demandé, avec l’année de « Votre année »', () => {
      const openView = vi.fn();
      const onYear = vi.fn();
      window.addEventListener('pecule:open-year', onYear);
      renderHook(() => useDeepLinks(false, openView, () => {}));
      act(() => {
        sw.dispatchEvent(new MessageEvent('message', { data: { type: 'open-view', view: 'history', year: '2026' } }));
      });
      expect(openView).toHaveBeenCalledWith('history');
      expect(window.location.search).toBe('?year=2026');
      expect((onYear.mock.calls[0][0] as CustomEvent).detail).toBe(2026);
      act(() => {
        sw.dispatchEvent(new MessageEvent('message', { data: { type: 'open-view', view: 'inconnu' } }));
      });
      expect(openView).toHaveBeenCalledTimes(1);
      window.removeEventListener('pecule:open-year', onYear);
    });

    it('alerte de sécurité : ouvre Paramètres et la carte demandée (une carte inconnue est ignorée)', () => {
      const openView = vi.fn();
      const onSection = vi.fn();
      window.addEventListener(OPEN_SECTION_EVENT, onSection);
      renderHook(() => useDeepLinks(false, openView, () => {}));
      act(() => {
        sw.dispatchEvent(
          new MessageEvent('message', { data: { type: 'open-view', view: 'settings', section: 'account' } }),
        );
      });
      expect(openView).toHaveBeenCalledWith('settings');
      expect(peekRequestedSection()).toBe('account');
      expect((onSection.mock.calls[0][0] as CustomEvent).detail).toBe('account');
      clearRequestedSection();
      act(() => {
        sw.dispatchEvent(
          new MessageEvent('message', { data: { type: 'open-view', view: 'settings', section: 'inconnue' } }),
        );
      });
      expect(openView).toHaveBeenCalledTimes(2);
      expect(peekRequestedSection()).toBeNull();
      // La section n'est servie que pour Paramètres.
      act(() => {
        sw.dispatchEvent(
          new MessageEvent('message', { data: { type: 'open-view', view: 'history', section: 'data' } }),
        );
      });
      expect(peekRequestedSection()).toBeNull();
      expect(onSection).toHaveBeenCalledTimes(1);
      window.removeEventListener(OPEN_SECTION_EVENT, onSection);
    });

    it('notification de paie : le Pilotage et le rituel', () => {
      const openView = vi.fn();
      renderHook(() => useDeepLinks(false, openView, () => {}));
      act(() => {
        sw.dispatchEvent(new MessageEvent('message', { data: { type: 'open-view', view: 'pilot', action: 'pay' } }));
      });
      expect(openView).toHaveBeenCalledWith('pilot');
      expect(takePaySheetRequest()).toBe(true);
      // Une autre action, ou un autre écran, ne demande rien.
      act(() => {
        sw.dispatchEvent(new MessageEvent('message', { data: { type: 'open-view', view: 'history', action: 'pay' } }));
      });
      expect(takePaySheetRequest()).toBe(false);
    });
  });
});

describe('écran courant', () => {
  beforeEach(() => localStorage.clear());

  it('le dernier endroit enregistré remplace l’Accueil, et chaque changement est mémorisé', () => {
    const setLastView = vi.fn();
    const { result, rerender } = renderHook(({ last }) => useViewState(last, setLastView), {
      initialProps: { last: 'dashboard' },
    });
    rerender({ last: 'pilot/payslips' });
    expect(result.current.place).toEqual({ screen: 'pilot', tab: 'payslips' });
    act(() => result.current.navigate('journal'));
    expect(result.current.place).toEqual({ screen: 'accounts', tab: 'movements' });
    expect(setLastView).toHaveBeenLastCalledWith('accounts/movements');
    // Ailleurs que sur l'Accueil, un nouveau `lastView` ne déplace pas l'utilisateur.
    rerender({ last: 'yield' });
    expect(result.current.place).toEqual({ screen: 'accounts', tab: 'movements' });
  });

  it('ancien `lastView` (fichier d’une version précédente, sur Drive) : relu par la table d’alias', () => {
    const { result, rerender } = renderHook(({ last }) => useViewState(last, () => {}), {
      initialProps: { last: 'dashboard' },
    });
    rerender({ last: 'subscriptions' });
    expect(result.current.place).toEqual({ screen: 'pilot', tab: 'subscriptions' });
  });

  it('un lien direct l’emporte sur le dernier endroit enregistré', () => {
    const { result, rerender } = renderHook(({ last }) => useViewState(last, () => {}), {
      initialProps: { last: 'dashboard' },
    });
    act(() => result.current.openLinkedView('update'));
    act(() => result.current.navigate('dashboard'));
    rerender({ last: 'pilot' });
    expect(result.current.place).toEqual({ screen: 'dashboard' });
  });

  it('onglet mémorisé : rouvert par les menus (openScreen), jamais par un lien (navigate)', () => {
    const { result } = renderHook(() => useViewState('dashboard', () => {}));
    act(() => result.current.navigate('pilot'));
    act(() => result.current.selectTab('subscriptions'));
    act(() => result.current.navigate('dashboard'));
    act(() => result.current.openScreen('pilot'));
    expect(result.current.place).toEqual({ screen: 'pilot', tab: 'subscriptions' });
    act(() => result.current.navigate('dashboard'));
    act(() => result.current.navigate('pilot'));
    expect(result.current.place).toEqual({ screen: 'pilot', tab: 'month' });
    // Un écran jamais ouvert : son premier onglet. Un onglet d'un autre écran est ignoré.
    act(() => result.current.openScreen('analyses'));
    expect(result.current.place).toEqual({ screen: 'analyses', tab: 'evolution' });
    act(() => result.current.selectTab('month'));
    expect(result.current.place).toEqual({ screen: 'analyses', tab: 'evolution' });
  });

  it('Pilotage mémorisé sur Abonnements, puis ?action=pay : Pilotage › Ce mois et la feuille de paie', () => {
    const { result } = renderHook(() => useViewState('dashboard', () => {}));
    act(() => result.current.openScreen('pilot'));
    act(() => result.current.selectTab('subscriptions'));
    act(() => result.current.navigate('dashboard'));
    window.history.replaceState({}, '', '/?action=pay');
    renderHook(() => useDeepLinks(true, result.current.openLinkedView, () => {}));
    expect(result.current.place).toEqual({ screen: 'pilot', tab: 'month' });
    expect(takePaySheetRequest()).toBe(true);
    // Même chose avec l'écran dans le lien, et un onglet demandé qui n'est pas celui de la paie.
    act(() => result.current.openScreen('dashboard'));
    window.history.replaceState({}, '', '/?view=pilot&tab=subscriptions&action=pay');
    renderHook(() => useDeepLinks(true, result.current.openLinkedView, () => {}));
    expect(result.current.place).toEqual({ screen: 'pilot', tab: 'month' });
    expect(takePaySheetRequest()).toBe(true);
    expect(window.location.search).toBe('');
  });

  it('onglet changé : le focus ne bouge pas ; écran changé : compteur de navigation avancé', () => {
    const { result } = renderHook(() => useViewState('dashboard', () => {}));
    act(() => result.current.navigate('pilot'));
    const seq = result.current.seq;
    act(() => result.current.selectTab('payslips'));
    expect(result.current.seq).toBe(seq);
    act(() => result.current.navigate('subscriptions'));
    expect(result.current.seq).toBe(seq + 1);
    // Même endroit : rien ne change (pas de focus volé).
    act(() => result.current.navigate('subscriptions'));
    expect(result.current.seq).toBe(seq + 1);
  });

  it('titre de l’onglet du navigateur : écran et onglet', () => {
    const main = { current: null };
    const { rerender } = renderHook(({ place }) => useViewFocus(place, 0, true, main), {
      initialProps: { place: { screen: 'accounts', tab: 'movements' } as Place },
    });
    expect(document.title).toBe('Comptes · Mouvements · Pécule');
    rerender({ place: { screen: 'dashboard' } });
    expect(document.title).toBe('Accueil · Pécule');
  });
});

describe('indicateur de synchronisation', () => {
  it('libellé complet (barre latérale) ou court (en-tête mobile)', () => {
    const at = new Date(2026, 9, 20, 9, 5);
    expect(syncLabel({ kind: 'saved', at }, 'full')).toBe('Sur Drive à 09:05');
    expect(syncLabel({ kind: 'saved', at }, 'short')).toBe('09:05');
    expect(syncLabel({ kind: 'error', info: { reason: 'server', transient: true } }, 'full')).toBe('Erreur sync');
    expect(syncLabel({ kind: 'error', info: { reason: 'server', transient: true } }, 'short')).toBe('Erreur');
    expect(syncLabel({ kind: 'idle' }, 'full')).toBe('Synchronisé');
    expect(syncLabel({ kind: 'idle' }, 'short')).toBe('À jour');
    for (const variant of ['full', 'short'] as const) {
      expect(syncLabel({ kind: 'offline' }, variant)).toBe('Hors ligne');
      expect(syncLabel({ kind: 'saving' }, variant)).toBe('Sauvegarde…');
      expect(syncLabel({ kind: 'conflict' }, variant)).toBe('Conflit');
    }
  });

  it('envoi arrêté : ce qu’il faut faire, et l’infobulle dit que rien n’est envoyé', () => {
    expect(syncLabel({ kind: 'blocked', reason: 'session' }, 'full')).toBe('Reconnexion requise');
    expect(syncLabel({ kind: 'blocked', reason: 'session' }, 'short')).toBe('Reconnexion');
    expect(syncLabel({ kind: 'blocked', reason: 'outdated' }, 'full')).toBe('Mise à jour requise');
    expect(syncLabel({ kind: 'blocked', reason: 'outdated' }, 'short')).toBe('Mise à jour');
    expect(syncLabel({ kind: 'blocked', reason: 'load-failed' }, 'full')).toBe('Chargement échoué');
    expect(syncLabel({ kind: 'blocked', reason: 'load-failed' }, 'short')).toBe('Erreur');
    const at = new Date(2026, 9, 20, 9, 5, 7);
    expect(syncTitle({ kind: 'saved', at }, at)).toBe('Dernière écriture confirmée sur Drive : 09:05');
    expect(syncTitle({ kind: 'idle' }, null)).toBeUndefined();
    expect(syncTitle({ kind: 'blocked', reason: 'session' }, null)).toMatch(/rien n'est envoyé sur Drive/);
    expect(syncTitle({ kind: 'blocked', reason: 'session' }, at)).toMatch(/rien n'est envoyé sur Drive.*09:05/);
  });
});

const account = (id: string, extra: Partial<SavingsAccount> = {}): SavingsAccount => ({
  id,
  name: id,
  institution: 'Banque',
  type: AccountType.LIVRET_A,
  totalAmount: 100,
  ownedAmount: 100,
  parentalCapital: 0,
  movements: [],
  ...extra,
});

describe('actions sur les données', () => {
  const setup = (doc: AppDoc) => {
    const setters = {
      setAccounts: vi.fn(),
      setClosedAccounts: vi.fn(),
      setPays: vi.fn(),
      setParentalRestitution: vi.fn(),
      setActivePayslipId: vi.fn(),
      setFiscalConfig: vi.fn(),
      patchConfig: vi.fn(),
      exportData: vi.fn(),
    };
    const addToast = vi.fn<AddToast>(() => 'id');
    const dialog = { open: vi.fn<DialogApi['open']>(), confirm: vi.fn<DialogApi['confirm']>() };
    const hook = renderHook(({ d }) => useAccountActions(d, setters, addToast, dialog), { initialProps: { d: doc } });
    return { ...hook, setters, addToast, dialog };
  };

  it('identité stable d’un rendu à l’autre (les écrans mémoïsés ne sont pas re-rendus)', () => {
    const { result, rerender } = setup(emptyData());
    const first = result.current;
    rerender({ d: { ...emptyData(), accounts: [account('a')] } });
    expect(result.current).toBe(first);
  });

  it('supprimer un mouvement : confirmation, puis « Annuler » remet le solde d’avant', () => {
    const doc = {
      ...emptyData(),
      accounts: [
        account('a', {
          totalAmount: 150,
          ownedAmount: 150,
          movements: [{ id: 'm', date: '2026-10-01', amount: 50, label: 'Versement', type: 'IN' }],
        }),
      ],
    };
    const { result, setters, addToast, dialog } = setup(doc);
    act(() => result.current.deleteMovement('a', 'm'));
    const asked = dialog.open.mock.calls[0][0];
    expect(asked).toMatchObject({ title: 'Supprimer le mouvement', danger: true, confirmLabel: 'Supprimer' });
    act(() => asked.onConfirm!());
    const after = setters.setAccounts.mock.calls[0][0] as SavingsAccount[];
    expect(after[0]).toMatchObject({ totalAmount: 100, ownedAmount: 100, movements: [] });
    const toast = addToast.mock.calls[0][0] as { action: { label: string; onClick: () => void } };
    expect(toast.action.label).toBe('Annuler');
    act(() => toast.action.onClick());
    expect((setters.setAccounts.mock.calls[1][0] as SavingsAccount[])[0]).toMatchObject({
      totalAmount: 150,
      ownedAmount: 150,
    });
  });

  it('ajout rapide : le message donne le montant et « Annuler » retire le mouvement', () => {
    const doc = { ...emptyData(), accounts: [account('a', { totalAmount: 100, ownedAmount: 100 })] };
    const { result, setters, addToast } = setup(doc);
    act(() => {
      result.current.quickAdd('a', 42, 'IN', 'Épargne du mois', '2026-10-01');
    });
    expect((setters.setAccounts.mock.calls[0][0] as SavingsAccount[])[0]).toMatchObject({
      totalAmount: 142,
      ownedAmount: 142,
    });
    const toast = addToast.mock.calls[0][0] as {
      message: string;
      kind: string;
      action: { label: string; onClick: () => void };
    };
    expect(toast.message).toMatch(/^Épargne du mois : \+42\s€ sur /);
    expect(toast).toMatchObject({ kind: 'success', action: { label: 'Annuler' } });
    act(() => toast.action.onClick());
    expect((setters.setAccounts.mock.calls[1][0] as SavingsAccount[])[0]).toMatchObject({
      totalAmount: 100,
      ownedAmount: 100,
      movements: [],
    });
  });

  it('virement de paie coché : versement rattaché à la paie, sans « Annuler » (c’est la case qui l’annule)', () => {
    const doc = { ...emptyData(), accounts: [account('a', { totalAmount: 100, ownedAmount: 100 })] };
    const { result, rerender, setters, addToast } = setup(doc);
    const line = { key: 's:a', label: 'a', amount: 30, kind: 'saving' as const, accountId: 'a' };
    let ok = false;
    act(() => {
      ok = result.current.checkPayLine([line], line, 30);
    });
    expect(ok).toBe(true);
    const after = (setters.setAccounts.mock.calls[0][0] as SavingsAccount[])[0];
    expect(after).toMatchObject({ totalAmount: 130, ownedAmount: 130 });
    const pays = setters.setPays.mock.calls[0][0] as AppDoc['pays'];
    expect(pays).toHaveLength(1);
    expect(after.movements?.[0]).toMatchObject({
      label: 'Virement de paie',
      amount: 30,
      type: 'IN',
      payId: pays[0].id,
    });
    expect(pays[0].done['s:a']).toEqual({
      amount: 30,
      movementId: after.movements![0].id,
      at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/),
    });
    const toast = addToast.mock.calls[0][0];
    expect(toast).toMatchObject({ kind: 'success' });
    expect(toast).not.toHaveProperty('action');
    // Décocher la ligne (paie relue au rendu suivant) retire exactement ce versement.
    rerender({ d: { ...doc, accounts: [after], pays } });
    act(() => result.current.uncheckPayLine(line));
    expect((setters.setAccounts.mock.calls[1][0] as SavingsAccount[])[0]).toMatchObject({
      totalAmount: 100,
      ownedAmount: 100,
      movements: [],
    });
    expect((setters.setPays.mock.calls[1][0] as AppDoc['pays'])[0].done).toEqual({});
  });

  it('mouvement récurrent enregistré : « Annuler » le retire', () => {
    const doc = { ...emptyData(), accounts: [account('a', { totalAmount: 100, ownedAmount: 100 })] };
    const { result, setters, addToast } = setup(doc);
    act(() =>
      result.current.recordRecurring(
        { id: 'r', accountId: 'a', amount: 20, type: 'IN', label: 'Virement auto', dayOfMonth: 5, active: true },
        '2026-10-05',
      ),
    );
    const toast = addToast.mock.calls[0][0] as { action: { label: string; onClick: () => void } };
    expect(toast.action.label).toBe('Annuler');
    act(() => toast.action.onClick());
    expect((setters.setAccounts.mock.calls[1][0] as SavingsAccount[])[0]).toMatchObject({
      totalAmount: 100,
      movements: [],
    });
  });

  it('annuler un changement de taux propose « Rétablir »', () => {
    const doc = {
      ...emptyData(),
      accounts: [account('a', { interestRate: 1.7, rateHistory: [{ date: '2026-08-01', rate: 2.4 }] })],
    };
    const { result, setters, addToast } = setup(doc);
    act(() => result.current.revertRate('a', '2026-08-01'));
    expect((setters.setAccounts.mock.calls[0][0] as SavingsAccount[])[0].interestRate).toBe(2.4);
    const toast = addToast.mock.calls[0][0] as { message: string; action: { label: string; onClick: () => void } };
    expect(toast).toMatchObject({ message: 'Changement de taux annulé', action: { label: 'Rétablir' } });
    act(() => toast.action.onClick());
    expect((setters.setAccounts.mock.calls[1][0] as SavingsAccount[])[0].interestRate).toBe(1.7);
  });

  it('renommer : jamais une restitution aux parents ; sinon une saisie, appliquée à l’état le plus récent', () => {
    const doc = {
      ...emptyData(),
      accounts: [
        account('a', {
          movements: [
            { id: 'm', date: '2026-10-01', amount: 5, label: 'Ancien', type: 'IN' },
            {
              id: 'r',
              date: '2027-01-01',
              amount: 5,
              label: 'Restitution aux parents',
              type: 'OUT',
              kind: 'parental',
              tag: 'restitution',
            },
          ],
        }),
      ],
    };
    const { result, setters, dialog } = setup(doc);
    act(() => result.current.renameMovement('a', 'r', 'Restitution aux parents'));
    expect(dialog.open).not.toHaveBeenCalled();
    act(() => result.current.renameMovement('a', 'm', 'Ancien'));
    act(() => dialog.open.mock.calls[0][0].onConfirm!('Nouveau'));
    const update = setters.setAccounts.mock.calls[0][0] as (prev: SavingsAccount[]) => SavingsAccount[];
    expect(update(doc.accounts)[0].movements![0].label).toBe('Nouveau');
  });

  it('repartir de zéro : toast avec « Annuler » qui remet l’ancienne date', () => {
    const doc = { ...emptyData(), config: { ...emptyData().config, trackingStartDate: '2026-01-01' } };
    const { result, setters, addToast } = setup(doc);
    act(() => result.current.setTrackingStart('2026-10-01'));
    expect(setters.patchConfig).toHaveBeenCalledWith({ trackingStartDate: '2026-10-01' });
    const toast = addToast.mock.calls[0][0] as { message: string; action: { onClick: () => void } };
    expect(toast.message).toBe("Suivi de l'épargne reparti du 01/10/2026");
    act(() => toast.action.onClick());
    expect(setters.patchConfig).toHaveBeenLastCalledWith({ trackingStartDate: '2026-01-01' });
  });

  it('fiche de paie appliquée au Pilotage : brut annuel extrapolé, après confirmation', () => {
    const doc = { ...emptyData(), config: { ...emptyData().config, grossAnnual: 30000 } };
    const { result, setters, dialog } = setup(doc);
    act(() =>
      result.current.applyPayslip({
        id: 'p',
        fileName: 'f.pdf',
        extracted: { grossAmount: 2600, period: '2026-09' },
      } as never),
    );
    const asked = dialog.open.mock.calls[0][0];
    expect(asked.message).toContain('31 200 €');
    act(() => asked.onConfirm!());
    expect(setters.patchConfig).toHaveBeenCalledWith({ grossAnnual: 31200 });
    expect(setters.setActivePayslipId).toHaveBeenCalledWith('p');
  });

  it('export : fichier téléchargé et rappel trimestriel reparti du jour', () => {
    const { result, setters } = setup(emptyData());
    act(() => result.current.exportNow());
    expect(setters.exportData).toHaveBeenCalled();
    expect(setters.patchConfig).toHaveBeenCalledWith({ lastExportAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
  });

  it('jalons vus et points de paie : sans doublon, 24 points au plus', () => {
    const doc = {
      ...emptyData(),
      config: {
        ...emptyData().config,
        milestonesSeen: ['a'],
        payReviewsDone: Array.from({ length: 24 }, (_, i) => `k${i}`),
      },
    };
    const { result, setters } = setup(doc);
    act(() => result.current.markMilestonesSeen(['a', 'b']));
    expect(setters.patchConfig).toHaveBeenCalledWith({ milestonesSeen: ['a', 'b'] });
    act(() => result.current.validatePayReview('k0'));
    const done = (setters.patchConfig.mock.calls[1][0] as { payReviewsDone: string[] }).payReviewsDone;
    expect(done).toHaveLength(24);
    expect(done[23]).toBe('k0');
  });

  it('mois de répit : pris, puis annulé, sans toucher aux autres', () => {
    const { result, setters } = setup({
      ...emptyData(),
      config: { ...emptyData().config, respiteMonths: ['2027-03'] },
    });
    act(() => result.current.setRespite('2027-01', true));
    expect(setters.patchConfig).toHaveBeenLastCalledWith({ respiteMonths: ['2027-01', '2027-03'] });
    act(() => result.current.setRespite('2027-03', false));
    expect(setters.patchConfig).toHaveBeenLastCalledWith({ respiteMonths: [] });
  });

  it('bilan validé dans le rituel : la paie déclarée de ce mois le note aussi', () => {
    const pays: PayRecord[] = [
      { id: 'pay-2026-11', receivedOn: '2026-10-27', savingsMonth: '2026-11', amount: 2500, lines: [], done: {} },
    ];
    const { result, setters } = setup({ ...emptyData(), pays });
    act(() => result.current.validatePayReview('2026-11'));
    expect(setters.patchConfig).toHaveBeenCalledWith({ payReviewsDone: ['2026-11'] });
    expect((setters.setPays.mock.calls[0][0] as PayRecord[])[0].reviewedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // Mois sans paie déclarée : rien d'autre ne change.
    act(() => result.current.validatePayReview('2026-09'));
    expect(setters.setPays).toHaveBeenCalledTimes(1);
  });

  it('fiche importée depuis l’écran des fiches : rattachée à la paie du mois, montant ajusté sur demande, annulable', () => {
    const pays: PayRecord[] = [
      { id: 'pay-2026-11', receivedOn: '2026-10-27', savingsMonth: '2026-11', amount: 2500, lines: [], done: {} },
    ];
    const { result, setters, addToast, dialog } = setup({ ...emptyData(), pays });
    const record: PayslipRecord = {
      id: 'ps',
      fileId: '',
      fileName: 'oct.pdf',
      addedAt: '2026-10-28T08:00:00Z',
      reviewed: true,
      extracted: { period: '2026-10', netPaid: 2600 },
    };
    act(() => result.current.attachPayslip(record));
    expect((setters.setPays.mock.calls[0][0] as PayRecord[])[0]).toMatchObject({ payslipId: 'ps', amount: 2500 });
    const asked = dialog.open.mock.calls[0][0];
    expect(asked).toMatchObject({ title: 'Ajuster la paie reçue ?' });
    expect(asked.message).toMatch(
      /épargne de novembre est de 2\s500 € ; la fiche d'octobre indique un net payé de 2\s600 €/,
    );
    act(() => asked.onConfirm!());
    expect((setters.setPays.mock.calls[1][0] as PayRecord[])[0]).toMatchObject({ payslipId: 'ps', amount: 2600 });
    const toast = addToast.mock.calls[0][0] as { action: { label: string; onClick: () => void } };
    act(() => toast.action.onClick());
    expect((setters.setPays.mock.calls[2][0] as PayRecord[])[0]).toMatchObject({ payslipId: 'ps', amount: 2500 });
    // Même montant, autre période ou fiche qui s'ajoute : pas de question.
    act(() =>
      result.current.attachPayslip({ ...record, id: 'ps2', extracted: { period: '2026-10', netPaid: 2500.2 } }),
    );
    act(() => result.current.attachPayslip({ ...record, id: 'ps3', extracted: { period: '2026-08', netPaid: 9 } }));
    act(() => result.current.attachPayslip({ ...record, id: 'ps4', addsToPeriod: true }));
    expect(dialog.open).toHaveBeenCalledTimes(1);
  });
});

describe('fournisseurs : toasts et confirmation hors d’App', () => {
  it('un toast ou une confirmation ne re-rend pas le contenu', () => {
    let contentRenders = 0;
    const Content = () => {
      contentRenders++;
      const addToast = useAddToast();
      const dialog = useDialog();
      useMainUiShown(true);
      return (
        <>
          <button onClick={() => addToast({ message: 'Bonjour' })}>toast</button>
          <button onClick={() => dialog.confirm('Vraiment ?', 'Explication', () => {}, true, 'Supprimer')}>
            confirmer
          </button>
        </>
      );
    };
    render(
      <UiProviders>
        <Content />
      </UiProviders>,
    );
    fireEvent.click(screen.getByText('toast'));
    expect(screen.getByText('Bonjour')).toBeTruthy();
    fireEvent.click(screen.getByText('confirmer'));
    expect(screen.getByRole('dialog', { name: 'Vraiment ?' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Supprimer' })).toBeTruthy();
    expect(contentRenders).toBe(1);
  });

  it('jamais par-dessus le verrou ou la connexion : en file jusqu’à l’ouverture de l’app', () => {
    const Content = ({ shown }: { shown: boolean }) => {
      const addToast = useAddToast();
      const dialog = useDialog();
      useMainUiShown(shown);
      return (
        <>
          <button onClick={() => addToast({ message: 'Supprimé : Livret A' })}>toast</button>
          <button onClick={() => dialog.confirm('Supprimer « Livret A »', '', () => {})}>confirmer</button>
        </>
      );
    };
    const { rerender } = render(
      <UiProviders>
        <Content shown={false} />
      </UiProviders>,
    );
    fireEvent.click(screen.getByText('toast'));
    fireEvent.click(screen.getByText('confirmer'));
    expect(screen.queryByText('Supprimé : Livret A')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    rerender(
      <UiProviders>
        <Content shown />
      </UiProviders>,
    );
    expect(screen.getByText('Supprimé : Livret A')).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Supprimer « Livret A »' })).toBeTruthy();
  });

  it('hors des fournisseurs : erreur claire', () => {
    expect(() => renderHook(() => useAddToast())).toThrow(/UiProviders/);
    expect(() => renderHook(() => useDialog())).toThrow(/UiProviders/);
    expect(() => renderHook(() => useMainUiShown(true))).toThrow(/UiProviders/);
  });
});

describe('écran mémoïsé', () => {
  const doc = emptyData();
  const data = { doc, geminiApiKey: '', patchConfig: () => {}, setActivePayslipId: () => {} } as unknown as ScreenData;
  const derived = { projectionHypotheses: {} } as DerivedData;
  const actions = {} as AccountActions;
  const fiscalWatch = { proposals: [] } as unknown as FiscalWatch;
  const accountForm: AccountFormState = {
    editingAccount: undefined,
    setEditingAccount: () => {},
    showForm: false,
    setShowForm: () => {},
  };
  const setView = () => {};
  const onSignedOut = () => {};
  const onSelectTab = () => {};
  const onShareDone = () => {};
  const home: Place = { screen: 'dashboard' };
  const noTabs: ScreenTab[] = [];
  const journal = { seq: 0, target: null, taken: () => {} };

  it('un changement d’état d’App sans rapport (fenêtre, toast, sauvegarde) ne re-rend pas l’écran', () => {
    for (const k of Object.keys(renders)) delete renders[k];
    const Parent = () => {
      const [n, setN] = useState(0);
      const [d, setD] = useState(data);
      return (
        <>
          <button onClick={() => setN(n + 1)}>etat-app {n}</button>
          <button onClick={() => setD({ ...data, doc: { ...doc } })}>donnees</button>
          <ScreenRouter
            place={home}
            setView={setView}
            onSelectTab={onSelectTab}
            hiddenTabs={noTabs}
            data={d}
            derived={derived}
            actions={actions}
            fiscalWatch={fiscalWatch}
            accountForm={accountForm}
            onSignedOutEverywhere={onSignedOut}
            onRequestLogout={onSignedOut}
            shareMarker={null}
            shareReady
            onShareDone={onShareDone}
            journal={journal}
            onOpenTransfer={onShareDone}
          />
        </>
      );
    };
    render(
      <UiProviders>
        <Parent />
      </UiProviders>,
    );
    expect(renders.Dashboard).toBe(1);
    fireEvent.click(screen.getByText(/etat-app/));
    fireEvent.click(screen.getByText(/etat-app/));
    expect(renders.Dashboard).toBe(1);
    fireEvent.click(screen.getByText('donnees'));
    expect(renders.Dashboard).toBe(2);
  });
});

describe('partage vers Pécule (aiguillage)', () => {
  it("fiche de paie partagée : l'écran des fiches la reçoit, puis la rend", async () => {
    const doc = emptyData();
    const data = {
      doc,
      geminiApiKey: 'k',
      patchConfig: () => {},
      setActivePayslipId: () => {},
    } as unknown as ScreenData;
    const accountForm: AccountFormState = {
      editingAccount: undefined,
      setEditingAccount: () => {},
      showForm: false,
      setShowForm: () => {},
    };
    const onShareDone = vi.fn();
    const Parent = () => {
      const [place, setPlace] = useState<Place>({ screen: 'dashboard' });
      const [marker, setMarker] = useState<string | null>('1');
      return (
        <ScreenRouter
          place={place}
          setView={v => setPlace(placeOf(v))}
          onSelectTab={() => {}}
          hiddenTabs={[]}
          data={data}
          derived={{ projectionHypotheses: {} } as DerivedData}
          actions={{ importStatement: () => null } as unknown as AccountActions}
          fiscalWatch={{ proposals: [] } as unknown as FiscalWatch}
          accountForm={accountForm}
          onSignedOutEverywhere={() => {}}
          onRequestLogout={() => {}}
          shareMarker={marker}
          shareReady
          onShareDone={() => {
            onShareDone();
            setMarker(null);
          }}
          journal={{ seq: 0, target: null, taken: () => {} }}
          onOpenTransfer={() => {}}
        />
      );
    };
    render(
      <UiProviders>
        <Parent />
      </UiProviders>,
    );
    await screen.findByTestId('ShareTargetHost');
    const host = lastProps.ShareTargetHost as {
      marker: string;
      ready: boolean;
      onPayslip: (f: File) => void;
      onDone: () => void;
    };
    expect(host.marker).toBe('1');
    expect(host.ready).toBe(true);
    const file = new File(['%PDF'], 'paie.pdf', { type: 'application/pdf' });
    act(() => {
      host.onPayslip(file);
      host.onDone();
    });
    expect(onShareDone).toHaveBeenCalled();
    expect(screen.queryByTestId('ShareTargetHost')).toBeNull();
    const payslips = lastProps.Payslips as { sharedFile: File | null; onSharedFileTaken: () => void };
    expect(payslips.sharedFile).toBe(file);
    act(() => payslips.onSharedFileTaken());
    expect((lastProps.Payslips as { sharedFile: File | null }).sharedFile).toBeNull();
  });
});

describe('écrans à onglets', () => {
  const doc = emptyData();
  const data = { doc, geminiApiKey: '', patchConfig: () => {}, setActivePayslipId: () => {} } as unknown as ScreenData;
  const derived = { fullData: doc } as unknown as DerivedData;
  const accountForm: AccountFormState = {
    editingAccount: undefined,
    setEditingAccount: () => {},
    showForm: false,
    setShowForm: () => {},
  };
  const renderAt = (place: Place, hiddenTabs: ScreenTab[] = []) => {
    const onSelectTab = vi.fn();
    for (const k of Object.keys(renders)) delete renders[k];
    render(
      <UiProviders>
        <ScreenRouter
          place={place}
          setView={() => {}}
          onSelectTab={onSelectTab}
          hiddenTabs={hiddenTabs}
          data={data}
          derived={derived}
          actions={{} as AccountActions}
          fiscalWatch={{ proposals: [] } as unknown as FiscalWatch}
          accountForm={accountForm}
          onSignedOutEverywhere={() => {}}
          onRequestLogout={() => {}}
          shareMarker={null}
          shareReady
          onShareDone={() => {}}
          journal={{ seq: 0, target: null, taken: () => {} }}
          onOpenTransfer={() => {}}
        />
      </UiProviders>,
    );
    return onSelectTab;
  };
  const tabNames = (label: string) =>
    screen
      .getAllByRole('tab')
      .filter(t => t.closest('[role="tablist"]')?.getAttribute('aria-label') === label)
      .map(t => t.textContent);
  const shown = () => Object.keys(renders).filter(k => k !== 'ViewLoader');

  it.each([
    [{ screen: 'accounts', tab: 'balances' }, 'Comptes', ['Soldes', 'Mouvements', 'Parents'], ['AccountsView']],
    [{ screen: 'accounts', tab: 'movements' }, 'Comptes', ['Soldes', 'Mouvements', 'Parents'], ['Journal']],
    [{ screen: 'accounts', tab: 'parents' }, 'Comptes', ['Soldes', 'Mouvements', 'Parents'], ['ParentalShare']],
    [
      { screen: 'pilot', tab: 'month' },
      'Pilotage',
      ['Ce mois', 'Abonnements', 'Fiches de paie', 'Envies'],
      ['AssistantPilot'],
    ],
    [
      { screen: 'pilot', tab: 'subscriptions' },
      'Pilotage',
      ['Ce mois', 'Abonnements', 'Fiches de paie', 'Envies'],
      ['Subscriptions'],
    ],
    [
      { screen: 'pilot', tab: 'payslips' },
      'Pilotage',
      ['Ce mois', 'Abonnements', 'Fiches de paie', 'Envies'],
      ['Payslips'],
    ],
    [
      { screen: 'pilot', tab: 'wishes' },
      'Pilotage',
      ['Ce mois', 'Abonnements', 'Fiches de paie', 'Envies'],
      ['Wishes'],
    ],
    [{ screen: 'analyses', tab: 'evolution' }, 'Analyses', ['Évolution', 'Rendement', 'Agenda', 'Et si…'], ['History']],
    [{ screen: 'analyses', tab: 'yield' }, 'Analyses', ['Évolution', 'Rendement', 'Agenda', 'Et si…'], ['Yield']],
    [{ screen: 'analyses', tab: 'agenda' }, 'Analyses', ['Évolution', 'Rendement', 'Agenda', 'Et si…'], ['Agenda']],
    [
      { screen: 'analyses', tab: 'simulator' },
      'Analyses',
      ['Évolution', 'Rendement', 'Agenda', 'Et si…'],
      ['Simulator', 'JobOffersCard'],
    ],
    [{ screen: 'taxes', tab: 'donations' }, 'Impôts', ['Dons et déclaration', 'Calendrier fiscal'], ['Donations']],
    [{ screen: 'taxes', tab: 'calendar' }, 'Impôts', ['Dons et déclaration', 'Calendrier fiscal'], ['FiscalCalendar']],
  ] as [Place, string, string[], string[]][])(
    '%o : titre « %s », onglets, et seul l’onglet choisi est monté',
    (place, title, tabs, mounted) => {
      renderAt(place);
      expect(screen.getByRole('heading', { name: title, level: 2 })).toBeTruthy();
      expect(tabNames(title)).toEqual(tabs);
      const selected = screen.getAllByRole('tab').filter(t => t.getAttribute('aria-selected') === 'true');
      expect(selected).toHaveLength(1);
      const panel = screen.getByRole('tabpanel');
      expect(panel.getAttribute('aria-labelledby')).toBe(selected[0].id);
      expect(shown()).toEqual(mounted);
    },
  );

  it('Comptes › Mouvements : le journal reçoit le virement et les échéances récurrentes', () => {
    renderAt({ screen: 'accounts', tab: 'movements' });
    expect(lastProps.Journal.toolsSlot).toBeTruthy();
  });

  it('onglet touché : signalé (le parent change d’onglet) ; flèches au clavier', () => {
    const onSelectTab = renderAt({ screen: 'pilot', tab: 'month' });
    fireEvent.click(screen.getByRole('tab', { name: 'Abonnements' }));
    expect(onSelectTab).toHaveBeenCalledWith('subscriptions');
    const current = screen.getByRole('tab', { name: 'Ce mois' });
    current.focus();
    fireEvent.keyDown(current, { key: 'ArrowLeft' });
    expect(onSelectTab).toHaveBeenLastCalledWith('wishes');
  });

  it('mode solo : l’onglet Parents est masqué', () => {
    renderAt({ screen: 'accounts', tab: 'balances' }, ['parents']);
    expect(tabNames('Comptes')).toEqual(['Soldes', 'Mouvements']);
  });

  it('écrans sans onglets : ni titre ajouté ni onglets', () => {
    renderAt({ screen: 'settings' });
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(shown()).toEqual(['Settings']);
  });
});
