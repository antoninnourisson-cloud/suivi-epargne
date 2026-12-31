// Argent avancé : noté depuis « Mouvement », retrouvé dans Comptes, réglé. « Avant la paie » dans Pilotage.
import { test, expect } from './fixtures';
import { LATEST_VERSION } from '../src/changelog';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(v => {
    try {
      localStorage.setItem('last_seen_version', v);
    } catch {
      /* ignoré */
    }
  }, LATEST_VERSION);
});

test('« J’ai avancé de l’argent » : noté pour quelqu’un, retrouvé dans Comptes, réglé', async ({ page }) => {
  await page.goto('/?demo=1&view=accounts');
  await expect(page.getByTestId('advances')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Ajouter un mouvement' }).click();
  await page.getByRole('button', { name: "J'ai avancé de l'argent : le noter" }).click();
  const sheet = page.getByRole('dialog', { name: 'Argent avancé' });
  await sheet.getByRole('button', { name: "Quelqu'un" }).click();
  await sheet.getByRole('textbox', { name: 'Prénom' }).fill('Tom');
  await sheet.getByLabel('Montant dû (sa part)').fill('15');
  await sheet.getByRole('button', { name: 'Noter' }).click();
  const tom = page.getByRole('region', { name: 'Tom' });
  await expect(tom).toContainText(/Tom vous doit 15\s€/);
  await tom.getByRole('button', { name: 'Réglé' }).click();
  await expect(tom).toHaveCount(0);
  // Deux messages : l'ajout, puis le règlement (le dernier).
  await page.getByRole('button', { name: 'Annuler' }).last().click();
  await expect(tom).toBeVisible();
});

test('« Avant la paie » : le plus bas du compte courant, et le plancher', async ({ page }) => {
  await page.goto('/?demo=1&view=pilot');
  const card = page.getByTestId('low-point');
  await expect(card).toBeVisible({ timeout: 20_000 });
  await card.getByRole('button', { name: /Ce qui est compté|Me prévenir si/ }).click();
  await card.getByLabel('Me prévenir sous').fill('10000');
  await expect(card.getByRole('status')).toContainText(/Sous votre plancher de 10\s000\s€/);
});
