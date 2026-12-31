// Point d'entrée commun des tests de bout en bout : à importer à la place de '@playwright/test'
// (règle ESLint dans eslint.config.js).
//
// Garde-fou 1 : AUCUN test ne joint le vrai serveur (Worker de production). Le build testé en CI
// pointe vers lui (.env.production), et certains appels partent sans session (clé des
// notifications, veille fiscale) : sans ce garde-fou, la CI dépendrait du serveur en ligne.
// Toute requête vers lui échoue donc comme hors ligne, pour chaque test. Un test qui simule le
// serveur (faux Drive, démarrage) pose sa propre règle avec page.route, prioritaire sur
// celle-ci (règle du contexte).
//
// Garde-fou 2 : l'horloge de la page démarre par défaut à un jour ouvré fixe (DEFAULT_E2E_NOW),
// sauf dérogation explicite (`test.use({ realClock: true })`, ex. service worker réel) ou
// `TEST_NOW=2027-01-04T09:00` (même date décalée que scripts/test-clock.ts, côté Node et page).
// Un parcours qui fige sa propre date avec `page.clock.setFixedTime(...)` garde la sienne.
import { testClockOffset } from '../scripts/test-clock';
import { test as base } from '@playwright/test';
import { WORKER_ORIGIN } from './target';

/** Jour ouvré fixe par défaut des parcours E2E (jeudi 5 novembre 2026 à 10 h, heure locale). */
export const DEFAULT_E2E_NOW = '2026-11-05T10:00:00';

/** Date courante de référence côté Node pour construire une donnée alignée sur l'horloge de la page. */
export const e2eNow = (): Date => (process.env.TEST_NOW ? new Date() : new Date(DEFAULT_E2E_NOW));

export const test = base.extend<{ realClock: boolean; noRealWorker: void; shiftedClock: void }>({
  realClock: [false, { option: true }],
  shiftedClock: [
    async ({ context, realClock }, use) => {
      const offset = process.env.TEST_NOW
        ? testClockOffset
        : realClock
          ? 0
          : new Date(DEFAULT_E2E_NOW).getTime() - Date.now();
      if (offset !== 0)
        await context.addInitScript((off: number) => {
          // Date.now est remplacée pour de bon : un test peut l'avancer encore (voir app-lock.spec.ts),
          // et page.clock.setFixedTime appelé dans un test remplace ensuite window.Date par la sienne.
          const realNow = Date.now.bind(Date);
          Date.now = () => realNow() + off;
          window.Date = new Proxy(Date, {
            construct: (D, args: unknown[], self) => Reflect.construct(D, args.length > 0 ? args : [D.now()], self),
            apply: D => new D(D.now()).toString(),
          });
        }, offset);
      await use();
    },
    { auto: true },
  ],
  noRealWorker: [
    async ({ context }, use) => {
      await context.route(WORKER_ORIGIN, route => route.abort('internetdisconnected'));
      await use();
    },
    { auto: true },
  ],
});

export { expect } from '@playwright/test';
export type { Locator, Page, Route } from '@playwright/test';
