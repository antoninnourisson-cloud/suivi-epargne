// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { onSeasonTouchChange, seasonOf, seasonTouchOn, setSeasonTouch } from './season';

afterEach(() => localStorage.clear());

describe('touche de saison', () => {
  it('flocon en décembre, fleur au printemps, rien sinon', () => {
    const at = (m: number, d: number) => seasonOf(new Date(2027, m - 1, d));
    expect([at(12, 1), at(12, 31)]).toEqual(['snow', 'snow']);
    expect([at(3, 20), at(6, 20)]).toEqual(['flower', 'flower']);
    expect([at(1, 1), at(3, 19), at(6, 21), at(11, 30)]).toEqual([null, null, null, null]);
  });
  it('se coupe et se remet, et prévient l’écran', () => {
    const seen = vi.fn();
    const off = onSeasonTouchChange(seen);
    expect(seasonTouchOn()).toBe(true);
    setSeasonTouch(false);
    expect(seasonTouchOn()).toBe(false);
    setSeasonTouch(true);
    expect(seasonTouchOn()).toBe(true);
    off();
    setSeasonTouch(false);
    expect(seen).toHaveBeenCalledTimes(2);
  });
});
