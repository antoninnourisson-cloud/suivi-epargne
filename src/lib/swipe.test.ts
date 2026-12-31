// Glissement entre onglets : franc, horizontal, et jamais depuis le bord (geste Retour).
import { describe, expect, it } from 'vitest';
import { swipeStep } from './swipe';

const go = (x1: number, x2: number, dy = 0, ms = 200) =>
  swipeStep({ x: x1, y: 300, t: 0 }, { x: x2, y: 300 + dy, t: ms }, 412);
describe('swipeStep', () => {
  it('vers la gauche : suivant ; vers la droite : précédent', () => {
    expect(go(300, 150)).toBe(1);
    expect(go(120, 280)).toBe(-1);
  });
  it('trop court, trop lent, de travers ou parti du bord : rien', () => {
    expect(go(300, 250)).toBe(0);
    expect(go(300, 150, 0, 900)).toBe(0);
    expect(go(300, 150, 90)).toBe(0);
    expect(go(10, 200)).toBe(0);
    expect(go(405, 200)).toBe(0);
  });
});
