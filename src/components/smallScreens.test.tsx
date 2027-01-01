// @vitest-environment jsdom
// Petites pièces d'écran : invitation à installer, écran de démarrage, total banque, lien de la clé Gemini.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { InstallPrompt } from './InstallPrompt';
import { BootSkeleton } from './BootSkeleton';
import { AccountTotal } from './AccountTotal';
import { GeminiKeyLink, GEMINI_KEY_URL } from './GeminiKeyLink';
import { formatEUR } from '../lib/format';
import * as install from '../services/installPrompt';

vi.mock('../services/installPrompt', () => ({
  canPromptInstall: vi.fn(() => false),
  isStandalone: vi.fn(() => false),
  mobilePlatform: vi.fn((): 'android' | 'ios' | null => 'android'),
  onInstallAvailabilityChange: vi.fn(() => () => {}),
  promptInstall: vi.fn(async () => true),
}));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 10, 10) });
  localStorage.clear();
  vi.mocked(install.mobilePlatform).mockReturnValue('android');
  vi.mocked(install.isStandalone).mockReturnValue(false);
  vi.mocked(install.canPromptInstall).mockReturnValue(false);
  vi.mocked(install.promptInstall).mockResolvedValue(true);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const title = "Installez l'app pour recevoir vos rappels";

describe('Invitation à installer', () => {
  it('rien sur ordinateur ni dans l’app déjà installée', () => {
    vi.mocked(install.mobilePlatform).mockReturnValue(null);
    const first = render(<InstallPrompt />);
    expect(first.container.innerHTML).toBe('');
    first.unmount();
    vi.mocked(install.mobilePlatform).mockReturnValue('android');
    vi.mocked(install.isStandalone).mockReturnValue(true);
    expect(render(<InstallPrompt />).container.innerHTML).toBe('');
  });

  it('iPhone : la marche à suivre dans Safari, sans bouton « Installer »', () => {
    vi.mocked(install.mobilePlatform).mockReturnValue('ios');
    vi.mocked(install.canPromptInstall).mockReturnValue(true);
    render(<InstallPrompt />);
    expect(document.body.textContent).toContain('Dans Safari');
    expect(screen.queryByRole('button', { name: 'Installer' })).toBeNull();
  });

  it('Android : d’abord le menu de Chrome, puis le bouton dès que le navigateur le propose', async () => {
    render(<InstallPrompt />);
    expect(document.body.textContent).toContain('Dans Chrome');
    const notify = vi.mocked(install.onInstallAvailabilityChange).mock.calls.at(-1)?.[0];
    vi.mocked(install.canPromptInstall).mockReturnValue(true);
    act(() => notify?.());
    expect(document.body.textContent).not.toContain('Dans Chrome');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Installer' }));
    });
    expect(screen.queryByText(title)).toBeNull();
  });

  it('installation refusée : l’encart reste', async () => {
    vi.mocked(install.canPromptInstall).mockReturnValue(true);
    vi.mocked(install.promptInstall).mockResolvedValue(false);
    render(<InstallPrompt />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Installer' }));
    });
    expect(screen.getByText(title)).toBeTruthy();
  });

  it('masquée 30 jours, pas un de plus', () => {
    const first = render(<InstallPrompt />);
    fireEvent.click(screen.getByRole('button', { name: 'Masquer pendant 30 jours' }));
    expect(screen.queryByText(title)).toBeNull();
    first.unmount();
    vi.setSystemTime(new Date(2027, 1, 8, 10));
    const second = render(<InstallPrompt />);
    expect(screen.queryByText(title)).toBeNull();
    second.unmount();
    vi.setSystemTime(new Date(2027, 1, 9, 10));
    render(<InstallPrompt />);
    expect(screen.getByText(title)).toBeTruthy();
  });
});

describe('Écran de démarrage', () => {
  it('attente annoncée, aucune action possible avant le chargement', () => {
    const { rerender } = render(<BootSkeleton kind="figure" />);
    expect(screen.getByRole('status').textContent).toBe('Chargement de vos données…');
    expect(screen.getByRole('main').getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    rerender(<BootSkeleton kind="list" message="Connexion à Google…" />);
    expect(screen.getByRole('status').textContent).toBe('Connexion à Google…');
  });
});

describe('Total banque d’un compte partagé', () => {
  const flat = (s: string | null) => (s ?? '').replace(/\s/g, ' ');

  it('les deux parts additionnées, au centime, à sept chiffres', () => {
    const { container } = render(<AccountTotal account={{ ownedAmount: 1_234_567.1, parentalCapital: 0.2 }} />);
    expect(flat(container.textContent)).toBe(`Total banque : ${flat(formatEUR(1_234_567.3, 2))}`);
  });

  it('une seule part, ou part négative : rien', () => {
    for (const account of [
      { ownedAmount: 100, parentalCapital: 0 },
      { ownedAmount: 0, parentalCapital: 100 },
      { ownedAmount: -5, parentalCapital: 100 },
    ]) {
      const view = render(<AccountTotal account={account} />);
      expect(view.container.innerHTML).toBe('');
      view.unmount();
    }
  });
});

describe('Lien de la clé Gemini', () => {
  it('s’ouvre dans un nouvel onglet, dit comme tel, sans passer la page d’origine', () => {
    render(<GeminiKeyLink />);
    const link = screen.getByRole('link', { name: /Créer une clé Gemini\s*\(nouvel onglet\)/ });
    expect(link.getAttribute('href')).toBe(GEMINI_KEY_URL);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });
});
