// Loupe de l'en-tête en mode démo : un mot ouvre un réglage, un compte, une action.
import { test, expect, type Page } from './fixtures';
import { LATEST_VERSION } from '../src/changelog';

const openSearch = async (page: Page) => {
  await page.getByRole('button', { name: 'Rechercher', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Rechercher' });
  await expect(sheet.getByLabel('Rechercher dans Pécule')).toBeFocused();
  return sheet;
};

test('la loupe ouvre un réglage, un compte, puis une action', async ({ page }) => {
  await page.addInitScript(v => {
    try {
      localStorage.setItem('last_seen_version', v);
    } catch {
      /* ignoré */
    }
  }, LATEST_VERSION);
  await page.goto('/?demo=1');
  await expect(page.getByRole('heading', { name: 'Accueil', level: 2 })).toBeAttached();

  let sheet = await openSearch(page);
  await sheet.getByLabel('Rechercher dans Pécule').fill('verrou');
  await sheet.getByRole('button', { name: /^Verrou de l'appareil/ }).click();
  await expect(sheet).toBeHidden();
  await expect(page.locator('main').getByRole('button', { name: "Verrou de l'appareil", exact: true })).toHaveAttribute(
    'aria-expanded',
    'true',
  );

  sheet = await openSearch(page);
  await sheet.getByLabel('Rechercher dans Pécule').fill('ldds');
  await sheet.getByRole('region', { name: 'Comptes' }).getByRole('button', { name: /LDDS/ }).click();
  await expect(page.getByRole('button', { name: 'LDDS : voir les mouvements', exact: true })).toHaveAttribute(
    'aria-expanded',
    'true',
  );

  sheet = await openSearch(page);
  await sheet.getByLabel('Rechercher dans Pécule').fill('virement');
  await sheet.getByRole('button', { name: /^Faire un virement/ }).click();
  await expect(page.getByRole('dialog', { name: 'Ajouter un mouvement' })).toBeVisible();
});

test('à 320 px, la loupe et l’œil restent dans l’en-tête sans déborder', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'en-tête du téléphone');
  await page.setViewportSize({ width: 320, height: 700 });
  await page.addInitScript(v => {
    try {
      localStorage.setItem('last_seen_version', v);
    } catch {
      /* ignoré */
    }
  }, LATEST_VERSION);
  await page.goto('/?demo=1');
  const loupe = page.getByRole('button', { name: 'Rechercher', exact: true });
  await expect(loupe).toBeVisible();
  const header = page.locator('header').first();
  expect(await header.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  const box = (await loupe.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(320);
});
