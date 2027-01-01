// @vitest-environment jsdom
// Listes lues sur le serveur : une panne n'est jamais « aucun appareil » (AUDIT-BUG-04).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const server = vi.hoisted(() => ({
  isBackendEnabled: () => true,
  listPushDevices: vi.fn(),
  removePushDevice: vi.fn(),
  getServerHealth: vi.fn(),
  listServerSessions: vi.fn(async () => []),
  revokeServerSession: vi.fn(),
  logoutAllDevices: vi.fn(),
  deleteServerAccount: vi.fn(),
}));
vi.mock('../services/backendService', async () => ({
  ...(await vi.importActual<object>('../services/backendService')),
  ...server,
}));

import { ServerSecurityPanel } from './SettingsPanels';
import { ToastContext } from './Toast';
import { must } from '../lib/must';
import { NetworkError } from '../lib/networkError';

const phone = { id: 'p1', host: 'fcm.googleapis.com', current: false, createdAt: '2026-10-01T08:00:00.000Z' };
const setup = () => {
  const toast = vi.fn();
  const confirm = vi.fn<(title: string, message: string, onOk: () => void | Promise<void>) => void>();
  render(
    <ToastContext.Provider value={toast}>
      <ServerSecurityPanel
        discreet={false}
        onToggleDiscreet={() => {}}
        confirm={confirm}
        onSignedOutEverywhere={() => {}}
      />
    </ToastContext.Provider>,
  );
  return { toast, confirm };
};
beforeEach(() => {
  server.listPushDevices.mockReset().mockResolvedValue([phone]);
  server.removePushDevice.mockReset();
  server.getServerHealth.mockReset().mockResolvedValue({ lastRunAt: null });
});
afterEach(cleanup);

describe('ServerSecurityPanel : appareils notifiés', () => {
  it('serveur injoignable : message et « Réessayer », jamais « Aucun appareil »', async () => {
    server.listPushDevices.mockRejectedValueOnce(new NetworkError('Failed to fetch'));
    setup();
    expect(await screen.findByText(/liste des appareils n'a pas pu être lue/)).toBeTruthy();
    expect(screen.queryByText('Aucun appareil.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText(/Android \/ Chrome/)).toBeTruthy();
  });

  it("retrait refusé par le serveur : dit, et l'appareil reste dans la liste", async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    server.removePushDevice.mockRejectedValueOnce(new NetworkError('Failed to fetch'));
    const { toast, confirm } = setup();
    fireEvent.click(await screen.findByRole('button', { name: /Retirer l'appareil/ }));
    await act(async () => must(confirm.mock.calls[0], 'question')[2]());
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith({ message: expect.stringContaining("n'a pas été retiré"), kind: 'error' }),
    );
    expect(screen.getByText(/Android \/ Chrome/)).toBeTruthy();
    warn.mockRestore();
  });

  it('un toucher sur la corbeille demande d’abord, en nommant l’appareil et ce qu’il perd (AUDIT-UX-16)', async () => {
    const { toast, confirm } = setup();
    fireEvent.click(await screen.findByRole('button', { name: "Retirer l'appareil Android / Chrome" }));
    expect(server.removePushDevice).not.toHaveBeenCalled();
    const [title, message, onOk] = must(confirm.mock.calls[0], 'question');
    expect(title).toBe('Ne plus notifier Android / Chrome ?');
    expect(message).toMatch(/ne recevra plus vos rappels.*réactiver depuis cet appareil/);
    await act(async () => onOk());
    expect(server.removePushDevice).toHaveBeenCalledWith('p1');
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ kind: 'success' }));
  });
});
