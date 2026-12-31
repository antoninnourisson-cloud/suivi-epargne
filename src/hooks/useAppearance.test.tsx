// @vitest-environment jsdom
// Couleur, contraste, animations : appliqués à la page, gardés sur l'appareil, un seul fichier de couleurs à la fin.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { storageKey } from '../lib/storageKeys';
import { resetAppearanceForTests, startAppearance, useAppearance } from './useAppearance';

const links = () => [...document.querySelectorAll<HTMLLinkElement>('link[href^="/themes/"]')];
const hrefs = () => links().map(l => l.getAttribute('href'));
const loaded = (href: string) =>
  act(() => {
    links()
      .find(l => l.getAttribute('href') === href)!
      .dispatchEvent(new Event('load'));
  });
const root = document.documentElement;
const clear = () => {
  cleanup();
  localStorage.clear();
  links().forEach(l => l.remove());
  resetAppearanceForTests();
};
beforeEach(clear);
afterEach(clear);

describe('useAppearance', () => {
  it('réglage de départ : aucun fichier de plus, rien d’enregistré', () => {
    startAppearance();
    expect(hrefs()).toEqual([]);
    expect(root.dataset.couleur).toBe('sapin');
    expect(localStorage.length).toBe(0);
  });

  it('une couleur : posée, gardée sur l’appareil, et retrouvée au démarrage suivant', () => {
    const { result } = renderHook(() => useAppearance());
    act(() => result.current.update({ color: 'violet' }));
    expect(result.current.color).toBe('violet');
    expect(hrefs()).toEqual(['/themes/violet-normal.css']);
    expect(localStorage.getItem(storageKey('appColor'))).toBe('violet');
    links().forEach(l => l.remove());
    resetAppearanceForTests();
    startAppearance();
    expect(hrefs()).toEqual(['/themes/violet-normal.css']);
  });

  it('l’ancienne couleur reste jusqu’au chargement de la nouvelle', () => {
    const { result } = renderHook(() => useAppearance());
    act(() => result.current.update({ color: 'bleu' }));
    loaded('/themes/bleu-normal.css');
    act(() => result.current.update({ contrast: 'high' }));
    expect(hrefs()).toEqual(['/themes/bleu-normal.css', '/themes/bleu-high.css']);
    loaded('/themes/bleu-high.css');
    expect(hrefs()).toEqual(['/themes/bleu-high.css']);
  });

  it('plusieurs choix d’affilée : le dernier gagne, même si les fichiers arrivent dans le désordre', () => {
    const { result } = renderHook(() => useAppearance());
    act(() => result.current.update({ color: 'bleu' }));
    loaded('/themes/bleu-normal.css');
    act(() => result.current.update({ color: 'violet' }));
    act(() => result.current.update({ color: 'ardoise' }));
    loaded('/themes/violet-normal.css');
    loaded('/themes/ardoise-normal.css');
    expect(hrefs()).toEqual(['/themes/ardoise-normal.css']);
    act(() => result.current.update({ color: 'sapin' }));
    expect(hrefs()).toEqual([]);
    expect(localStorage.length).toBe(0);
  });

  it('« Calmer les animations » : posé puis retiré', () => {
    const { result } = renderHook(() => useAppearance());
    act(() => result.current.update({ calm: true }));
    expect(root.dataset.calme).toBe('');
    expect(localStorage.getItem(storageKey('appMotion'))).toBe('calm');
    act(() => result.current.update({ calm: false }));
    expect(root.dataset.calme).toBeUndefined();
    expect(localStorage.length).toBe(0);
  });
});
