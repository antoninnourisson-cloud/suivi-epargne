// @vitest-environment jsdom
// Lire une image : rien ne part avant le bouton, clé manquante, message si rien d'utile, erreurs.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CaptureError } from '../../services/captureReader';
import { CaptureReader } from './CaptureReader';
import { cropImage } from './cropImage';

afterEach(cleanup);
const image = new File(['x'], 'capture.png', { type: 'image/png' });
const setup = (over: Partial<React.ComponentProps<typeof CaptureReader<string>>> = {}) => {
  const p = {
    title: 'Soldes',
    intro: 'i',
    privacy: 'part chez Google',
    accept: 'image/*',
    geminiApiKey: 'k',
    read: vi.fn(async () => 'lu'),
    onRead: vi.fn(() => null as string | null),
    onClose: vi.fn(),
    onOpenKeys: vi.fn(),
    ...over,
  };
  render(<CaptureReader {...p} />);
  return p;
};

describe('CaptureReader', () => {
  it('fichier choisi, prévenu, puis lu seulement au bouton', async () => {
    const p = setup();
    expect(screen.getByText('part chez Google')).toBeTruthy();
    fireEvent.change(screen.getByTestId('capture-file'), { target: { files: [image] } });
    expect(p.read).not.toHaveBeenCalled();
    expect(await screen.findByLabelText('Couper le haut')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: "Lire l'image" }));
    await waitFor(() => expect(p.onRead).toHaveBeenCalledWith('lu'));
    expect(p.read).toHaveBeenCalledWith(image, 'k');
  });
  it('un PDF se nomme un fichier, pas une image, et ne se recadre pas', async () => {
    const pdf = new File(['x'], 'avis.pdf', { type: 'application/pdf' });
    setup({ file: pdf, accept: 'image/*,application/pdf' });
    expect(await screen.findByRole('button', { name: 'Autre fichier' })).toBeTruthy();
    expect(screen.queryByLabelText('Couper le haut')).toBeNull();
    expect(screen.queryByText(/Autre image/)).toBeNull();
  });
  it('sans clé : le bouton ne lit pas et mène aux Paramètres', () => {
    const p = setup({ file: image, geminiApiKey: '' });
    expect((screen.getByRole('button', { name: "Lire l'image" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /Ajouter la clé Gemini/ }));
    expect(p.onOpenKeys).toHaveBeenCalled();
  });
  it('rien d utile, ou lecture refusée : le message s affiche et la feuille reste', async () => {
    const read = vi.fn(async () => 'lu');
    const p = setup({ file: image, read, onRead: vi.fn(() => 'Aucun solde lisible.') });
    fireEvent.click(screen.getByRole('button', { name: "Lire l'image" }));
    expect((await screen.findByRole('alert')).textContent).toBe('Aucun solde lisible.');
    read.mockRejectedValueOnce(new CaptureError('Clé refusée.', true));
    fireEvent.click(screen.getByRole('button', { name: "Lire l'image" }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Clé refusée.'));
    expect(p.onClose).not.toHaveBeenCalled();
  });
  it('rien à couper : le fichier d origine ; canevas indisponible : une erreur, jamais l image entière', async () => {
    const img = document.createElement('img');
    expect(await cropImage(image, img, 0, 0)).toBe(image);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    await expect(cropImage(image, img, 0.1, 0)).rejects.toThrow(/recadrée/);
    vi.restoreAllMocks();
  });
});
