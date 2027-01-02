// Lot 4.3, sur un petit téléphone (360 px) : un réglage replié dit sa valeur, « Modifier » s'ouvre sous les
// yeux, un bouton inactif dit pourquoi.
import { test, expect, type Page } from './fixtures';
import { LATEST_VERSION } from '../src/changelog';
import { goTo } from './nav';

const openDemo = async (page: Page, query = '') => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.addInitScript(v => {
    try {
      localStorage.setItem('last_seen_version', v);
    } catch {
      /* ignoré */
    }
  }, LATEST_VERSION);
  await page.goto(`/?demo=1${query}`);
  await expect(page.locator('main h2').first()).toBeVisible({ timeout: 20_000 });
};
/** Rien ne dépasse de l'écran, et aucun texte de l'élément n'est coupé. */
const noOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test('Pilotage : chaque réglage replié montre sa valeur en entier (AUDIT-UX-06)', async ({ page, isMobile }) => {
  await openDemo(page);
  await goTo(page, 'Pilotage', isMobile);
  const settings = page.getByRole('region', { name: 'Réglages de la paie' });
  for (const title of ['Paie habituelle', 'Virements fixes', 'Épargne projets', 'Plaisir']) {
    const toggle = settings.getByRole('button', { name: new RegExp(`^${title}`) });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const value = toggle.getByText(/\d\s€/);
    await expect(value).toBeVisible();
    expect(await value.evaluate(el => el.scrollWidth <= el.clientWidth + 1), title).toBe(true);
  }
  expect(await noOverflow(page)).toBe(true);
});

test('Abonnements : « Modifier » ouvre sa feuille, et « Annuler » défait (AUDIT-UX-22)', async ({ page }) => {
  await openDemo(page, '&view=subscriptions');
  await page.getByLabel("Nom de l'abonnement").fill('Radio');
  await page.getByLabel('Montant', { exact: true }).fill('10,99');
  await page.getByRole('button', { name: "Ajouter l'abonnement" }).click();
  await page.getByRole('button', { name: 'Modifier Radio' }).click();
  const sheet = page.getByRole('dialog', { name: 'Modifier Radio' });
  await expect(sheet.getByRole('heading', { name: 'Modifier Radio' })).toBeFocused();
  const amount = sheet.getByLabel('Montant', { exact: true });
  await expect(amount).toHaveValue('10,99');
  await amount.fill('');
  await sheet.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(amount).toBeFocused();
  await expect(sheet.getByRole('alert')).toBeInViewport();
  await amount.fill('12,99');
  await sheet.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText('Abonnement modifié')).toBeVisible();
  const list = page.getByRole('region', { name: 'Vos abonnements' });
  await expect(list).toContainText(/12,99/);
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(list).toContainText(/10,99/);
  expect(await noOverflow(page)).toBe(true);
});

test('« J’ai besoin d’argent » : sans montant ni date, le bouton dit ce qui manque (AUDIT-UX-07)', async ({ page }) => {
  await openDemo(page);
  await page.getByRole('button', { name: 'Ajouter un mouvement' }).click();
  await page.getByRole('button', { name: "J'ai besoin d'argent : où le prendre ?" }).click();
  const sheet = page.getByRole('dialog', { name: "J'ai besoin d'argent" });
  const next = sheet.getByRole('button', { name: 'Voir où le prendre' });
  await expect(next).toBeDisabled();
  await expect(next).toHaveAccessibleDescription(/\S/);
  await expect(sheet.locator('[data-sheet-footer] p')).toBeInViewport();
});
