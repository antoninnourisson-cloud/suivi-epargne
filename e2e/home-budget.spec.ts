// Accueil : ouvrir, comprendre, agir en dix secondes (ARB-03). Hauteur, mots et boutons mesurés en
// mode démo sur un téléphone de 412 × 915, à trois moments : jour de paie, milieu de mois, janvier.
// Puis, sur chaque écran : rien sous le bouton flottant à l'ouverture, pas de vide en bas de page.
import { test, expect, type Page } from './fixtures';
import { LATEST_VERSION } from '../src/changelog';
import { screenReady } from './nav';

const MOMENTS = [
  { name: 'jour de paie', now: '2026-11-27T10:00:00' },
  { name: 'milieu de mois', now: '2026-11-12T10:00:00' },
  { name: 'janvier', now: '2027-01-08T10:00:00' },
] as const;

const open = async (page: Page, now: string, view = 'dashboard') => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.clock.setFixedTime(new Date(now));
  await page.addInitScript(v => localStorage.setItem('last_seen_version', v), LATEST_VERSION);
  await page.goto(`/?demo=1&view=${view}`);
  await expect(page.locator('main h2').first()).toBeAttached();
  await screenReady(page);
  // Le dernier morceau de l'Accueil, chargé à part.
  if (view === 'dashboard') await expect(page.getByRole('button', { name: /^Demander à Pécule/ }).last()).toBeVisible();
};

test.beforeEach(({ isMobile }) => {
  test.skip(!isMobile, 'mesures du téléphone');
});

for (const { name, now } of MOMENTS)
  test(`Accueil, ${name} : 2,2 écrans, 280 mots et 14 boutons au plus ; la paie annoncée une fois`, async ({
    page,
  }) => {
    await open(page, now);
    const size = await page.evaluate(() => {
      const main = document.querySelector('main');
      if (!main) throw new Error('écran absent');
      return {
        screens: document.documentElement.scrollHeight / window.innerHeight,
        words: main.innerText.split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length,
        buttons: [...main.querySelectorAll('button, a[href], input')].filter(e => e.getClientRects().length > 0).length,
      };
    });
    expect.soft(size.screens).toBeLessThanOrEqual(2.2);
    expect.soft(size.words).toBeLessThanOrEqual(280);
    expect.soft(size.buttons).toBeLessThanOrEqual(14);
    const main = page.locator('main');
    await expect.soft(main.getByRole('button', { name: /J'ai reçu ma paie/ })).toHaveCount(1);
    await expect.soft(main.getByText(/Jour de paie|Paie attendue|Paie du .* pas encore notée/)).toHaveCount(1);
  });

/** Mots affichés (sans ceux réservés aux lecteurs d'écran) et mots soulignés en double. */
const wording = () => {
  const main = document.querySelector('main');
  if (!main) throw new Error('écran absent');
  const walk = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  let words = 0;
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const e = n.parentElement;
    if (!e?.checkVisibility() || e.closest('.sr-only, svg, select')) continue;
    words += (n.textContent ?? '').split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length;
  }
  const ids = [...main.querySelectorAll('[data-word]')].map(e => e.getAttribute('data-word'));
  return { words, twice: ids.filter((id, i) => ids.indexOf(id) !== i) };
};

for (const view of ['yield', 'simulator'])
  test(`${view} : moins de 300 mots affichés, les explications repliées`, async ({ page }) => {
    await open(page, '2026-11-12T10:00:00', view);
    // Le dernier bloc de l'écran, chargé après les autres.
    const last = view === 'yield' ? 'Plus-values latentes' : 'Comparer deux emplois';
    await expect(page.getByRole('heading', { name: last })).toBeAttached();
    const { words, twice } = await page.evaluate(wording);
    expect.soft(words).toBeGreaterThan(100);
    expect.soft(words).toBeLessThan(300);
    expect.soft(twice).toEqual([]);
    const how = page.getByRole('button', { name: "Comment c'est calculé" }).first();
    await how.click();
    await expect(page.getByRole('region', { name: "Comment c'est calculé" }).first()).toBeVisible();
  });

/** Actions et chiffres cachés par le bouton flottant (dans la page). */
const underFab = () => {
  const fab = document.querySelector('button.fixed[aria-label="Ajouter un mouvement"]');
  const main = document.querySelector('main');
  // Replié hors de l'écran (l'en-tête porte déjà le bouton) : invisible, il ne cache rien.
  if (!fab || !main || fab.hasAttribute('inert')) return [];
  const box = fab.getBoundingClientRect();
  const hit = (r: DOMRect) =>
    r.width > 0 && r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top;
  const out: string[] = [];
  for (const e of main.querySelectorAll('button, a[href], input, [role="switch"]'))
    if (hit(e.getBoundingClientRect())) out.push(`action : ${e.getAttribute('aria-label') ?? e.textContent}`);
  const walk = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!/\d/.test(n.textContent ?? '')) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    if ([...range.getClientRects()].some(hit)) out.push(`chiffre : ${n.textContent}`);
  }
  return out;
};

/** Tout en bas de la page : place vide entre le contenu et la barre du bas, et hauteur de la page. */
const bottomGap = () => {
  window.scrollTo(0, document.documentElement.scrollHeight);
  const content = document.querySelector('main')?.firstElementChild;
  const bar = document.querySelector('nav[aria-label="Navigation principale"].fixed');
  if (!content || !bar) throw new Error('écran absent');
  // Le contenu d'un bloc replié n'est pas affiché.
  const bottoms = [...content.querySelectorAll('*')]
    .filter(e => e.checkVisibility())
    .map(e => e.getBoundingClientRect())
    .filter(r => r.height > 0 && r.width > 1)
    .map(r => r.bottom);
  return {
    empty: bar.getBoundingClientRect().top - Math.max(...bottoms),
    height: document.documentElement.scrollHeight,
  };
};

// Chaque écran et chaque onglet du téléphone.
const SCREENS = [
  'dashboard',
  'update',
  'accounts',
  'transfers',
  'parental',
  'pilot',
  'subscriptions',
  'payslips',
  'wishes',
  'history',
  'yield',
  'agenda',
  'simulator',
  'donations',
  'taxes',
  'settings',
];
const OPENINGS = [
  ...SCREENS.map(view => ({ view, now: '2026-11-12T10:00:00' })),
  ...MOMENTS.filter(m => m.name !== 'milieu de mois').map(m => ({ view: 'dashboard', now: m.now })),
];
for (const { view, now } of OPENINGS)
  test(`${view}, ${now.slice(0, 10)} : rien sous le bouton flottant à l'ouverture, moins de 96 px vides en bas`, async ({
    page,
  }) => {
    await open(page, now, view);
    // Le bouton glisse en 0,3 s jusqu'à sa place : c'est là qu'on le mesure.
    await expect.poll(() => page.evaluate(underFab), { timeout: 3_000 }).toEqual([]);
    // L'écran grandit tant qu'il se charge : la mesure compte quand sa hauteur ne bouge plus, en bas de page.
    let height = 0;
    const gap = async () => {
      const now = await page.evaluate(bottomGap);
      const settled = now.height === height && now.empty >= 0;
      height = now.height;
      return settled ? now.empty : Number.POSITIVE_INFINITY;
    };
    await expect.poll(gap, { intervals: [250], timeout: 10_000 }).toBeLessThan(96);
  });
