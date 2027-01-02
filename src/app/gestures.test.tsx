// @vitest-environment jsdom
// Gestes du téléphone : glisser entre onglets, tirer l'Accueil pour synchroniser.
import React, { useRef, useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RemoteCheck } from '../hooks/portfolio/syncContext';
import { PullToSync } from './PullToSync';
import { useSwipeTabs } from './useSwipeTabs';

beforeEach(() => {
  Object.defineProperty(window, 'innerWidth', { value: 412, configurable: true });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const at = (x: number, y: number) => ({
  touches: [{ clientX: x, clientY: y }],
  changedTouches: [{ clientX: x, clientY: y }],
});

describe('useSwipeTabs', () => {
  const Tabs: React.FC = () => {
    const [tab, setTab] = useState<'soldes' | 'mouvements' | 'parents'>('soldes');
    const swipe = useSwipeTabs(['soldes', 'mouvements', 'parents'] as const, tab, setTab);
    return (
      <div {...swipe}>
        <p>{tab}</p>
        <input aria-label="champ" />
        <div role="dialog">
          <span>fenêtre</span>
        </div>
      </div>
    );
  };
  const swipe = (el: Element, x1: number, x2: number) => {
    fireEvent.touchStart(el, at(x1, 300));
    fireEvent.touchEnd(el, { ...at(x2, 300), touches: [] });
  };

  it('passe au voisin, et s’arrête aux extrémités', () => {
    render(<Tabs />);
    const page = () => screen.getByText(/soldes|mouvements|parents/);
    swipe(page(), 120, 300);
    expect(page().textContent).toBe('soldes');
    swipe(page(), 300, 120);
    expect(page().textContent).toBe('mouvements');
    swipe(page(), 300, 120);
    swipe(page(), 300, 120);
    expect(page().textContent).toBe('parents');
    swipe(page(), 120, 300);
    expect(page().textContent).toBe('mouvements');
  });

  it('ni depuis un champ, ni depuis une fenêtre ouverte, ni à deux doigts, ni pendant un défilement', () => {
    render(<Tabs />);
    swipe(screen.getByLabelText('champ'), 300, 120);
    swipe(screen.getByText('fenêtre'), 300, 120);
    const page = screen.getByText('soldes');
    fireEvent.touchStart(page, at(300, 300));
    fireEvent.touchCancel(page);
    fireEvent.touchEnd(page, at(120, 300));
    fireEvent.touchStart(page, at(300, 300));
    fireEvent.touchMove(page, {
      touches: [
        { clientX: 300, clientY: 300 },
        { clientX: 200, clientY: 300 },
      ],
    });
    fireEvent.touchEnd(page, at(120, 300));
    expect(screen.getByText('soldes')).toBeTruthy();
  });
});

/** L'élément sous le doigt est remplacé pendant le geste (écran qui finit de charger). */
const replaced = (el: Element) => {
  el.replaceWith(document.createElement('p'));
};

describe('geste commencé sur un élément retiré entre-temps', () => {
  it('le glissement change quand même d’onglet', () => {
    const onSelect = vi.fn();
    const Tabs: React.FC = () => (
      <div {...useSwipeTabs(['soldes', 'mouvements'] as const, 'mouvements', onSelect)}>
        <section>
          <p>Chargement…</p>
        </section>
      </div>
    );
    render(<Tabs />);
    const el = screen.getByText('Chargement…');
    fireEvent.touchStart(el, at(120, 300));
    replaced(el);
    fireEvent.touchEnd(el, { ...at(300, 300), touches: [] });
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('soldes');
  });

  it('l’Accueil tiré ne laisse pas sa bulle à l’écran', async () => {
    const onSync = vi.fn(async (): Promise<RemoteCheck> => 'same');
    const Home: React.FC = () => {
      const ref = useRef<HTMLElement>(null);
      return (
        <>
          <PullToSync scrollRef={ref} onSync={onSync} />
          <main ref={ref}>
            <p>Chargement…</p>
          </main>
        </>
      );
    };
    render(<Home />);
    const el = screen.getByText('Chargement…');
    fireEvent.touchStart(el, at(200, 200));
    fireEvent.touchMove(el, at(200, 250));
    expect(screen.getByTestId('pull-to-sync')).toBeTruthy();
    replaced(el);
    await act(async () => {
      fireEvent.touchEnd(el, { ...at(200, 250), touches: [] });
      await Promise.resolve();
    });
    expect(screen.queryByTestId('pull-to-sync')).toBeNull();
    expect(onSync).not.toHaveBeenCalled();
  });
});

describe('PullToSync', () => {
  const Home: React.FC<{ onSync: () => Promise<RemoteCheck> }> = ({ onSync }) => {
    const ref = useRef<HTMLElement>(null);
    return (
      <>
        <PullToSync scrollRef={ref} onSync={onSync} />
        <main ref={ref}>
          <p>Accueil</p>
        </main>
      </>
    );
  };
  const pull = async (to: number, from = 200) => {
    const el = screen.getByText('Accueil');
    fireEvent.touchStart(el, at(200, from));
    fireEvent.touchMove(el, at(200, to));
    const shown = screen.queryByTestId('pull-to-sync')?.textContent;
    await act(async () => {
      fireEvent.touchEnd(el, at(200, to));
      await Promise.resolve();
    });
    return shown;
  };

  it('tiré assez loin : relit Drive une fois, le dit, puis s’efface', async () => {
    vi.useFakeTimers();
    const onSync = vi.fn(async (): Promise<RemoteCheck> => 'same');
    render(<Home onSync={onSync} />);
    expect(await pull(320)).toBe('Relâchez');
    expect(onSync).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status').textContent).toBe('Synchronisation…');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700);
    });
    expect(screen.queryByTestId('pull-to-sync')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('Vérifié : rien de nouveau sur Drive');
  });

  it.each([
    ['updated', /mises à jour/],
    ['offline', /Pas de réseau/],
    ['session', /Reconnectez-vous/],
    ['conflict', /Deux versions/],
    ['failed', /pas répondu/],
    ['busy', /déjà en cours/],
    ['none', /Rien à synchroniser/],
  ] as [RemoteCheck, RegExp][])(
    '%s : le vrai résultat, annoncé et visible, jamais « vérifié » (AUDIT-A11Y-04)',
    async (result, text) => {
      vi.useFakeTimers();
      render(<Home onSync={async () => result} />);
      await pull(320);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(700);
      });
      expect(screen.getByRole('status').textContent).toMatch(text);
      expect(screen.getByRole('status').textContent).not.toMatch(/vérifié/i);
      expect(screen.getByTestId('pull-to-sync').textContent).toMatch(text);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });
      expect(screen.queryByTestId('pull-to-sync')).toBeNull();
    },
  );

  it('une erreur inattendue n’est pas une vérification', async () => {
    vi.useFakeTimers();
    render(<Home onSync={() => Promise.reject(new Error('panne'))} />);
    await pull(320);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700);
    });
    expect(screen.getByRole('status').textContent).toMatch(/pas répondu/);
  });

  it('pas assez loin, ou page déjà descendue : rien', async () => {
    const onSync = vi.fn(async (): Promise<RemoteCheck> => 'same');
    render(<Home onSync={onSync} />);
    expect(await pull(250)).toBe('Tirez pour synchroniser');
    screen.getByRole('main').scrollTop = 40;
    expect(await pull(400)).toBeUndefined();
    expect(onSync).not.toHaveBeenCalled();
  });
});
