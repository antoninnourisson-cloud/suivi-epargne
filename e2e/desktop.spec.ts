// Ordinateur : une colonne de lecture de 720 px au plus, deux colonnes sur l'Accueil et Rendement dès
// 1 200 px, et rien de coupé entre les deux (AUDIT-UI-16).
import { test, expect, type Page } from './fixtures';
import { LATEST_VERSION } from '../src/changelog';

const open = async (page: Page, view: string, width: number) => {
  await page.setViewportSize({ width, height: 900 });
  await page.clock.setFixedTime(new Date('2026-11-12T10:00:00'));
  await page.addInitScript(v => localStorage.setItem('last_seen_version', v), LATEST_VERSION);
  await page.goto(`/?demo=1&view=${view}`);
  await expect(page.locator('main h2').first()).toBeAttached();
};

/** Largeur du contenu, tableaux qui débordent de leur place, textes qui sortent de leur carte. */
const layout = () => {
  const main = document.querySelector('main');
  if (!main) throw new Error('écran absent');
  // La colonne, et la ligne de départ du titre (un bouton sans contour dépasse de 12 px, exprès).
  const column = main.querySelector('h2')?.closest('main > div > div')?.getBoundingClientRect();
  if (!column) throw new Error('titre absent');
  return {
    left: Math.round(column.left),
    width: Math.round(column.width),
    cut: [...main.querySelectorAll('.overflow-x-auto')]
      .filter(e => e.checkVisibility() && e.scrollWidth > e.clientWidth + 1)
      .map(e => (e.textContent ?? '').slice(0, 40)),
    overflow: main.scrollWidth > main.clientWidth,
  };
};

const READ = ['update', 'accounts', 'transfers', 'parental', 'pilot', 'subscriptions', 'payslips', 'wishes'];
const READ_TOO = ['history', 'agenda', 'donations', 'settings'];

test(
  'à 1 440 px, les écrans de texte et de saisie font 720 px au plus, tous calés au même endroit',
  { tag: '@ordinateur' },
  async ({ page, isMobile }) => {
    test.skip(isMobile, 'grande largeur seulement');
    const lefts = new Set<number>();
    for (const view of [...READ, ...READ_TOO]) {
      await open(page, view, 1440);
      await page.waitForLoadState('networkidle');
      const { width, left, cut, overflow } = await page.evaluate(layout);
      expect.soft(width, view).toBeLessThanOrEqual(720);
      expect.soft(cut, view).toEqual([]);
      expect.soft(overflow, view).toBe(false);
      lefts.add(left);
    }
    expect(lefts.size).toBe(1);
  },
);

test(
  'Accueil et Rendement : deux colonnes dès 1 200 px, une seule avant, aucun tableau coupé',
  { tag: '@ordinateur' },
  async ({ page, isMobile }) => {
    test.skip(isMobile, 'grande largeur seulement');
    for (const [view, first, second] of [
      ['dashboard', /^À faire/, /^Bientôt/],
      ['yield', /^Taux de vos comptes/, /^Projection selon la répartition/],
    ] as const)
      for (const width of [1024, 1199, 1200, 1440, 1700]) {
        await open(page, view, width);
        const main = page.locator('main');
        const box = async (name: RegExp) => {
          const heading = main.getByRole('heading', { name }).first();
          await expect(heading).toBeVisible();
          const b = await heading.boundingBox();
          if (!b) throw new Error(`titre sans place : ${name}`);
          return b;
        };
        const [a, b] = [await box(first), await box(second)];
        const beside = b.x > a.x + 200;
        expect.soft(beside, `${view} à ${width} px`).toBe(width >= 1200);
        const { cut, overflow } = await page.evaluate(layout);
        expect.soft(cut, `${view} à ${width} px`).toEqual([]);
        expect.soft(overflow, `${view} à ${width} px`).toBe(false);
      }
  },
);

test('« Demander à Pécule » est un bouton, pas l’écran ouvert', { tag: '@ordinateur' }, async ({ page, isMobile }) => {
  test.skip(isMobile, 'menu latéral sur ordinateur seulement');
  await open(page, 'dashboard', 1440);
  const fill = (name: string) =>
    page
      .locator('aside')
      .getByRole('button', { name, exact: true })
      .evaluate(e => getComputedStyle(e).backgroundColor);
  const selected = await fill('Accueil');
  expect(selected).not.toBe('rgba(0, 0, 0, 0)');
  expect(await fill('Demander à Pécule')).toBe('rgba(0, 0, 0, 0)');
});
