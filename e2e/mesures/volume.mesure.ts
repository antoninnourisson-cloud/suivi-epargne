// Mesure de rapidité à gros volume (AUDIT-PERF-01), processeur ralenti quatre fois. Hors de la CI, qui a
// `npm run bench` : une durée au navigateur dépend de la machine. Lancer seul :
//   VOLUMES=2500,25000 npx playwright test --config e2e/mesures/playwright.config.ts
// Chaque geste est répété ; on garde le tour le plus calme, le seul que l'ordinateur n'a pas dérangé.
import { generateChaos } from '../../src/test/chaos/generate';
import { goTo } from '../nav';
import { expect, test, type Page } from '../fixtures';
import { installFakeDrive } from '../fakeDrive';

const VOLUMES = (process.env.VOLUMES ?? '25,2500,25000').split(',').map(Number);
const ROUNDS = 5;
test.setTimeout(600_000);

declare global {
  interface Window {
    __blocs: number[];
  }
}
const watch = (page: Page) =>
  page.addInitScript(() => {
    window.__blocs = [];
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) window.__blocs.push(Math.round(e.duration));
    }).observe({ type: 'longtask', buffered: true });
  });
/** Plus long blocage de l'écran pendant un geste, et ce qui le suit. */
const longestBlock = async (page: Page, act: () => Promise<unknown>, settle: number): Promise<number> => {
  await page.evaluate(() => void (window.__blocs = []));
  await act();
  await page.waitForTimeout(settle);
  return page.evaluate(() => Math.max(0, ...window.__blocs));
};
/** Étalon : un travail fixe, au même moment. S'il double d'un tour à l'autre, l'ordinateur est occupé. */
const witness = (page: Page) =>
  page.evaluate(() => {
    const doc = Array.from({ length: 20_000 }, (_, i) => ({ id: String(i), date: '2026-01-01', amount: i / 7 }));
    const start = performance.now();
    JSON.parse(JSON.stringify(doc));
    return Math.round(performance.now() - start);
  });

for (const n of VOLUMES)
  test(`${n} mouvements`, async ({ page, isMobile }) => {
    await installFakeDrive(page, generateChaos({ seed: 1, movements: n }));
    await watch(page);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const say = (what: string, values: number[]) =>
      process.stdout.write(`${n} | ${what} : ${Math.min(...values)} ms (${values.join(', ')})\n`);

    const opened: number[] = [];
    const booted: number[] = [];
    for (let i = 0; i < 3; i++) {
      const start = Date.now();
      await page.goto('/');
      await expect(page.getByLabel('Mon épargne nette').first()).toBeVisible({ timeout: 90_000 });
      opened.push(Date.now() - start);
      await page.waitForTimeout(5000);
      booted.push(await page.evaluate(() => Math.max(0, ...window.__blocs)));
    }
    say('ouverture', opened);
    say('ouverture, plus long blocage', booted);

    const rounds: Record<string, number[]> = {};
    const note = (what: string, ms: number) => (rounds[what] ??= []).push(ms);
    const sheet = page.getByRole('dialog', { name: 'Ajouter un mouvement' });
    for (let i = 0; i < ROUNDS; i++) {
      note('étalon', await witness(page));
      note(
        'feuille ouverte',
        await longestBlock(page, () => page.getByRole('button', { name: 'Ajouter un mouvement' }).click(), 1000),
      );
      await sheet.getByLabel('Montant').fill('10');
      note(
        'ajout',
        await longestBlock(page, () => sheet.getByRole('button', { name: 'Ajouter', exact: true }).click(), 6000),
      );
      note('vers la liste', await longestBlock(page, () => goTo(page, 'Journal', isMobile), 1500));
      const box = page.getByLabel('Rechercher un mouvement');
      for (const letter of 'vir') note('une lettre cherchée', await longestBlock(page, () => box.press(letter), 700));
      note("retour à l'Accueil", await longestBlock(page, () => goTo(page, 'Accueil', isMobile), 2500));
    }
    for (const [what, values] of Object.entries(rounds)) say(what, values);
  });
