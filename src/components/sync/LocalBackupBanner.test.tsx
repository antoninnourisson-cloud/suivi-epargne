// @vitest-environment jsdom
// Copie de l'appareil jamais envoyée : ce qu'elle change est dit, et aucune des deux issues ne perd rien.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LocalBackupBanner } from './LocalBackupBanner';
import { ToastContext } from '../Toast';
import { emptyData, migrate } from '../../lib/schema';
import type { LocalBackupOutcome } from '../../hooks/portfolio/syncShared';

afterEach(cleanup);

const withBalance = (total: number, name = 'Livret A') =>
  migrate({
    ...emptyData(),
    accounts: [
      {
        id: 'a',
        name,
        institution: 'B',
        type: 'Livret A',
        totalAmount: total,
        ownedAmount: total,
        parentalCapital: 0,
        movements: [],
      },
    ],
  });
const setup = (outcome: LocalBackupOutcome, ignored = true, backupData = withBalance(300)) => {
  const toast = vi.fn();
  const undo = vi.fn(async () => true);
  const onRestore = vi.fn(async () => outcome);
  const onIgnore = vi.fn(async () => ignored);
  render(
    <ToastContext.Provider value={toast}>
      <LocalBackupBanner
        backup={{ savedAt: '2026-10-19T08:00:00.000Z', data: backupData }}
        shown={withBalance(100)}
        onRestore={onRestore}
        onIgnore={onIgnore}
        undo={undo}
      />
    </ToastContext.Provider>,
  );
  return { toast, undo, onRestore, onIgnore };
};
const restore = () => fireEvent.click(screen.getByRole('button', { name: 'Restaurer cette sauvegarde' }));

describe('LocalBackupBanner', () => {
  it('dit ce que la copie change, en euros', () => {
    setup({ ok: true });
    expect(screen.getByRole('status').textContent).toMatch(/19 octobre.*jamais arrivées sur Drive/);
    expect(screen.getByRole('status').textContent?.replace(/\s/g, ' ')).toMatch(
      /Livret A : 300 € dans cette sauvegarde, 100 € à l'écran\./,
    );
  });

  it("restaurer : « Annuler » remet l'état d'avant", async () => {
    const { toast, undo } = setup({ ok: true, undoId: 'v1' });
    restore();
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ message: 'Sauvegarde restaurée', kind: 'success' })),
    );
    toast.mock.calls[0][0].action.onClick();
    await waitFor(() => expect(undo).toHaveBeenCalledWith('v1'));
    await waitFor(() => expect(toast).toHaveBeenLastCalledWith({ message: 'Restauration annulée', kind: 'success' }));
  });

  it("Drive a changé : l'écran de choix prend le relais, sans message « restaurée »", async () => {
    const { toast, onRestore } = setup({ ok: true, compare: true });
    restore();
    await waitFor(() => expect(onRestore).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Ignorer' }).disabled).toBe(false),
    );
    expect(toast).not.toHaveBeenCalled();
  });

  it.each([
    ['set-aside-failed', /rien n'a été remplacé\. Voyez « Versions mises de côté »/],
    ['not-loaded', /ne sont pas affichées/],
    ['offline-changed', /il faut du réseau/],
    ['conflict-open', /vous attend déjà/],
  ] as const)('refus (%s) : dit pourquoi', async (why, text) => {
    const { toast } = setup({ ok: false, why });
    restore();
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ message: expect.stringMatching(text), kind: 'error' }));
  });

  it('ignorer : gardée 30 jours, ou elle reste proposée', async () => {
    const first = setup({ ok: true });
    fireEvent.click(screen.getByRole('button', { name: 'Ignorer' }));
    await waitFor(() =>
      expect(first.toast).toHaveBeenCalledWith({
        message: expect.stringContaining('gardée 30 jours'),
        kind: 'success',
      }),
    );
    cleanup();
    const second = setup({ ok: true }, false);
    fireEvent.click(screen.getByRole('button', { name: 'Ignorer' }));
    await waitFor(() =>
      expect(second.toast).toHaveBeenCalledWith({ message: expect.stringContaining('reste proposée'), kind: 'error' }),
    );
  });
});
