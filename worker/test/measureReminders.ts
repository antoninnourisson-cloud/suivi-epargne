// Temps de calcul de la tâche quotidienne (scripts/bench.mjs) : l'offre gratuite de Cloudflare en accorde peu
// (AUDIT-PERF-03). Fichier inventé de dix ans de mouvements.
import { migrate } from '../../src/lib/schema';
import { generateChaos } from '../../src/test/chaos/generate';
import { timed, type Measure } from '../../src/test/perf/timing';
import { computeReminders } from '../src/reminders';

export const measureReminders = (): Measure => {
  const text = JSON.stringify(generateChaos({ seed: 1, movements: 2_500 }));
  return {
    name: 'rappels du serveur, fichier de dix ans',
    ms: timed(
      () => JSON.parse(text) as unknown,
      raw => computeReminders(migrate(raw), { year: 2026, month: 12, day: 31 }, 'https://exemple.test/'),
    ),
  };
};
