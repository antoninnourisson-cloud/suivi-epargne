// Impôt à la source et augmentation (mode démo) : les deux cartes, et le chemin par la loupe.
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

test.describe('Impôt à la source et augmentation (démo)', () => {
  test('l’écart de l’année et son explication sont sur Impôts', async ({ page }) => {
    await openDemo(page, 'donations');
    const card = page.locator('#withholding');
    await expect(card.getByRole('heading', { name: /^Impôt à la source \d{4}$/ })).toBeVisible();
    await expect(card.getByText('Impôt estimé')).toBeVisible();
    await card.getByRole('button', { name: "Comment c'est calculé" }).click();
    await expect(card.getByText(/Vos salaires seulement/)).toBeVisible();
  });

  test('le net d’une augmentation suit le montant saisi', async ({ page }) => {
    await openDemo(page, 'payslips');
    const field = page.getByLabel('Augmentation brute par mois');
    const result = page.getByText(/Il vous en resterait environ/);
    await expect(result).toBeVisible();
    const before = await result.textContent();
    await field.fill('300');
    await expect(result).not.toHaveText(before!);
  });
});
