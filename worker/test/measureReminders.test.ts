// La mesure de la tâche quotidienne tourne, et `npm run bench` lui connaît un budget.
import { expect, it } from 'vitest';
import { BUDGETS } from '../../scripts/bench.mjs';
import { measureReminders } from './measureReminders';

it('mesure les rappels du jour sur un fichier de dix ans', { timeout: 60_000 }, () => {
  const { name, ms } = measureReminders();
  expect(BUDGETS[name]).toBeGreaterThan(0);
  expect(ms).toBeGreaterThan(0);
});
