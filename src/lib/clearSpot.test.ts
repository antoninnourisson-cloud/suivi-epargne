// Bouton flottant : il se pose là où il ne cache ni chiffre ni action.
import { describe, expect, it } from 'vitest';
import { clearRise } from './clearSpot';

const fab = { left: 340, right: 396, top: 763, bottom: 819 };
const row = (top: number, bottom: number, left = 16, right = 396) => ({ left, right, top, bottom });

describe('clearRise', () => {
  it('place libre, ou obstacle dans une autre colonne : il ne bouge pas', () => {
    expect(clearRise(fab, [], 200)).toBe(0);
    expect(clearRise(fab, [row(770, 800, 16, 340), row(700, 763), row(819, 860)], 200)).toBe(0);
  });
  it('une ligne dessous : il passe juste au-dessus', () => {
    expect(clearRise(fab, [row(790, 840)], 200)).toBe(29);
  });
  it('une autre ligne juste au-dessus : il passe au-dessus des deux', () => {
    expect(clearRise(fab, [row(790, 840), row(740, 780)], 200)).toBe(79);
  });
  it('un vide assez grand entre deux lignes suffit', () => {
    expect(clearRise(fab, [row(790, 840), row(600, 734)], 200)).toBe(29);
  });
  it('liste sans aucun vide : il reste à sa place habituelle', () => {
    expect(clearRise(fab, [row(300, 900)], 200)).toBe(0);
  });
});
