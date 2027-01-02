// @vitest-environment jsdom
// Geste Retour (une entrée d'historique par fenêtre) et clavier à l'écran (la feuille du bas
// remonte au-dessus du clavier).
import { useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { getNavDepth, pushNavEntry, registerNav } from '../app/backHistory';
import { Modal } from './Modal';

const settle = () => new Promise<void>(r => setTimeout(r, 30));
/** Geste Retour : attend que le navigateur l'ait vraiment servi (un délai fixe échouait sur un ordinateur chargé). */
const goBack = async () => {
  const served = new Promise<void>(r => window.addEventListener('popstate', () => r(), { once: true }));
  window.history.back();
  await served;
  await settle();
};
const entryState = () => window.history.state as { pecModal?: boolean } | null;

describe('Geste Retour', () => {
  // La fenêtre retire elle-même son entrée en se fermant : la servir avant le test suivant.
  afterEach(async () => {
    cleanup();
    await vi.waitFor(() => expect(entryState()?.pecModal).toBeFalsy());
    await settle();
  });

  it("ouvrir pose une entrée ; Retour ferme la fenêtre sans changer l'adresse", async () => {
    window.history.replaceState(null, '', '/?partage=1');
    const onClose = vi.fn();
    const before = window.history.length;
    render(
      <Modal open onClose={onClose} label="Feuille" variant="sheet">
        <button>Ok</button>
      </Modal>,
    );
    expect(window.history.length).toBe(before + 1);
    expect(entryState()?.pecModal).toBe(true);
    await goBack();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(window.location.search).toBe('?partage=1');
  });

  it("fermée par Échap puis retirée : l'entrée est retirée, sans second appel", async () => {
    const onClose = vi.fn();
    const Host = ({ open }: { open: boolean }) => (
      <Modal open={open} onClose={onClose} label="Feuille">
        <button>Ok</button>
      </Modal>
    );
    const { rerender } = render(<Host open />);
    expect(entryState()?.pecModal).toBe(true);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    rerender(<Host open={false} />);
    await vi.waitFor(() => expect(entryState()?.pecModal).toBeFalsy());
    await settle();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('écran changé dès la fermeture : un Retour revient à l’écran d’avant', async () => {
    const onNav = vi.fn();
    const stop = registerNav(onNav);
    const sheet = (open: boolean) => (
      <Modal open={open} onClose={() => {}} label="Feuille">
        <button>Ok</button>
      </Modal>
    );
    const { rerender } = render(sheet(true));
    const before = getNavDepth();
    rerender(sheet(false));
    // Le navigateur n'a pas encore retiré l'entrée de la feuille.
    expect(entryState()?.pecModal).toBe(true);
    const depth = pushNavEntry();
    expect(depth).toBe(before + 1);
    await vi.waitFor(() => expect(window.history.state).toEqual({ pecNav: depth }));
    await settle();
    expect(window.history.state).toEqual({ pecNav: depth });
    expect(onNav).not.toHaveBeenCalled();
    await goBack();
    expect(onNav).toHaveBeenCalledTimes(1);
    stop();
  });

  it('fenêtres empilées : un Retour ferme la plus haute seulement', async () => {
    const low = vi.fn(),
      high = vi.fn();
    const Both = ({ withHigh }: { withHigh: boolean }) => (
      <>
        <Modal open onClose={low} label="Dessous">
          <button>A</button>
        </Modal>
        <Modal open={withHigh} onClose={high} label="Dessus">
          <button>B</button>
        </Modal>
      </>
    );
    const { rerender } = render(<Both withHigh={false} />);
    rerender(<Both withHigh />);
    await goBack();
    expect(high).toHaveBeenCalledTimes(1);
    expect(low).not.toHaveBeenCalled();
  });

  it('feuille à étapes : Retour mène à l’étape 1, puis ferme (le voile qui ne ferme pas n’y change rien)', async () => {
    const onClose = vi.fn();
    const Steps = () => {
      const [step, setStep] = useState(2);
      return (
        <Modal
          open
          onClose={onClose}
          label="Parcours"
          variant="page"
          closeOnScrim={false}
          onBack={step === 2 ? () => setStep(1) : undefined}
        >
          <button>Étape {step}</button>
        </Modal>
      );
    };
    render(<Steps />);
    await goBack();
    expect(screen.getByRole('button', { name: 'Étape 1' })).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    await goBack();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('étape précédente : l’entrée est remise aussitôt, un second Retour immédiat ne quitte pas l’écran', async () => {
    render(
      <Modal open onClose={() => {}} label="Parcours" onBack={() => {}}>
        <button>Ok</button>
      </Modal>,
    );
    const seen: unknown[] = [];
    const look = () => seen.push(entryState()?.pecModal);
    window.addEventListener('popstate', look);
    await goBack();
    window.removeEventListener('popstate', look);
    expect(seen).toEqual([true]);
  });

  it('deux Retours très rapprochés sous une question : l’historique ne recule jamais d’un cran de trop', async () => {
    window.history.replaceState({ avant: true }, '');
    // Horloge des fenêtres arrêtée : le second Retour arrive toujours avant que l'entrée soit remise.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const Host = () => {
      const [asking, setAsking] = useState(false);
      return (
        <>
          <Modal open onClose={() => setAsking(true)} label="Saisie">
            <button>A</button>
          </Modal>
          <Modal open={asking} onClose={() => setAsking(false)} label="Question">
            <button onClick={() => setAsking(false)}>Continuer</button>
          </Modal>
        </>
      );
    };
    render(<Host />);
    const quickBack = async () => {
      // `act` et non `findBy` : l'attente de Testing Library compte sur l'horloge arrêtée.
      await act(async () => {
        const served = new Promise<void>(r => window.addEventListener('popstate', () => r(), { once: true }));
        window.history.back();
        await served;
      });
      fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    };
    await quickBack();
    await quickBack();
    act(() => {
      vi.advanceTimersByTime(100);
    });
    vi.useRealTimers();
    expect(entryState()?.pecModal).toBe(true);
    cleanup();
    await vi.waitFor(() => expect(window.history.state).toEqual({ avant: true }));
    // Un Retour compté en trop ne mange pas le geste suivant.
    const onClose = vi.fn();
    render(
      <Modal open onClose={onClose} label="Suivante">
        <button>B</button>
      </Modal>,
    );
    await goBack();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("fenêtre qui reste ouverte après Retour (confirmation d'abandon) : l'entrée revient", async () => {
    render(
      <Modal open onClose={() => {}} label="Reste">
        <button>Ok</button>
      </Modal>,
    );
    window.history.back();
    await new Promise(r => setTimeout(r, 150));
    expect(entryState()?.pecModal).toBe(true);
  });

  it('sous le verrou (fenêtre inerte) : Retour ne ferme pas', async () => {
    const onClose = vi.fn();
    render(
      <div {...{ inert: true }}>
        <Modal open onClose={onClose} label="Fenêtre">
          <input aria-label="Champ" />
        </Modal>
      </div>,
    );
    await goBack();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('Feuille du bas et clavier', () => {
  type FakeVV = EventTarget & { height: number; offsetTop: number; scale: number };
  const fakeViewport = (height: number): FakeVV => Object.assign(new EventTarget(), { height, offsetTop: 0, scale: 1 });
  const original = Object.getOwnPropertyDescriptor(window, 'visualViewport');
  const install = (vv: FakeVV | undefined) =>
    Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
  afterEach(async () => {
    cleanup();
    await settle();
    if (original) Object.defineProperty(window, 'visualViewport', original);
    else delete (window as unknown as Record<string, unknown>).visualViewport;
  });
  const overlayOf = () => screen.getByRole('dialog').parentElement!;

  it('suit le viewport visuel : variable posée avec le clavier, à zéro sans', () => {
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    const vv = fakeViewport(800);
    install(vv);
    render(
      <Modal open onClose={() => {}} label="Feuille" variant="sheet">
        <input aria-label="Champ" />
      </Modal>,
    );
    expect(overlayOf().style.getPropertyValue('--kb-inset')).toBe('0px');
    vv.height = 500;
    vv.dispatchEvent(new Event('resize'));
    expect(overlayOf().style.getPropertyValue('--kb-inset')).toBe('300px');
    vv.height = 790; // barre d'adresse : pas un clavier
    vv.dispatchEvent(new Event('resize'));
    expect(overlayOf().style.getPropertyValue('--kb-inset')).toBe('0px');
  });

  it('pincement (zoom) : pas pris pour un clavier', () => {
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    const vv = fakeViewport(400);
    vv.scale = 2;
    install(vv);
    render(
      <Modal open onClose={() => {}} label="Feuille" variant="sheet">
        <p>Texte</p>
      </Modal>,
    );
    expect(overlayOf().style.getPropertyValue('--kb-inset')).toBe('0px');
  });

  it('boîte centrée ou sans viewport visuel : rien ne change', () => {
    install(fakeViewport(400));
    const { unmount } = render(
      <Modal open onClose={() => {}} label="Boîte">
        <p>Texte</p>
      </Modal>,
    );
    expect(overlayOf().style.getPropertyValue('--kb-inset')).toBe('');
    unmount();
    install(undefined);
    render(
      <Modal open onClose={() => {}} label="Feuille" variant="sheet">
        <p>Texte</p>
      </Modal>,
    );
    expect(overlayOf().style.getPropertyValue('--kb-inset')).toBe('');
  });
});
