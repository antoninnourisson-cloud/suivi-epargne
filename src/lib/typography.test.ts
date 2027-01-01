// Aucun signe ni unité seuls au bord d'une ligne.
import { describe, expect, it } from 'vitest';
import { glueChildren, glueSigns } from './typography';

const show = (s: string) => s.replaceAll('\u00A0', '~');

describe('espaces insécables', () => {
  it('avant les signes doubles, « % », « € », et dans les guillemets', () => {
    expect(show(glueSigns('Il reste 20 % : « Livret A » ; prêt ? oui ! 5 €'))).toBe(
      'Il reste 20~%~: «~Livret A~»~; prêt~? oui~! 5~€',
    );
    expect(show(glueSigns('Environ ≈ 40 €'))).toBe('Environ ≈~40~€');
  });

  it('laisse le reste tel quel : heure, adresse, texte sans signe', () => {
    for (const s of ['12:30', 'https://pecule-app.com/?demo=1', 'un texte ordinaire', '', ' '])
      expect(glueSigns(s)).toBe(s);
  });

  it('recolle un signe coupé en morceaux par React, et rend le même tableau si rien ne change', () => {
    expect(glueChildren(['Part', ' ', ': '])).toEqual(['Part', '\u00A0', ': ']);
    expect(glueChildren([12, ' %'])).toEqual([12, '\u00A0%']);
    expect(glueChildren(['«', ' Livret A'])).toEqual(['«', '\u00A0Livret A']);
    const same = ['un', 2, null];
    expect(glueChildren(same)).toBe(same);
    expect(glueChildren(12)).toBe(12);
  });
});
