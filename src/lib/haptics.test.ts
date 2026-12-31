// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { haptic, setHaptics } from './haptics';

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('vibrations', () => {
  it('aucune au départ ; activées, un enregistrement et un jalon se distinguent', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { vibrate });
    haptic('saved');
    expect(vibrate).not.toHaveBeenCalled();
    setHaptics(true);
    haptic('saved');
    haptic('milestone');
    expect(vibrate.mock.calls).toEqual([[15], [[20, 60, 40]]]);
    vi.stubGlobal('navigator', {});
    expect(() => haptic('saved')).not.toThrow();
  });
});
