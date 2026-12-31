// @vitest-environment jsdom
// Le chiffre qui monte : seulement après une hausse, jamais à la première ouverture ni animations réduites.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { resetCountUp, useCountUp } from './useCountUp';

beforeEach(() => {
  resetCountUp();
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('useCountUp', () => {
  it('première ouverture : le total tout de suite ; plus tard, il monte de l’ancien au nouveau en une seconde', () => {
    const first = renderHook(() => useCountUp(14_170));
    expect(first.result.current).toEqual({ value: 14_170, counting: false });
    first.unmount();
    const { result } = renderHook(() => useCountUp(14_620));
    expect(result.current).toEqual({ value: 14_170, counting: true });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(result.current.value).toBeGreaterThan(14_170);
    expect(result.current.value).toBeLessThan(14_620);
    act(() => {
      vi.advanceTimersByTime(900);
    });
    expect(result.current).toEqual({ value: 14_620, counting: false });
  });
  it('à la baisse, ou animations réduites : aucun défilement', () => {
    renderHook(() => useCountUp(500)).unmount();
    renderHook(() => {
      const r = useCountUp(300);
      expect(r).toEqual({ value: 300, counting: false });
      return r;
    }).unmount();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    expect(renderHook(() => useCountUp(900)).result.current).toEqual({ value: 900, counting: false });
  });
});
