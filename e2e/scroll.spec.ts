// Défilement au doigt, avec de vrais événements tactiles : les autres parcours cliquent sans jamais
// faire défiler, et une règle `overscroll-behavior` posée sur <main> a pu bloquer toute la page.
import { test, expect, type Page } from './fixtures';
import { LATEST_VERSION } from '../src/changelog';
import { openDetails } from './nav';

const openDemo = async (page: Page, view: string) => {
  await page.addInitScript(v => {
    try {
      localStorage.setItem('last_seen_version', v);
    } catch {
      /* ignoré */
    }
  }, LATEST_VERSION);
  await page.goto(`/?demo=1&view=${view}`);
  await expect(page.locator('main h2').first()).toBeAttached();
};

/** Doigt posé en (x, from), glissé jusqu'à `to`, puis levé. */
const drag = async (page: Page, x: number, from: number, to: number) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: from }] });
  for (let i = 1; i <= 20; i++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: from + ((to - from) * i) / 20 }],
    });
    await page.waitForTimeout(12);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
/** Ce qui a défilé : la page (téléphone) ou la zone principale. */
const scrolled = (page: Page) =>
  page.evaluate(() =>
    Math.max(document.scrollingElement?.scrollTop ?? 0, document.querySelector('main')?.scrollTop ?? 0),
  );

for (const view of [
  'dashboard',
  'update',
  'accounts',
  'pilot',
  'subscriptions',
  'history',
  'yield',
  'agenda',
  'simulator',
  'settings',
]) {
  test(`l'écran ${view} défile au doigt`, async ({ page }) => {
    await openDemo(page, view);
    // Écran chargé à la demande : assez haut pour défiler.
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight))
      .toBeGreaterThan(150);
    await expect(async () => {
      await drag(page, 200, 600, 300);
      expect(await scrolled(page)).toBeGreaterThan(100);
    }).toPass({ timeout: 10_000 });
  });
}

test('une longue feuille défile au doigt, pas la page derrière', async ({ page }) => {
  await openDemo(page, 'dashboard');
  await openDetails(page);
  // Repère de la page, à sa place à l'écran : la position de défilement, elle, change aussi sans aucun geste
  // quand une carte chargée à la demande s'ajoute plus haut (le navigateur compense, rien ne bouge à l'œil).
  const card = page.locator('button', { hasText: 'Voir vos jalons' });
  await card.click();
  const sheet = page.getByRole('dialog', { name: 'Vos jalons' });
  await expect(sheet).toBeVisible();
  const behind = Math.round((await card.boundingBox())?.y ?? NaN);
  await expect(async () => {
    await drag(page, 200, 700, 400);
    expect(
      await sheet.evaluate(e => Math.max(e.scrollTop, ...[...e.querySelectorAll('*')].map(c => c.scrollTop))),
    ).toBeGreaterThan(100);
  }).toPass({ timeout: 10_000 });
  expect(Math.round((await card.boundingBox())?.y ?? NaN)).toBe(behind);
});
