// Chaque écran ouvert une fois sur le document piégé, processeur ralenti quatre fois, puis cent changements
// d'écran pour la mémoire (lot 5.4). Hors de la CI. Lancer seul :
//   VOLUMES=2500,25000 npx playwright test --config e2e/mesures/playwright.config.ts ecrans
import { generateChaos } from '../../src/test/chaos/generate';
import { installFakeDrive } from '../fakeDrive';
import { expect, test, type Page } from '../fixtures';
import { goTo } from '../nav';
import { longestBlock, slowDown, watch, witness } from './outils';

const VOLUMES = (process.env.VOLUMES ?? '2500,25000').split(',').map(Number);
/** `ECRANS=Historique,Journal` : seulement ceux-là. */
const ONLY = process.env.ECRANS?.split(',');
const PLACES = [
  'Actualiser les soldes',
  'Mes comptes',
  'Journal',
  'Part parentale',
  'Pilotage',
  'Abonnements',
  'Fiches de paie',
  'Envies',
  'Dons et impôts',
  'Calendrier fiscal',
  'Rendement',
  'Historique',
  'Et si…',
  'Agenda',
  'Paramètres',
  'Accueil',
].filter(p => !ONLY || ONLY.includes(p));
test.setTimeout(600_000);

const openApp = async (page: Page, movements: number) => {
  await installFakeDrive(page, generateChaos({ seed: 1, movements }));
  await watch(page);
  await page.goto('/');
  await expect(page.getByLabel('Votre épargne').first()).toBeVisible({ timeout: 90_000 });
  await page.waitForTimeout(3000);
};

for (const n of VOLUMES) {
  test(`${n} mouvements : chaque écran`, async ({ page, isMobile }) => {
    await slowDown(page);
    await openApp(page, n);
    const seen = new Map<string, number[]>();
    for (let lap = 0; lap < 3; lap++) {
      process.stdout.write(`${n} | étalon : ${await witness(page)} ms\n`);
      for (const place of PLACES) {
        const ms = await longestBlock(page, () => goTo(page, place, isMobile), 700);
        seen.set(place, [...(seen.get(place) ?? []), ms]);
      }
    }
    for (const [place, [first = 0, ...next]] of seen)
      process.stdout.write(`${n} | ${place} : ${first} ms la première fois, puis ${next.join(', ')}\n`);
  });

  test(`${n} mouvements : mémoire après cent changements d'écran`, async ({ page, isMobile }) => {
    await openApp(page, n);
    const cdp = await page.context().newCDPSession(page);
    const used = async () => {
      await goTo(page, 'Accueil', isMobile);
      await page.waitForTimeout(1500);
      for (let i = 0; i < 3; i++) await cdp.send('HeapProfiler.collectGarbage');
      const { usedSize } = await cdp.send('Runtime.getHeapUsage');
      const { nodes, jsEventListeners } = await cdp.send('Memory.getDOMCounters');
      return { mo: Math.round(usedSize / 1e5) / 10, nodes, listeners: jsEventListeners };
    };
    const lap = async (count: number) => {
      for (let i = 0; i < count; i++) await goTo(page, PLACES[i % PLACES.length] ?? 'Accueil', isMobile);
    };
    // Deux tours d'abord : chaque écran chargé, chaque calcul mémorisé une fois.
    await lap(PLACES.length * 2);
    const before = await used();
    await lap(50);
    const half = await used();
    await lap(50);
    const after = await used();
    process.stdout.write(`${n} | mémoire : ${JSON.stringify({ before, half, after })}\n`);
    expect(after.mo, 'mémoire gardée').toBeLessThan(before.mo * 1.1 + 2);
    expect(after.nodes, 'éléments gardés').toBeLessThan(before.nodes * 1.2 + 500);
  });
}
