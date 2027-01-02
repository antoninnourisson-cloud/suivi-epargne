// Gestes et affichage du téléphone (mode démo) : glisser d'un onglet à l'autre, tirer l'Accueil,
// boutons des feuilles toujours visibles, couleur et contraste gardés au rechargement.
import { test, expect, type Page } from './fixtures';
import { LATEST_VERSION } from '../src/changelog';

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

// De vrais gestes du navigateur (pas des évènements simulés) : le défilement et le bord comptent.
// Heures données au navigateur (160 ms en tout) : sur une machine lente, l'envoi des évènements
// prend plus d'une seconde et le geste ne serait plus un glissement.
const drag = async (page: Page, from: [number, number], to: [number, number]) => {
  const cdp = await page.context().newCDPSession(page);
  const began = Date.now() / 1000 - 0.2;
  let sent = 0;
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: [number, number]) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      timestamp: began + 0.02 * Math.min(sent++, 9),
      touchPoints: at ? [{ x: at[0], y: at[1] }] : [],
    });
  await send('touchStart', from);
  for (let i = 1; i <= 8; i++)
    await send('touchMove', [from[0] + ((to[0] - from[0]) * i) / 8, from[1] + ((to[1] - from[1]) * i) / 8]);
  await send('touchEnd');
  await cdp.detach();
};

test.describe('Gestes et affichage (démo, téléphone)', () => {
  test.skip(({ isMobile }) => !isMobile, 'gestes du téléphone');

  test('glisser passe d’un onglet à l’autre, sauf depuis le bord de l’écran', async ({ page }) => {
    await openDemo(page, 'accounts');
    const tab = (name: string) => page.getByRole('tab', { name, exact: true });
    await expect(tab('Soldes')).toHaveAttribute('aria-selected', 'true');
    // Liste affichée : sinon le doigt se pose sur l'écran d'attente, retiré pendant le geste.
    await expect(page.getByRole('table', { name: 'Vos comptes' })).toBeVisible();
    await drag(page, [320, 500], [90, 505]);
    await expect(tab('Mouvements')).toHaveAttribute('aria-selected', 'true');
    // Parti du bord : c'est le geste Retour du téléphone, l'app n'y touche pas (et le navigateur
    // n'ajoute pas son propre « page précédente », voir overscroll-behavior-x dans index.css).
    await drag(page, [10, 500], [260, 505]);
    await expect(tab('Mouvements')).toHaveAttribute('aria-selected', 'true');
    // Depuis la phrase du haut : plus bas, le doigt se poserait sur la recherche, où l'on déplace le curseur.
    await drag(page, [90, 235], [320, 240]);
    await expect(tab('Soldes')).toHaveAttribute('aria-selected', 'true');
    // Un défilement vertical reste un défilement.
    await drag(page, [200, 600], [170, 300]);
    await expect(tab('Soldes')).toHaveAttribute('aria-selected', 'true');
  });

  test('tirer l’Accueil vers le bas synchronise', async ({ page }) => {
    await openDemo(page);
    await drag(page, [200, 250], [200, 420]);
    // La démonstration n'a pas de Drive : le geste le dit, sans prétendre avoir vérifié.
    await expect(page.getByTestId('pull-to-sync')).toHaveText('Rien à synchroniser');
    await expect(page.getByRole('status').filter({ hasText: 'Rien à synchroniser' })).toBeAttached();
  });

  test('« Ajouter un mouvement » : le bouton reste visible et les choix ne bougent pas', async ({ page }) => {
    await openDemo(page, 'accounts');
    await page.getByRole('button', { name: 'Ajouter un mouvement' }).click();
    // Le titre suit le choix : « Ajouter une envie » n'est pas un mouvement.
    const sheet = page.getByRole('dialog', { name: /^Ajouter un(e envie| mouvement)$/ });
    await expect(sheet.getByRole('button', { name: 'Ajouter', exact: true })).toBeInViewport({ ratio: 1 });
    const kinds = sheet.getByRole('group', { name: 'Type de mouvement' });
    // L'ouverture glisse vers le haut : attendre qu'elle soit posée.
    const top = async () => Math.round((await kinds.boundingBox())!.y);
    let last = -1;
    await expect
      .poll(async () => {
        const now = await top();
        const same = now === last;
        last = now;
        return same;
      })
      .toBe(true);
    for (const kind of ['Virement', 'Envie', 'Retrait']) {
      await kinds.getByRole('button', { name: kind, exact: true }).click();
      expect(await top()).toBe(last);
      await expect(sheet.locator('[data-sheet-footer] button').last()).toBeInViewport({ ratio: 1 });
    }
  });

  test('la couleur et le contraste changent l’app et restent au rechargement', async ({ page }) => {
    await openDemo(page, 'settings&section=display');
    const primary = () =>
      page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--md-primary').trim());
    const green = await primary();
    expect(green).not.toBe('');
    await page.getByText('Violet', { exact: true }).click();
    await expect.poll(primary).not.toBe(green);
    const violet = await primary();
    await page.getByRole('button', { name: 'Maximal', exact: true }).click();
    await expect.poll(primary).not.toBe(violet);
    const strong = await primary();
    await page.reload();
    await expect(page.locator('main h2').first()).toBeAttached();
    expect(await primary()).toBe(strong);
  });
});
