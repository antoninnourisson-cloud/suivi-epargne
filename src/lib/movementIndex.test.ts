// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { generateChaos } from '../test/chaos/generate';
import { makeMovement } from '../test/factories';
import { countBefore, movementsBetween, movementsByDate, movementsSince, movementsWithPay } from './movementIndex';

const doc = generateChaos({ seed: 3, movements: 2_000 });
const DAYS = [
  '2018-12-31',
  '2019-01-01',
  '2020-02-29',
  '2024-02-29',
  '2024-03-01',
  '2026-12-31',
  '2028-02-29',
  '2028-03-01',
];
const ids = (list: readonly { id: string }[]) => list.map(m => m.id).sort();

describe('mouvements rangés par date', () => {
  it('chaque période donne les mêmes mouvements que la lecture de toute la liste', () => {
    for (const { movements } of doc.accounts)
      for (const from of DAYS) {
        const sorted = movementsByDate(movements);
        expect(countBefore(sorted, from)).toBe(movements.filter(m => m.date < from).length);
        expect(countBefore(sorted, from, true)).toBe(movements.filter(m => m.date <= from).length);
        for (const to of DAYS) {
          expect(ids(movementsBetween(movements, from, to))).toEqual(
            ids(movements.filter(m => m.date >= from && m.date < to)),
          );
          expect(ids(movementsSince(movements, from, to))).toEqual(
            ids(movements.filter(m => m.date > from && m.date <= to)),
          );
        }
      }
  });

  it('du plus ancien au plus récent, le même jour dans l’ordre d’enregistrement, sans toucher à la liste reçue', () => {
    const movements = [
      makeMovement({ id: 'c', date: '2026-03-02' }),
      makeMovement({ id: 'a', date: '2026-03-01' }),
      makeMovement({ id: 'd', date: '2026-03-02' }),
      makeMovement({ id: 'b', date: '2026-03-01' }),
    ];
    expect(movementsByDate(movements).map(m => m.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(movements.map(m => m.id)).toEqual(['c', 'a', 'd', 'b']);
  });

  it('une liste encore en construction est rangée de nouveau', () => {
    const movements = [makeMovement({ id: 'a', date: '2026-03-02' })];
    expect(movementsBetween(movements, '2026-01-01', '2027-01-01')).toHaveLength(1);
    movements.push(makeMovement({ id: 'b', date: '2026-03-01', payId: 'p1' }));
    expect(movementsBetween(movements, '2026-01-01', '2027-01-01').map(m => m.id)).toEqual(['b', 'a']);
    expect(movementsWithPay(movements).map(m => m.id)).toEqual(['b']);
  });

  it('liste vide, un seul mouvement', () => {
    expect(movementsBetween([], '2026-01-01', '2027-01-01')).toEqual([]);
    const one = [makeMovement({ date: '2026-03-01' })];
    expect(movementsBetween(one, '2026-03-01', '2026-03-02')).toHaveLength(1);
    expect(movementsBetween(one, '2026-02-01', '2026-03-01')).toHaveLength(0);
    expect(movementsSince(one, '2026-03-01', '2026-04-01')).toHaveLength(0);
    expect(movementsSince(one, '2026-02-28', '2026-03-01')).toHaveLength(1);
  });
});
