// Comparer deux emplois, mots de la finance, page pour un proche (mode démo).
import { readFileSync } from 'node:fs';
import { test, expect, type Page } from './fixtures';
import { LATEST_VERSION } from '../src/changelog';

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

test('deux emplois comparés : la différence suit le salaire de l’offre', async ({ page }) => {
  await openDemo(page, 'simulator');
  await expect(page.getByRole('heading', { name: 'Comparer deux emplois' })).toBeVisible();
  const salary = page.getByLabel('Salaire brut par an, primes comprises');
  // Au focus, le champ passe à sa valeur brute : on attend ce changement avant de remplacer.
  await salary.click();
  await expect(salary).toHaveValue(/^\d+$/);
  await salary.fill('60000');
  await salary.blur();
  await expect(salary).toHaveValue(/^60\s000$/);
  await expect(page.getByText(/L'offre laisse/)).toContainText('de plus par mois');
});

test('un mot souligné s’explique, puis un autre ; la loupe trouve les mots', async ({ page }) => {
  await openDemo(page, 'yield');
  await page.getByRole('button', { name: 'Comment lire ce tableau' }).click();
  await page
    .getByRole('button', { name: /^prélèvements sociaux/ })
    .first()
    .click();
  let sheet = page.getByRole('dialog', { name: 'Prélèvements sociaux' });
  await expect(sheet.getByText('Chez vous')).toBeVisible();
  await sheet.getByRole('button', { name: 'Inflation' }).click();
  sheet = page.getByRole('dialog', { name: 'Inflation' });
  await expect(sheet.getByRole('heading', { name: 'Inflation' })).toBeFocused();
  await sheet.getByRole('button', { name: 'Fermer' }).click();
  await expect(sheet).toBeHidden();

  await page.getByRole('button', { name: 'Rechercher', exact: true }).click();
  await page.getByLabel('Rechercher dans Pécule').fill('decote');
  await page
    .getByRole('dialog', { name: 'Rechercher' })
    .getByRole('button', { name: /^Décote/ })
    .click();
  await expect(page.getByRole('dialog', { name: 'Décote' })).toBeVisible();
});

test('la page pour un proche se télécharge, sans aucun montant', async ({ page }) => {
  await openDemo(page, 'settings');
  await page
    .locator('main')
    .getByRole('button', { name: /^Sauvegardes et données/ })
    .click();
  await page.getByRole('button', { name: 'Préparer la page' }).click();
  const sheet = page.getByRole('dialog', { name: 'Une page pour un proche' });
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    sheet.getByRole('button', { name: 'Enregistrer la page' }).click(),
  ]);
  expect(file.suggestedFilename()).toBe('mes-comptes-pour-un-proche.html');
  const html = readFileSync(await file.path(), 'utf8');
  expect(html).toContain('Mes comptes');
  expect(html).not.toMatch(/\d\s€/);
});
