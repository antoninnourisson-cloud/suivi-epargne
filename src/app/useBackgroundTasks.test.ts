// @vitest-environment jsdom
// Pastille de l'icône : elle suit la connexion et le jour, pas seulement les données (AUDIT-BUG-12).
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyData, migrate } from '../lib/schema';
import { useAppBadge, useCloudBackup, usePersistentStorage } from './useBackgroundTasks';

const backup = vi.hoisted(() => ({
  enabled: true,
  maybeAutoUpload: vi.fn(async (_data: unknown) => true),
  checkServerCopy: vi.fn(async () => true),
  requestPersistOnce: vi.fn(),
}));
vi.mock('../services/backendService', () => ({ isBackendEnabled: () => backup.enabled }));
vi.mock('../services/cloudBackup', () => ({
  maybeAutoUpload: backup.maybeAutoUpload,
  checkServerCopy: backup.checkServerCopy,
}));
vi.mock('../services/persistentStorage', () => ({ requestPersistOnce: backup.requestPersistOnce }));

// Un mouvement régulier attendu le 15 : à faire à partir de ce jour-là.
const data = migrate({
  ...emptyData(),
  accounts: [
    {
      id: 'a',
      name: 'Livret A',
      institution: 'B',
      type: 'Livret A',
      totalAmount: 100,
      ownedAmount: 100,
      parentalCapital: 0,
      movements: [],
      openedAt: '2026-01-02',
    },
  ],
  recurringMovements: [
    { id: 'r', accountId: 'a', amount: 50, type: 'IN', dayOfMonth: 15, label: 'Virement régulier', active: true },
  ],
});

const setAppBadge = vi.fn(async (_n?: number) => {});
const clearAppBadge = vi.fn(async () => {});
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 9, 14, 22, 0));
  setAppBadge.mockClear();
  clearAppBadge.mockClear();
  Object.assign(navigator, { setAppBadge, clearAppBadge });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('useAppBadge', () => {
  it("app restée ouverte la nuit : l'échéance du jour entre dans la pastille à minuit", () => {
    renderHook(() => useAppBadge(data, true, false));
    expect(clearAppBadge).toHaveBeenCalled();
    expect(setAppBadge).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(2 * 60 * 60 * 1000 + 1000);
    });
    expect(setAppBadge).toHaveBeenLastCalledWith(1);
  });

  it('déconnexion : effacée ; ouverture en cours : laissée telle quelle', () => {
    vi.setSystemTime(new Date(2026, 9, 16, 9, 0));
    const { rerender } = renderHook(({ shown, out }) => useAppBadge(data, shown, out), {
      initialProps: { shown: false, out: false },
    });
    expect(setAppBadge).not.toHaveBeenCalled();
    expect(clearAppBadge).not.toHaveBeenCalled();
    rerender({ shown: true, out: false });
    expect(setAppBadge).toHaveBeenLastCalledWith(1);
    rerender({ shown: false, out: true });
    expect(clearAppBadge).toHaveBeenCalledTimes(1);
  });
});

describe('useCloudBackup', () => {
  beforeEach(() => {
    backup.enabled = true;
    backup.maybeAutoUpload.mockReset().mockResolvedValue(true);
    backup.checkServerCopy.mockReset().mockResolvedValue(true);
  });

  /** Fait avancer l'heure, puis laisse le code de la sauvegarde se charger et répondre. */
  const wait = async (ms: number) => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
      await vi.dynamicImportSettled();
    });
  };
  const open = (ready: boolean) =>
    renderHook(({ doc, ok }) => useCloudBackup(doc, ok), { initialProps: { doc: data, ok: ready } });

  it("tant que les données ne sont pas sûres d'être celles de Drive, rien ne part", async () => {
    const { rerender } = open(false);
    await wait(120_000);
    rerender({ doc: { ...data }, ok: false });
    await wait(120_000);
    expect(backup.maybeAutoUpload).not.toHaveBeenCalled();
    expect(backup.checkServerCopy).not.toHaveBeenCalled();
  });

  it('part après 30 secondes de calme, pas avant, avec le document affiché', async () => {
    open(true);
    await wait(29_999);
    expect(backup.maybeAutoUpload).not.toHaveBeenCalled();
    await wait(1);
    expect(backup.maybeAutoUpload).toHaveBeenCalledTimes(1);
    expect(backup.maybeAutoUpload).toHaveBeenCalledWith(data);
    expect(backup.checkServerCopy).not.toHaveBeenCalled();
  });

  it("une modification relance l'attente, et seul le dernier document part", async () => {
    const { rerender } = open(true);
    await wait(20_000);
    const changed = { ...data };
    rerender({ doc: changed, ok: true });
    await wait(29_999);
    expect(backup.maybeAutoUpload).not.toHaveBeenCalled();
    await wait(1);
    expect(backup.maybeAutoUpload).toHaveBeenCalledTimes(1);
    expect(backup.maybeAutoUpload.mock.calls[0]?.[0]).toBe(changed);
  });

  it('un conflit ou une saisie en suspens avant les 30 secondes annule l’envoi', async () => {
    const { rerender } = open(true);
    await wait(29_000);
    rerender({ doc: data, ok: false });
    await wait(120_000);
    expect(backup.maybeAutoUpload).not.toHaveBeenCalled();
  });

  it('écran fermé avant les 30 secondes : aucun envoi', async () => {
    const { unmount } = open(true);
    await wait(29_000);
    unmount();
    await wait(120_000);
    expect(backup.maybeAutoUpload).not.toHaveBeenCalled();
  });

  it('rien à envoyer cette fois : la copie du serveur est contrôlée à la place', async () => {
    backup.maybeAutoUpload.mockResolvedValue(false);
    open(true);
    await wait(30_000);
    expect(backup.checkServerCopy).toHaveBeenCalledTimes(1);
  });

  it("un envoi ou un contrôle en panne ne remonte pas jusqu'à l'écran", async () => {
    backup.maybeAutoUpload.mockRejectedValueOnce(new Error('réseau coupé'));
    const { rerender } = open(true);
    await wait(30_000);
    expect(backup.checkServerCopy).not.toHaveBeenCalled();
    backup.maybeAutoUpload.mockResolvedValueOnce(false);
    backup.checkServerCopy.mockRejectedValueOnce(new Error('serveur muet'));
    rerender({ doc: { ...data }, ok: true });
    // Une promesse rejetée sans être rattrapée ferait échouer la série.
    await wait(30_000);
    expect(backup.checkServerCopy).toHaveBeenCalledTimes(1);
  });

  it("sans serveur configuré, rien n'est envoyé ni contrôlé", async () => {
    backup.enabled = false;
    open(true);
    await wait(120_000);
    expect(backup.maybeAutoUpload).not.toHaveBeenCalled();
    expect(backup.checkServerCopy).not.toHaveBeenCalled();
  });
});

describe('usePersistentStorage', () => {
  it('demande le stockage protégé seulement une fois les données affichées', () => {
    backup.requestPersistOnce.mockClear();
    const { rerender } = renderHook(({ on }) => usePersistentStorage(on), { initialProps: { on: false } });
    expect(backup.requestPersistOnce).not.toHaveBeenCalled();
    rerender({ on: true });
    expect(backup.requestPersistOnce).toHaveBeenCalledTimes(1);
  });
});
