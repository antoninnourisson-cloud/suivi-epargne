// @vitest-environment jsdom
// Pastille de l'icône : elle suit la connexion et le jour, pas seulement les données (AUDIT-BUG-12).
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyData, migrate } from '../lib/schema';
import { useAppBadge } from './useBackgroundTasks';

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
