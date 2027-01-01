// @vitest-environment jsdom
// Bouton flottant « Mouvement » : replié par le défilement, il n'est plus atteignable
// (ni au clavier ni au lecteur d'écran) ; de retour en haut, il l'est de nouveau.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { QuickAddFab } from './QuickAddFab';
import { must } from '../lib/must';

afterEach(cleanup);

const scrollTo = (el: HTMLElement, y: number) =>
  act(() => {
    (el as unknown as { scrollTop: number }).scrollTop = y;
    el.dispatchEvent(new Event('scroll'));
  });

describe('QuickAddFab', () => {
  it('replié : inert, masqué aux lecteurs d’écran, hors tabulation ; déplié : de nouveau actif', () => {
    const el = document.createElement('div');
    Object.defineProperty(el, 'scrollTop', { value: 0, writable: true, configurable: true });
    render(<QuickAddFab scrollRef={{ current: el }} resetKey="dashboard" onClick={vi.fn()} />);
    const fab = () => document.querySelector('button.fixed') as HTMLButtonElement;
    expect(fab().hasAttribute('inert')).toBe(false);
    expect(fab().getAttribute('aria-hidden')).toBeNull();

    scrollTo(el, 300);
    expect(fab().hasAttribute('inert')).toBe(true);
    expect(fab().getAttribute('aria-hidden')).toBe('true');
    expect(fab().tabIndex).toBe(-1);

    scrollTo(el, 100);
    expect(fab().hasAttribute('inert')).toBe(false);
    expect(fab().getAttribute('aria-hidden')).toBeNull();
  });

  it('toujours une icône seule, avec son nom pour les lecteurs d’écran : plus large, il cachait un chiffre', () => {
    render(
      <QuickAddFab scrollRef={{ current: document.createElement('div') }} resetKey="dashboard" onClick={vi.fn()} />,
    );
    const fab = must(document.querySelector('button.fixed'), 'bouton flottant');
    expect(fab.textContent).toBe('');
    expect(fab.getAttribute('aria-label')).toBe('Ajouter un mouvement');
  });

  it('« inPage » : rien ne flotte en haut de page ; il vient quand l’en-tête est passé, et repart avec lui', () => {
    const el = document.createElement('div');
    Object.defineProperty(el, 'scrollTop', { value: 0, writable: true, configurable: true });
    render(<QuickAddFab scrollRef={{ current: el }} resetKey="accounts" inPage onClick={vi.fn()} />);
    const shown = () => !must(document.querySelector('button.fixed'), 'bouton flottant').hasAttribute('inert');
    expect(shown()).toBe(false);
    scrollTo(el, 600);
    expect(shown()).toBe(false); // on descend
    scrollTo(el, 500);
    expect(shown()).toBe(true); // on remonte
    scrollTo(el, 60);
    expect(shown()).toBe(false); // l'en-tête et son bouton sont là
  });
});

describe('à l’ouverture, le bouton ne cache ni chiffre ni action (AUDIT-UX-01)', () => {
  /** jsdom ne mesure rien : la taille de l'écran est annoncée à la main, et les boîtes sont données. */
  let measured: (() => void) | undefined;
  const box = (top: number, bottom: number) => new DOMRect(16, top, 380, bottom - top);
  const setup = () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: () => void) {
          measured = cb;
        }
        observe() {}
        disconnect() {
          measured = undefined;
        }
      },
    );
    const root = document.createElement('main');
    const row = document.createElement('button');
    row.getBoundingClientRect = () => box(790, 840);
    root.append(document.createElement('div'));
    must(root.firstElementChild, 'écran').append(row);
    for (const [name, value] of [
      ['offsetTop', 763],
      ['offsetLeft', 340],
      ['offsetHeight', 56],
    ] as const)
      vi.spyOn(HTMLElement.prototype, name, 'get').mockReturnValue(value);
    render(<QuickAddFab scrollRef={{ current: root }} resetKey="dashboard" onClick={vi.fn()} />);
    act(() => measured?.());
    return must(document.querySelector<HTMLElement>('button.fixed'), 'bouton flottant');
  };
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('une action dessous : il se pose juste au-dessus', () => {
    expect(setup().style.translate).toBe('0 -29px');
  });

  it('au premier geste, il ne bouge plus ; au défilement, il reprend sa place', () => {
    const fab = setup();
    act(() => {
      window.dispatchEvent(new Event('pointerdown'));
    });
    expect(measured).toBeUndefined();
    expect(fab.style.translate).toBe('0 -29px');
    cleanup();
    const again = setup();
    act(() => {
      window.dispatchEvent(new Event('scroll'));
    });
    expect(again.style.translate).toBe('');
  });
});
