// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useLoaded } from './useLoaded';

describe('useLoaded', () => {
  it('attente, échec, puis réussite au second essai', async () => {
    const load = vi.fn<() => Promise<number[]>>().mockRejectedValueOnce(new Error('réseau')).mockResolvedValue([1]);
    const { result } = renderHook(() => useLoaded(load));
    expect(result.current.result.state).toBe('loading');
    await waitFor(() => expect(result.current.result.state).toBe('failed'));
    await act(async () => {
      expect((await result.current.retry()).state).toBe('ready');
    });
    expect(result.current.result).toEqual({ state: 'ready', value: [1] });
  });

  it('une réponse en retard ne remplace pas la plus récente', async () => {
    const answers: ((n: number) => void)[] = [];
    const load = () =>
      new Promise<number>(resolve => {
        answers.push(resolve);
      });
    const { result } = renderHook(() => useLoaded(load));
    act(() => {
      void result.current.reload();
    });
    await act(async () => {
      answers[1](2);
    });
    await act(async () => {
      answers[0](1);
    });
    expect(result.current.result).toEqual({ state: 'ready', value: 2 });
  });

  it('désactivé : aucune lecture', () => {
    const load = vi.fn(async () => 1);
    renderHook(() => useLoaded(load, false));
    expect(load).not.toHaveBeenCalled();
  });
});
