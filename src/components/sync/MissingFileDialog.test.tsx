// @vitest-environment jsdom
// « Votre fichier Pécule est introuvable sur Drive » : trois issues claires, « Repartir de zéro »
// seulement après confirmation, et jamais de fermeture sans choix.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { MissingFileDialog } from './MissingFileDialog';
import type { FileProblem, FindOutcome, MissingFileOutcome } from '../../hooks/portfolio/missingFile';
import type { DriveBackup } from '../../services/googleDriveService';

afterEach(cleanup);

const november: DriveBackup = { id: 'b1', name: 'copie', month: '2026-11', createdTime: '2026-11-01T08:00:00.000Z' };
const setup = (
  copyAt: string | null,
  outcome: MissingFileOutcome = 'done',
  {
    problem = 'missing',
    backups = async () => [],
  }: { problem?: FileProblem; backups?: () => Promise<DriveBackup[]> } = {},
) => {
  const props = {
    info: { problem, copyAt, unreadable: false },
    onRestoreDevice: vi.fn(async () => outcome),
    onStartOver: vi.fn(async () => outcome),
    onRetryFind: vi.fn(async (): Promise<FindOutcome> => 'found'),
    listBackups: vi.fn(backups),
    restoreBackup: vi.fn(async () => outcome),
    confirm: vi.fn((_t: string, _m: string, ok: () => void | Promise<void>) => {
      void ok();
    }),
    onDone: vi.fn(),
  };
  render(<MissingFileDialog {...props} />);
  return props;
};

describe('MissingFileDialog', () => {
  it("propose la copie de l'appareil avec sa date, et la restaure d'un geste", async () => {
    const p = setup('2026-11-03T10:00:00.000Z');
    expect(screen.getByRole('dialog', { name: 'Votre fichier Pécule est introuvable sur Drive' })).toBeTruthy();
    expect(screen.getByText(/^Copie du 3 novembre/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Restaurer la copie de cet appareil' }));
    await waitFor(() => expect(p.onDone).toHaveBeenCalledWith('done'));
    expect(p.onRestoreDevice).toHaveBeenCalledTimes(1);
    expect(p.onStartOver).not.toHaveBeenCalled();
  });

  it("sans copie lisible : pas de bouton de restauration de l'appareil, mais les autres choix restent", () => {
    setup(null);
    expect(screen.queryByRole('button', { name: /Restaurer la copie de cet appareil/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Repartir de zéro' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Chercher à nouveau/ })).toBeTruthy();
  });

  it('« Repartir de zéro » demande une confirmation avant de rien créer', async () => {
    const p = setup('2026-11-03T10:00:00.000Z');
    fireEvent.click(screen.getByRole('button', { name: 'Repartir de zéro' }));
    expect(p.onStartOver).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Non, revenir au choix' }));
    expect(p.onStartOver).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Repartir de zéro' }));
    fireEvent.click(screen.getByRole('button', { name: 'Oui, repartir de zéro' }));
    await waitFor(() => expect(p.onStartOver).toHaveBeenCalledTimes(1));
  });

  it("échec : le message le dit, rien n'est fermé", async () => {
    const p = setup('2026-11-03T10:00:00.000Z', 'failed');
    fireEvent.click(screen.getByRole('button', { name: /Restaurer la copie de cet appareil/ }));
    await waitFor(() => expect(screen.getByText(/n'a pas pu être créé sur Drive/)).toBeTruthy());
    expect(p.onDone).not.toHaveBeenCalled();
  });

  it.each([
    ['damaged', 'Votre fichier Pécule est illisible sur Drive', 'Repartir de zéro'],
    ['empty', 'Le fichier Pécule de votre Drive est vide', 'Ouvrir ce fichier vide'],
  ] as const)('%s : la fenêtre dit ce qui se passe, avec les mêmes issues', (problem, title, zero) => {
    setup('2026-11-03T10:00:00.000Z', 'done', { problem });
    expect(screen.getByRole('dialog', { name: title })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Restaurer la copie de cet appareil/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: zero })).toBeTruthy();
  });

  it.each([
    ['done', null],
    ['found', null],
    ['backup-invalid', /Cette copie mensuelle est illisible/],
    ['failed', /n'a pas pu être créé sur Drive/],
    ['set-aside-failed', /n'a pas pu être mise de côté/],
  ] as const)('copie mensuelle, résultat « %s » : dit une seule fois, et justement', async (outcome, text) => {
    const p = setup('2026-11-03T10:00:00.000Z', outcome, { backups: async () => [november] });
    fireEvent.click(await screen.findByRole('button', { name: /novembre 2026/ }));
    await waitFor(() => expect(p.restoreBackup).toHaveBeenCalledWith('b1', 'de novembre 2026'));
    if (text) {
      expect(await screen.findByText(text)).toBeTruthy();
      expect(p.onDone).not.toHaveBeenCalled();
    } else await waitFor(() => expect(p.onDone).toHaveBeenCalledWith(outcome));
  });

  it('liste des copies illisible : dite, « Réessayer », et rappelée avant de repartir de zéro', async () => {
    let calls = 0;
    setup(null, 'done', {
      backups: async () => {
        calls += 1;
        if (calls === 1) throw new Error('réseau');
        return [november];
      },
    });
    expect(await screen.findByText(/liste des copies n'a pas pu être lue/)).toBeTruthy();
    expect(screen.queryByText(/Aucune copie mensuelle/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Repartir de zéro' }));
    expect(screen.getByText(/il en existe peut-être une à reprendre/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Non, revenir au choix' }));
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('button', { name: /novembre 2026/ })).toBeTruthy();
  });

  it('« Chercher à nouveau » sans succès : le dit au lieu de ne rien faire', async () => {
    const p = setup(null);
    p.onRetryFind.mockResolvedValueOnce('still');
    fireEvent.click(screen.getByRole('button', { name: /Chercher à nouveau/ }));
    expect(await screen.findByText('Le fichier est toujours introuvable.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Chercher à nouveau/ }));
    await waitFor(() => expect(p.onDone).toHaveBeenCalledWith('found'));
  });

  it('« Chercher à nouveau » : « Recherche… », une seule à la fois (AUDIT-UX-17)', async () => {
    const p = setup('2026-11-03T10:00:00.000Z');
    let answer: (found: FindOutcome) => void = () => {};
    p.onRetryFind.mockImplementationOnce(() => new Promise(r => (answer = r)));
    fireEvent.click(screen.getByRole('button', { name: /Chercher à nouveau/ }));
    const waiting = screen.getByRole<HTMLButtonElement>('button', { name: 'Recherche…' });
    expect(waiting.disabled).toBe(true);
    fireEvent.click(waiting);
    expect(p.onRetryFind).toHaveBeenCalledTimes(1);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /^Restaurer la copie/ }).disabled).toBe(true);
    answer('still');
    expect(await screen.findByText('Le fichier est toujours introuvable.')).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /Chercher à nouveau/ }).disabled).toBe(false);
  });

  it("« Chercher à nouveau » sans pouvoir joindre Drive : une panne n'est pas « toujours introuvable »", async () => {
    const p = setup(null);
    p.onRetryFind.mockResolvedValueOnce('unreachable');
    fireEvent.click(screen.getByRole('button', { name: /Chercher à nouveau/ }));
    expect(await screen.findByText(/Drive n'a pas pu être consulté/)).toBeTruthy();
    expect(screen.queryByText('Le fichier est toujours introuvable.')).toBeNull();
    expect(p.onDone).not.toHaveBeenCalled();
  });

  it('Échap ne ferme pas la fenêtre : il faut choisir', () => {
    setup('2026-11-03T10:00:00.000Z');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});
