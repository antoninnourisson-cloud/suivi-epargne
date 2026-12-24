// Point d'entrée commun des tests de bout en bout : à importer à la place de '@playwright/test'
// (règle ESLint dans eslint.config.js).
//
// Garde-fou : AUCUN test ne joint le vrai serveur (Worker de production). Le build testé en CI
// pointe vers lui (.env.production), et certains appels partent sans session (clé des
// notifications, veille fiscale) : sans ce garde-fou, la CI dépendrait du serveur en ligne.
// Toute requête vers lui échoue donc comme hors ligne, pour chaque test. Un test qui simule le
// serveur (faux Drive, démarrage) pose sa propre règle avec page.route, prioritaire sur
// celle-ci (règle du contexte).
//
// TEST_NOW=2027-01-04T09:00 : même date décalée que les tests unitaires (scripts/test-clock.ts),
// côté tests ET côté page. Un test qui fige sa date (page.clock) garde la sienne.
import { testClockOffset } from '../scripts/test-clock';
import { test as base } from '@playwright/test';
import { WORKER_ORIGIN } from './target';

export const test = base.extend<{ noRealWorker: void; shiftedClock: void }>({
  shiftedClock: [async ({ context }, use) => {
    if (process.env.TEST_NOW) await context.addInitScript((offset: number) => {
      // Date.now est remplacée pour de bon : un test peut l'avancer encore (voir app-lock.spec.ts).
      const realNow = Date.now.bind(Date);
      Date.now = () => realNow() + offset;
      window.Date = new Proxy(Date, {
        construct: (D, args: unknown[], self) => Reflect.construct(D, args.length > 0 ? args : [D.now()], self),
        apply: D => new D(D.now()).toString(),
      });
    }, testClockOffset);
    await use();
  }, { auto: true }],
  noRealWorker: [async ({ context }, use) => {
    await context.route(WORKER_ORIGIN, route => route.abort('internetdisconnected'));
    await use();
  }, { auto: true }],
});

export { expect } from '@playwright/test';
export type { Locator, Page, Route } from '@playwright/test';
