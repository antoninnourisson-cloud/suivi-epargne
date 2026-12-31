// « Votre année Pécule » en mode démo (?demo=1) : l'entrée de l'Historique, la feuille des
// pages, le lien direct de la notification et la désactivation de la motivation.
import { test, expect, type Page } from './fixtures';
import { LATEST_VERSION } from '../src/changelog';
import { goTo } from './nav';

// Date figée en milieu d'année : de janvier à mars, l'app propose l'année précédente
// (defaultReviewYear), et le test casserait la CI pendant trois mois.
const FIXED_NOW = new Date('2026-10-15T12:00:00');
const YEAR = FIXED_NOW.getFullYear();

const openDemo = async (page: Page, query = '') => {
  // « Quoi de neuf » déjà vu : la modale ne masque pas l'écran.
  await page.clock.setFixedTime(FIXED_NOW);
  await page.addInitScript(v => {
    try {
      localStorage.setItem('last_seen_version', v);
    } catch {
      /* ignoré */
    }
  }, LATEST_VERSION);
  await page.goto(`/?demo=1${query}`);
};

const openYearSheet = async (page: Page) => {
  const entry = page.getByRole('region', { name: new RegExp(`Votre année ${YEAR}`) });
  await expect(entry).toBeVisible();
  await expect(entry).toContainText('année en cours');
  await expect(entry).toContainText(`Mis de côté en ${YEAR}`);
  await expect(entry).toContainText(/\d\s?€/);
  await entry.getByRole('button', { name: `Voir votre année ${YEAR}` }).click();
  const sheet = page.getByRole('dialog', { name: `Votre année ${YEAR}` });
  await expect(sheet).toBeVisible();
  return sheet;
};

/** Ouvre une carte des Paramètres (repliées par défaut). */
const openCard = async (page: Page, name: string) => {
  const button = page.locator('main').getByRole('button', { name, exact: true });
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
};

test.describe('Votre année (démo)', () => {
  test("l'Historique propose « Votre année » et ses pages", async ({ page, isMobile }) => {
    await openDemo(page);
    await expect(page.getByRole('heading', { name: 'Accueil', level: 2 })).toBeAttached();
    await goTo(page, 'Historique', isMobile);
    const sheet = await openYearSheet(page);
    await expect(sheet).toContainText('Année en cours');
    const pages = sheet.getByRole('list', { name: new RegExp(`Votre année ${YEAR}`) }).locator(':scope > li');
    expect(await pages.count()).toBeGreaterThanOrEqual(4);
    await expect(sheet.getByRole('heading', { name: new RegExp(`Mis de côté en ${YEAR}`) })).toBeVisible();
    await expect(sheet.getByRole('heading', { name: /Épargne nette/ })).toBeAttached();
    await expect(sheet.getByRole('heading', { name: /Bons mois/ })).toBeAttached();
    await expect(sheet.getByRole('heading', { name: new RegExp(`Cap sur ${YEAR + 1}`) })).toBeAttached();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
  });

  test('le lien de la notification ouvre directement la feuille', async ({ page }) => {
    await openDemo(page, `&view=history&year=${YEAR}`);
    // Démarrage de l'app, puis écran chargé à la demande : deux attentes, pas une seule pour les deux.
    await expect(page.getByRole('heading', { name: 'Analyses', level: 2 })).toBeAttached();
    await expect(page.getByRole('dialog', { name: `Votre année ${YEAR}` })).toBeVisible();
    await expect(page).not.toHaveURL(/year=/);
  });

  test('sans « Bons mois et jalons », les pages de motivation disparaissent', async ({ page, isMobile }) => {
    await openDemo(page);
    await expect(page.getByRole('heading', { name: 'Accueil', level: 2 })).toBeAttached();
    await goTo(page, 'Paramètres', isMobile);
    await openCard(page, 'Motivation');
    const toggle = page.getByRole('switch', { name: 'Bons mois et jalons' });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await goTo(page, 'Historique', isMobile);
    // Un seul bilan annuel : « Votre année » reste, sans second bilan en chiffres bruts.
    await expect(page.getByRole('heading', { name: new RegExp(`Bilan ${YEAR}`) })).toHaveCount(0);
    const sheet = await openYearSheet(page);
    const pages = sheet.getByRole('list', { name: new RegExp(`Votre année ${YEAR}`) }).locator(':scope > li');
    expect(await pages.count()).toBeGreaterThanOrEqual(4);
    await expect(sheet.locator('[data-page="good-months"], [data-page="milestones"]')).toHaveCount(0);
    await expect(sheet.getByRole('heading', { name: /Bons mois/ })).toHaveCount(0);
    await expect(sheet.getByRole('heading', { name: /Jalons/ })).toHaveCount(0);
  });
});
