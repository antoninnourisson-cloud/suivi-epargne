// @vitest-environment jsdom
// Autour du verrou : une demande de retrait annulée est dite, et le retrait n'est annoncé qu'une fois fait.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLockFlow } from './useLockFlow';
import type { AddToast } from './UiProviders';

const openSettingsSection = vi.hoisted(() => vi.fn());
vi.mock('../components/settings/sections', () => ({ openSettingsSection }));

type Lock = Parameters<typeof useLockFlow>[0]['lock'];
type Load = Parameters<typeof useLockFlow>[0]['load'];

const makeLock = (over: Partial<Lock> = {}): Lock => ({
  locked: true,
  revealed: false,
  resetPending: false,
  resetRequest: null,
  unlock: vi.fn(() => null),
  requestReset: vi.fn<Lock['requestReset']>(),
  cancelResetRequest: vi.fn(),
  forgetCode: vi.fn(async (wipe: () => Promise<void>) => wipe()),
  cancelReset: vi.fn(),
  completeReset: vi.fn(() => false),
  ...over,
});

const idle: Load = { isLoading: false, isAuthenticated: true, loadFailed: false };

const setup = (lock: Lock) => {
  const addToast = vi.fn<AddToast>(() => 'id');
  const setView = vi.fn();
  const logout = vi.fn(async (_opts: { discardUnsynced: boolean }) => {});
  const view = renderHook(({ load }) => useLockFlow({ lock, load, addToast, setView, logout }), {
    initialProps: { load: idle },
  });
  /** Un chargement Drive qui commence puis se termine. */
  const loadOnce = (end: Partial<Load> = {}) => {
    view.rerender({ load: { ...idle, isLoading: true } });
    view.rerender({ load: { ...idle, ...end } });
  };
  return { ...view, addToast, setView, logout, loadOnce };
};

beforeEach(() => openSettingsSection.mockClear());
afterEach(cleanup);

describe('useLockFlow', () => {
  it('déverrouillage sans demande de retrait en cours : aucun message', () => {
    const lock = makeLock();
    const { result, addToast } = setup(lock);
    act(() => result.current.unlock());
    expect(lock.unlock).toHaveBeenCalledTimes(1);
    expect(addToast).not.toHaveBeenCalled();
  });

  it('déverrouillage qui annule une demande : le propriétaire est averti, avec sa date', () => {
    const lock = makeLock({
      unlock: vi.fn(() => ({
        requestedAt: new Date(2026, 10, 5, 14, 30),
        availableAt: new Date(2026, 10, 6, 14, 30),
        expiresAt: new Date(2026, 10, 12, 14, 30),
        ready: false,
      })),
    });
    const { result, addToast } = setup(lock);
    act(() => result.current.unlock());
    expect(addToast).toHaveBeenCalledTimes(1);
    const toast = addToast.mock.calls[0]?.[0];
    expect(toast?.message).toContain('5 novembre à 14:30');
    expect(toast?.message).toContain("vient d'être annulée");
  });

  it('retrait terminé après un chargement réussi : dit, avec un accès aux réglages du verrou', () => {
    const { addToast, setView, loadOnce } = setup(makeLock({ completeReset: vi.fn(() => true) }));
    expect(addToast).not.toHaveBeenCalled();
    loadOnce();
    expect(addToast).toHaveBeenCalledTimes(1);
    const toast = addToast.mock.calls[0]?.[0];
    expect(toast?.message).toContain('Verrou retiré de cet appareil');
    expect(toast?.action?.label).toBe('Paramètres');
    expect(setView).not.toHaveBeenCalled();
    act(() => toast?.action?.onClick());
    expect(openSettingsSection).toHaveBeenCalledWith('lock');
    expect(setView).toHaveBeenCalledWith('settings');
  });

  it("chargement raté, ou aucun retrait en attente : rien n'est annoncé", () => {
    const completeReset = vi.fn(() => true);
    const failed = setup(makeLock({ completeReset }));
    failed.loadOnce({ loadFailed: true });
    expect(completeReset).not.toHaveBeenCalled();
    expect(failed.addToast).not.toHaveBeenCalled();
    const nothing = setup(makeLock());
    nothing.loadOnce();
    expect(nothing.addToast).not.toHaveBeenCalled();
  });

  it.each([true, false])(
    '« Code oublié » : la déconnexion reçoit le choix sur les saisies non envoyées (effacer : %s)',
    async discardUnsynced => {
      const lock = makeLock();
      const { result, logout } = setup(lock);
      await act(async () => {
        await result.current.forgotCode({ discardUnsynced });
      });
      expect(lock.forgetCode).toHaveBeenCalledTimes(1);
      expect(logout).toHaveBeenCalledWith({ discardUnsynced });
    },
  );
});
