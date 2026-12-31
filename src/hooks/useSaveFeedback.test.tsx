// @vitest-environment jsdom
// « Enregistré » : seulement quand la dernière saisie est sur Drive (AUDIT-BUG-11).
import { act, cleanup, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LastSave } from './portfolio/syncContext';
import { LastSaveContext, useSaveFeedback } from './useSaveFeedback';

const save = (second: number, complete = true): LastSave => ({
  at: new Date(2026, 9, 14, 9, 0, second),
  complete,
  quiet: false,
});

/** Le bouton, avec la dernière écriture confirmée que l'app lui donne. */
const button = () => {
  let current: LastSave | null = null;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <LastSaveContext.Provider value={current}>{children}</LastSaveContext.Provider>
  );
  const hook = renderHook(() => useSaveFeedback(), { wrapper });
  return {
    status: () => hook.result.current.status,
    click: () => {
      act(() => hook.result.current.markPending());
    },
    confirmed: (s: LastSave) => {
      current = s;
      hook.rerender();
    },
  };
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('useSaveFeedback', () => {
  it('deux enregistrements rapprochés : la réponse du premier ne vaut pas pour le second', () => {
    const b = button();
    b.click(); // Livret A, envoyé
    b.click(); // LDDS, pendant l'envoi
    b.confirmed(save(1, false));
    expect(b.status()).toBe('pending');
    b.confirmed(save(2));
    expect(b.status()).toBe('saved');
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(b.status()).toBe('idle');
  });

  it('écriture déjà confirmée avant le clic : elle ne contient pas cette saisie', () => {
    const b = button();
    b.confirmed(save(1));
    b.click();
    expect(b.status()).toBe('pending');
    b.confirmed(save(5));
    expect(b.status()).toBe('saved');
  });

  it('écriture sans clic : rien à annoncer', () => {
    const b = button();
    b.confirmed(save(1));
    expect(b.status()).toBe('idle');
  });
});
