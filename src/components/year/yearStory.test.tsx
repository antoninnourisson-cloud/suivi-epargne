// @vitest-environment jsdom
// « Votre année » en plein écran (une page à la fois) et image à partager, sans aucun montant.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { YearInReview } from '../../lib/yearReview';
import { YearShareSheet } from './YearShareSheet';
import { YearStory } from './YearStory';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const story = {
  year: 2026,
  complete: false,
  gamification: true,
  empty: false,
  pages: [
    { id: 'saved', label: 'Mis de côté en 2026', value: '7 200 €', text: 'Versements moins retraits.' },
    { id: 'good-months', label: 'Bons mois', value: '9 sur 11', text: 'Au moins 500 €.' },
    {
      id: 'milestones',
      label: 'Jalons atteints',
      value: '1',
      text: '1 jalon franchi.',
      items: ['3 bons mois d’affilée'],
    },
  ],
  facts: { good: 9, counted: 11, bestStreak: 6, bestMonth: 10, rate: 24 },
} as unknown as YearInReview;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('plein écran', () => {
  it('avance d’un appui, avec les boutons et les flèches ; s’arrête aux deux bouts ; propose le partage à la fin', () => {
    const onShare = vi.fn(),
      onClose = vi.fn();
    render(<YearStory open story={story} onClose={onClose} onShare={onShare} />);
    expect(screen.getByRole('dialog', { name: 'Votre année 2026, page par page' })).toBeTruthy();
    expect(screen.getByText('7 200 €')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Précédent' })).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('button', { name: 'Suivant' }));
    expect(screen.getByText('9 sur 11')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(screen.getByText('7 200 €')).toBeTruthy();
    fireEvent.click(screen.getByTestId('year-story-page'), { clientX: 10 });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByText(/3 bons mois d’affilée/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Suivant' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Partager sans montant' }));
    expect(onShare).toHaveBeenCalledOnce();
  });
  it('sans rien à partager : « Terminer »', () => {
    const onClose = vi.fn();
    render(<YearStory open story={{ ...story, pages: story.pages.slice(0, 1) }} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Terminer' }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('image à partager', () => {
  beforeEach(() => {
    vi.stubGlobal('Path2D', class {});
    const g = new Proxy({ measureText: (s: string) => ({ width: s.length * 18 }) } as Record<string, unknown>, {
      get: (t, k: string) => t[k] ?? vi.fn(),
      set: () => true,
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(g as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(PNG);
  });
  const share = (canShare: boolean, fn = vi.fn(async () => undefined)) => {
    Object.assign(navigator, { share: fn, canShare: () => canShare });
    return fn;
  };
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'share');
    Reflect.deleteProperty(navigator, 'canShare');
  });

  it('taux décoché au départ, chaque ligne se décoche, l’image part en fichier', async () => {
    const send = share(true);
    render(<YearShareSheet open story={story} onClose={() => undefined} />);
    const image = await screen.findByRole('img');
    expect(image.getAttribute('alt')).toBe(
      "Aperçu : année 2026, 9 bons mois sur 11 mois d'épargne, 6 d'affilée ma plus belle série de bons mois, Novembre mon mois record",
    );
    expect(screen.getByRole('checkbox', { name: /24 %/ })).toHaveProperty('checked', false);
    fireEvent.click(screen.getByRole('checkbox', { name: /Novembre/ }));
    await waitFor(() => expect(screen.getByRole('img').getAttribute('alt')).not.toContain('Novembre'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Partager' }));
    });
    const [[sent]] = send.mock.calls as unknown as [[{ files: File[] }]];
    expect(sent.files[0]).toMatchObject({ name: 'mon-annee-2026.png', type: 'image/png' });
    for (const box of screen.getAllByRole('checkbox')) if ((box as HTMLInputElement).checked) fireEvent.click(box);
    expect(screen.getByRole('button', { name: 'Partager' })).toHaveProperty('disabled', true);
  });
  it('partage refermé : rien à dire ; partage en échec : proposer l’enregistrement', async () => {
    const send = share(
      true,
      vi.fn(async () => {
        throw Object.assign(new Error('non'), { name: 'AbortError' });
      }),
    );
    render(<YearShareSheet open story={story} onClose={() => undefined} />);
    await screen.findByRole('img');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Partager' }));
    });
    expect(screen.getByRole('alert').textContent).toBe('');
    send.mockImplementationOnce(async () => {
      throw new Error('refusé');
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Partager' }));
    });
    expect(screen.getByRole('alert').textContent).toMatch(/enregistrez l'image/);
  });
  it('sans partage de fichiers : l’image s’enregistre', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    render(<YearShareSheet open story={story} onClose={() => undefined} />);
    await screen.findByRole('img');
    expect(screen.queryByRole('button', { name: 'Partager' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: "Enregistrer l'image" }));
    expect(click).toHaveBeenCalledOnce();
  });
});
