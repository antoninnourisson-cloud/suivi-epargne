// Typographie de l'app construite (src/jsx, src/lib/format.ts), en mode démo : aucun signe ni unité seuls au
// bord d'une ligne, un seul signe moins, et le même solde partout.
import { test, expect, type Page } from './fixtures';
import { LATEST_VERSION } from '../src/changelog';

const VIEWS = [
  'dashboard',
  'accounts',
  'parental',
  'journal',
  'history',
  'pilot',
  'agenda',
  'subscriptions',
  'payslips',
  'taxes',
  'taxes&tab=calendar',
  'yield',
  'simulator',
  'update',
  'settings',
];

const openDemo = async (page: Page, view: string) => {
  await page.addInitScript(v => localStorage.setItem('last_seen_version', v), LATEST_VERSION);
  await page.goto(`/?demo=1&view=${view}`);
  await expect(page.locator('main h2').first()).toBeAttached();
  await expect(page.locator('main [aria-label="Chargement"]')).toHaveCount(0);
};

/** Signes séparés de leur mot : par une espace ordinaire, ou par une vraie fin de ligne à cette largeur. */
const lonelySigns = (page: Page) =>
  page.evaluate(() => {
    const main = document.querySelector('main');
    if (!main) return ['pas de <main>'];
    const found: string[] = [];
    const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    const topOf = (node: Node, at: number) => {
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + 1);
      return range.getBoundingClientRect();
    };
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.nodeValue ?? '';
      const around = (i: number) => text.slice(Math.max(0, i - 25), i + 12);
      for (const m of text.matchAll(/ [:;?!%€»]|[«≈] /g)) found.push(`espace ordinaire : ${around(m.index)}`);
      for (const m of text.matchAll(/\S\u00A0([:;?!%€»])/g)) {
        const before = topOf(node, m.index);
        const sign = topOf(node, m.index + 2);
        if (sign.height > 0 && sign.top > before.bottom - 2) found.push(`début de ligne : ${around(m.index)}`);
      }
      for (const m of text.matchAll(/(^|[\s(])-\d[\d\s\u202F,]*\s?[€%]/g))
        found.push(`trait d'union : ${around(m.index)}`);
    }
    return found;
  });

test.describe('typographie (démo, téléphone)', () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(!isMobile, 'format téléphone seulement');
  });

  test('aucun signe seul au bord d’une ligne à 320, 360 et 412 px', async ({ page }) => {
    test.setTimeout(120_000);
    for (const view of VIEWS) {
      await openDemo(page, view);
      for (const width of [320, 360, 412]) {
        await page.setViewportSize({ width, height: 800 });
        expect.soft(await lonelySigns(page), `${view}, ${width} px`).toEqual([]);
      }
    }
  });
});

test(
  'le même solde, au centime, sur tous les écrans qui le montrent',
  { tag: '@ordinateur' },
  async ({ page, isMobile }) => {
    test.skip(isMobile, 'les colonnes « Solde » et « Total » sont sur ordinateur');
    const cents = (text: string) => Math.round(Number(text.replace(/[^\d,]/g, '').replace(',', '.')) * 100);
    const cellsOf = async (view: string) => {
      await openDemo(page, view);
      const row = page
        .locator('main table tr')
        .filter({ hasText: /^Livret A/ })
        .first();
      await expect(row).toBeVisible();
      return (await row.locator('td, th').allInnerTexts()).join('\n');
    };
    const amounts = (text: string) => [...text.matchAll(/\d[\d\s\u202F]*(?:,\d\d)?\s€/g)].map(m => cents(m[0]));
    const accounts = amounts(await cellsOf('accounts'));
    const parental = amounts(await cellsOf('parental'));
    const yieldRow = amounts(await cellsOf('yield'));
    const total = Math.max(...accounts);
    expect(total).toBeGreaterThan(0);
    expect(Math.max(...parental)).toBe(total);
    expect(yieldRow).toContain(total);
  },
);
