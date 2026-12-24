// Évolution et Agenda (mode démo) : repères de la courbe, « il y a un an », Google Agenda, jalons datés.
import { test, expect, type Page } from './fixtures';
import { LATEST_VERSION } from '../src/changelog';

const openDemo = async (page: Page, view?: string) => {
  await page.addInitScript(v => { try { localStorage.setItem('last_seen_version', v); } catch { /* ignoré */ } }, LATEST_VERSION);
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
  await page.getByRole('button', { name: 'Voir vos jalons' }).click();
  await expect(page.getByRole('dialog', { name: 'Vos jalons' }).getByText(/^Vers [a-zéû]+ \d{4}$/).first()).toBeVisible();
});
