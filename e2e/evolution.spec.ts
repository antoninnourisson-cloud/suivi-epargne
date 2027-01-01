// Évolution et Agenda (mode démo) : repères de la courbe, « il y a un an », Google Agenda, jalons datés.
import { test, expect, type Page } from './fixtures';
import { LATEST_VERSION } from '../src/changelog';
import { openDetails } from './nav';

const openDemo = async (page: Page, view?: string) => {
  await page.addInitScript(v => {
    try {
      localStorage.setItem('last_seen_version', v);
    } catch {
      /* ignoré */
    }
  }, LATEST_VERSION);
  await page.goto(`/?demo=1${view ? `&view=${view}` : ''}`);
  await expect(page.locator('main h2').first()).toBeAttached();
};

test('chaque numéro de la courbe est expliqué dessous', async ({ page }) => {
  await openDemo(page, 'history');
  const story = page.getByRole('region', { name: 'Ce qui a marqué la courbe' });
  await expect(story).toBeVisible();
  const marks = await story.getByRole('listitem').count();
  expect(marks).toBeGreaterThan(0);
  await expect(page.locator('.recharts-reference-dot')).toHaveCount(marks);
});

test('les rendez-vous s’ouvrent dans Google Agenda, sans montant', async ({ page }) => {
  await openDemo(page, 'agenda');
  await page.getByRole('button', { name: 'Mettre dans Google Agenda' }).click();
  const sheet = page.getByRole('dialog', { name: 'Mettre dans Google Agenda' });
  const links = sheet.getByRole('link');
  await expect(links.first()).toBeVisible();
  for (const href of await links.evaluateAll(list => list.map(a => (a as HTMLAnchorElement).href))) {
    expect(href).toMatch(/^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE&/);
    expect(decodeURIComponent(href)).not.toContain('€');
  }
});

test('les jalons en euros portent une date estimée', async ({ page }) => {
  await openDemo(page);
  await openDetails(page);
  await page.getByRole('button', { name: 'Voir vos jalons' }).click();
  await expect(
    page
      .getByRole('dialog', { name: 'Vos jalons' })
      .getByText(/^Vers [a-zéû]+ \d{4}$/)
      .first(),
  ).toBeVisible();
});

test('un mois de répit se prend, puis s’annule', async ({ page }) => {
  await openDemo(page);
  await openDetails(page);
  await page.getByRole('button', { name: /Prendre un répit/ }).click();
  await expect(page.getByText(/^Répit en .*\s: la série continue/)).toBeVisible();
  await page.getByRole('button', { name: 'Annuler le répit' }).click();
  await expect(page.getByRole('button', { name: /Prendre un répit \(2 restants/ })).toBeVisible();
});

test('votre année en plein écran, puis l’image à partager sans montant', async ({ page }) => {
  await openDemo(page, 'history');
  await page.getByRole('button', { name: /^Voir votre année \d{4}/ }).click();
  const story = page.getByRole('dialog', { name: /page par page/ });
  await expect(story).toBeVisible();
  const next = story.getByRole('button', { name: 'Suivant' });
  while (await next.count()) await next.click();
  await story.getByRole('button', { name: 'Partager sans montant' }).click();
  const sheet = page.getByRole('dialog', { name: /Partager/ });
  await expect(sheet.getByRole('img')).toBeVisible();
  expect(await sheet.getByRole('img').getAttribute('alt')).not.toContain('€');
});
