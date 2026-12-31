// @vitest-environment node
import { expect, it } from 'vitest';
import { median } from './median';

it('valeur du milieu, moyenne des deux du milieu, sans changer la liste reçue', () => {
  const values = [30, 10, 20];
  expect(median(values)).toBe(20);
  expect(values).toEqual([30, 10, 20]);
  expect(median([4, 1, 3, 2])).toBe(2.5);
  expect(median([7])).toBe(7);
  expect(() => median([])).toThrow();
});
