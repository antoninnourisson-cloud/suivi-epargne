// Date de restitution lue par l'Accueil : faite, choisie, conseillée ou aucune.
import { describe, expect, it } from 'vitest';
import { parseISODate } from '../dates';
import { expectedRestitution } from '../finance';

const withParents = [{ parentalCapital: 0 }, { parentalCapital: 300 }];
const alone = [{ parentalCapital: 0 }];
const at = (iso: string) => parseISODate(iso);

describe('expectedRestitution', () => {
  it('la date choisie passe avant celle conseillée, même sans capital', () => {
    expect(expectedRestitution(withParents, { plannedDate: '2027-03-01' }, at('2026-12-30'))).toEqual({
      plannedDate: '2027-03-01',
    });
    expect(expectedRestitution(alone, { plannedDate: '2027-03-01' }, at('2026-12-30'))).toEqual({
      plannedDate: '2027-03-01',
    });
  });
  it('sans date choisie : le 1er janvier quand il approche, rien avant', () => {
    expect(expectedRestitution(withParents, undefined, at('2026-12-31'))).toEqual({ plannedDate: '2027-01-01' });
    expect(expectedRestitution(withParents, undefined, at('2026-03-01'))).toBeUndefined();
  });
  it('part des parents à zéro partout : rien à prévoir', () => {
    expect(expectedRestitution(alone, undefined, at('2026-12-31'))).toBeUndefined();
    expect(expectedRestitution([], undefined, at('2026-12-31'))).toBeUndefined();
  });
});
