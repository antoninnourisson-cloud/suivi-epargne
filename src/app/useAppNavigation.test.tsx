// @vitest-environment jsdom
// Geste Retour entre les écrans : un changement d'écran ajoute une entrée d'historique, Retour
// revient à l'écran précédent ; un onglet touché n'en ajoute pas ; l'adresse ne change pas.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { useViewFocus, useViewState, stripParam } from './useAppNavigation';

const settle = () => new Promise<void>(r => setTimeout(r, 30));
afterEach(async () => {
  cleanup();
  await settle();
  localStorage.clear();
});

const setup = () => renderHook(() => useViewState('dashboard', () => {}));
const back = () =>
  act(async () => {
    window.history.back();
    await settle();
  });

describe('Retour entre les écrans', () => {
  it("changer d'écran puis Retour revient à l'écran précédent", async () => {
    window.history.replaceState(null, '', '/?demo=1');
    const { result } = setup();
    const before = window.history.length;
    act(() => result.current.openScreen('settings'));
    expect(result.current.place.screen).toBe('settings');
    expect(window.history.length).toBe(before + 1);
    expect(window.location.search).toBe('?demo=1');
    act(() => result.current.navigate('subscriptions'));
    expect(result.current.place).toEqual({ screen: 'pilot', tab: 'subscriptions' });
    await back();
    expect(result.current.place.screen).toBe('settings');
    await back();
    expect(result.current.place.screen).toBe('dashboard');
  });

  it("Retour aussitôt après un changement d'écran : l'endroit enregistré en retard n'y renvoie pas", async () => {
    const saved: string[] = [];
    const { result, rerender } = renderHook(({ last }) => useViewState(last, v => saved.push(v)), {
      initialProps: { last: 'dashboard' },
    });
    act(() => result.current.openScreen('settings'));
    const late = saved.at(-1) ?? '';
    expect(late).toBe('settings');
    await back();
    rerender({ last: late });
    expect(result.current.place.screen).toBe('dashboard');
  });

  it("un onglet touché n'ajoute pas d'entrée, et Retour retrouve l'onglet de l'écran", async () => {
    const { result } = setup();
    act(() => result.current.navigate('accounts'));
    const length = window.history.length;
    act(() => result.current.selectTab('movements'));
    expect(window.history.length).toBe(length);
    act(() => result.current.openScreen('settings'));
    await back();
    expect(result.current.place).toEqual({ screen: 'accounts', tab: 'movements' });
  });

  it("même écran, autre onglet par lien : pas d'entrée en plus", () => {
    const { result } = setup();
    act(() => result.current.navigate('pilot'));
    const length = window.history.length;
    act(() => result.current.navigate('payslips'));
    expect(result.current.place).toEqual({ screen: 'pilot', tab: 'payslips' });
    expect(window.history.length).toBe(length);
  });

  it("retirer un paramètre de l'adresse garde la profondeur de navigation", async () => {
    window.history.replaceState(null, '', '/?demo=1&action=quickadd');
    const { result } = setup();
    act(() => result.current.openScreen('settings'));
    stripParam('action');
    expect(window.location.search).toBe('?demo=1');
    await back();
    expect(result.current.place.screen).toBe('dashboard');
  });
});

describe('Focus au changement d’écran (useViewFocus)', () => {
  it('place tout de suite le focus sur le titre du nouvel écran, sans jamais le reprendre si un bouton de l’écran a déjà le focus', () => {
    vi.useFakeTimers();
    try {
      const main = document.createElement('main');
      main.tabIndex = -1;
      main.scrollTo = () => {};
      const heading = document.createElement('h2');
      heading.textContent = 'Actualiser les soldes';
      const row = document.createElement('button');
      row.textContent = 'LDDS';
      main.append(heading, row);
      document.body.appendChild(main);
      const mainRef = { current: main };

      const { rerender } = renderHook(
        ({ seq }) => useViewFocus({ screen: seq === 0 ? 'dashboard' : 'update' }, seq, true, mainRef),
        { initialProps: { seq: 0 } },
      );
      rerender({ seq: 1 });
      expect(document.activeElement).toBe(heading);

      // Écran chargé à la demande : le titre arrive plus tard, mais l'utilisateur a déjà placé le focus dans <main>.
      main.innerHTML = '';
      rerender({ seq: 2 });
      const lateHeading = document.createElement('h2');
      const lateRow = document.createElement('button');
      main.append(lateHeading, lateRow);
      lateRow.focus();
      expect(document.activeElement).toBe(lateRow);
      vi.advanceTimersByTime(200);
      expect(document.activeElement).toBe(lateRow);
      main.remove();
    } finally {
      vi.useRealTimers();
    }
  });
});
