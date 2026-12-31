// @vitest-environment jsdom
// Versions mises de côté : « illisibles » n'est pas « aucune », et une issue est proposée (AUDIT-DATA-16).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SetAsideVersionsPanel } from './SetAsideVersionsPanel';
import { ToastContext } from '../Toast';
import { SetAsideUnreadable, type SetAsideVersion } from '../../services/setAsideVersions';

afterEach(cleanup);
const setup = (list: () => Promise<SetAsideVersion[]>, clear = vi.fn(async () => {})) => {
  const toast = vi.fn();
  const confirm = vi.fn((_t: string, _m: string, ok: () => void | Promise<void>) => {
    void ok();
  });
  render(
    <ToastContext.Provider value={toast}>
      <SetAsideVersionsPanel list={list} recover={async () => true} clear={clear} confirm={confirm} />
    </ToastContext.Provider>,
  );
  return { toast, confirm, clear };
};

describe('SetAsideVersionsPanel', () => {
  it('perdues (clé effacée) : dit, et « Les supprimer » débloque la suite', async () => {
    const list = vi
      .fn<() => Promise<SetAsideVersion[]>>()
      .mockRejectedValueOnce(new SetAsideUnreadable(true, null))
      .mockResolvedValue([]);
    const { confirm, clear, toast } = setup(list);
    expect(await screen.findByText(/ne peuvent plus être lues sur cet appareil/)).toBeTruthy();
    expect(screen.queryByText('Aucune version mise de côté.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Les supprimer' }));
    expect(confirm).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(clear).toHaveBeenCalled());
    expect(await screen.findByText('Aucune version mise de côté.')).toBeTruthy();
    expect(toast).toHaveBeenCalledWith({ message: 'Versions illisibles supprimées', kind: 'success' });
  });

  it("stockage protégé indisponible pour l'instant : « Réessayer », rien à supprimer", async () => {
    const list = vi
      .fn<() => Promise<SetAsideVersion[]>>()
      .mockRejectedValueOnce(new SetAsideUnreadable(false, null))
      .mockResolvedValue([]);
    setup(list);
    expect(await screen.findByText(/pour l'instant : le stockage protégé/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Les supprimer' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText('Aucune version mise de côté.')).toBeTruthy();
  });

  it('suppression refusée par le navigateur : dite, et la question reste posée', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { toast } = setup(
      vi.fn(async () => {
        throw new SetAsideUnreadable(true, null);
      }),
      vi.fn(async () => {
        throw new Error('bloqué');
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Les supprimer' }));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith({ message: expect.stringContaining('Suppression impossible'), kind: 'error' }),
    );
    expect(await screen.findByRole('button', { name: 'Les supprimer' })).toBeTruthy();
    warn.mockRestore();
  });
});
