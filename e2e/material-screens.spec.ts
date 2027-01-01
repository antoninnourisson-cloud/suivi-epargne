// Écrans Journal, Virements, Agenda, Abonnements, Historique, Mes comptes (recherche), « Et si… » et
// Calendrier fiscal (onglets de Comptes, Pilotage, Analyses et Impôts) en
// mode démo (?demo=1) : aucun défilement horizontal à 320 px (WCAG 1.4.10, refusion),
// lignes du Journal lisibles sur téléphone, et ajout rapide protégé (un toucher hors de la
// feuille ne perd pas la saisie, « Annuler » après l'ajout).
import { test, expect, type Page } from './fixtures';
import { LATEST_VERSION } from '../src/changelog';

const openDemo = async (page: Page, view?: string) => {
  // « Quoi de neuf » déjà vu : la modale ne masque pas l'écran.
  await page.addInitScript(v => {
    try {
      localStorage.setItem('last_seen_version', v);
    } catch {
      /* ignoré */
    }
  }, LATEST_VERSION);
  await page.goto(`/?demo=1${view ? `&view=${view}` : ''}`);
};

const SCREENS: [view: string, title: string][] = [
  ['journal', 'Journal'],
  ['transfers', 'Journal'],
  ['agenda', 'Agenda'],
  ['subscriptions', 'Abonnements'],
  ['history', 'Évolution'],
  ['accounts', 'Mes comptes'],
  ['simulator', 'Et si…'],
  ['yield', 'Rendement'],
  ['taxes&tab=calendar', 'Calendrier fiscal'],
];

test.describe('écrans Material 3 (démo)', () => {
  test('aucun défilement horizontal à 320 px de large', { tag: '@ordinateur' }, async ({ page, isMobile }) => {
    test.skip(isMobile, 'une seule largeur, fixée ici');
    test.setTimeout(120_000); // neuf écrans, le serveur de dev compile chacun à la première ouverture
    await page.setViewportSize({ width: 320, height: 700 });
    const overflowOf = () =>
      page.evaluate(() => {
        const main = document.querySelector('main')!;
        const wide = Array.from(main.querySelectorAll<HTMLElement>('*'))
          .filter(
            el =>
              el.getBoundingClientRect().right > window.innerWidth + 1 &&
              !el.closest('[class*="overflow-x-auto"], [class*="overflow-hidden"]'),
          )
          .map(el => `${el.tagName}.${String(el.className).slice(0, 60)}`);
        // Un tableau dans son cadre à défilement horizontal : la page ne déborde pas, mais une
        // colonne coupée (« Total banque », « Acquis ») ne se lit qu'en faisant glisser le
        // tableau. Aucun cadre ne doit avoir à défiler à 320 px.
        const scrollers = Array.from(main.querySelectorAll<HTMLElement>('[class*="overflow-x-auto"]'))
          .filter(el => el.scrollWidth > el.clientWidth + 1)
          .map(
            el =>
              `${el.firstElementChild?.tagName ?? el.tagName} ${el.scrollWidth}>${el.clientWidth} ${(el.textContent ?? '').trim().slice(0, 40)}`,
          );
        return {
          scroll: main.scrollWidth - main.clientWidth,
          wide: wide.slice(0, 3),
          scrollers: scrollers.slice(0, 3),
        };
      });
    for (const [view, title] of SCREENS) {
      await openDemo(page, view);
      // Première ouverture : le serveur de dev compile l'écran (lent quand deux tests tournent).
      // Chacun est l'onglet d'un écran : son titre devient un titre de section (h3).
      await expect(page.getByRole('heading', { name: title, level: 3, exact: true })).toBeAttached({ timeout: 15_000 });
      if (view === 'transfers') await page.getByLabel('Rechercher un mouvement').fill('a');
      expect.soft(await overflowOf(), view).toEqual({ scroll: 0, wide: [], scrollers: [] });
      // Les panneaux et choix d'un écran se mesurent aussi : chacun a son propre contenu.
      const parts = view === 'transfers' ? ['Échéances récurrentes'] : view === 'history' ? ['Charges fixes'] : [];
      for (const part of parts) {
        await page.locator('main').getByRole('button', { name: part, exact: true }).click();
        expect.soft(await overflowOf(), `${view} / ${part}`).toEqual({ scroll: 0, wide: [], scrollers: [] });
      }
      // Le formulaire de virement est dans la feuille « Ajouter un mouvement » : elle se mesure aussi.
      if (view === 'transfers') {
        await page.locator('main').getByRole('button', { name: 'Faire un virement', exact: true }).click();
        const sheet = page.getByRole('dialog', { name: 'Ajouter un mouvement' });
        await expect(sheet.getByLabel("Compte d'arrivée")).toBeVisible();
        expect
          .soft(
            await sheet.evaluate(el => {
              const wide = Array.from(el.querySelectorAll<HTMLElement>('*')).filter(
                c => c.getBoundingClientRect().right > window.innerWidth + 1,
              );
              return { scroll: el.scrollWidth - el.clientWidth, wide: wide.length };
            }),
            'transfers / Faire un virement',
          )
          .toEqual({ scroll: 0, wide: 0 });
        await page.keyboard.press('Escape');
        await expect(sheet).toHaveCount(0);
      }
    }
  });

  test('Journal sur téléphone : dix lignes par écran, montants entiers, actions dans le détail (AUDIT-UX-09)', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'mise en page du téléphone');
    await page.setViewportSize({ width: 412, height: 915 });
    await openDemo(page, 'journal');
    const lines = page.locator('main li').filter({ has: page.locator('time') });
    await expect.poll(() => lines.count()).toBeGreaterThan(20);
    // La liste en haut de l'écran : autant de lignes entières que l'écran en montre, barres comprises.
    await lines.first().evaluate(el => el.scrollIntoView({ block: 'start' }));
    const seen = await lines.evaluateAll(all => {
      const bar = document.querySelector('nav')?.getBoundingClientRect().top ?? window.innerHeight;
      const whole = all.filter(
        li => li.getBoundingClientRect().bottom <= Math.min(window.innerHeight, bar || Infinity),
      );
      const cut = all.filter(li => [...li.querySelectorAll('*')].some(c => c.getBoundingClientRect().right > 412));
      return { whole: whole.length, cut: cut.length };
    });
    expect(seen.whole).toBeGreaterThanOrEqual(10);
    expect(seen.cut).toBe(0);

    await lines.first().getByRole('button').click();
    const sheet = page.getByRole('dialog');
    const rename = await sheet.getByRole('button', { name: 'Renommer' }).boundingBox();
    expect(rename?.height).toBeGreaterThanOrEqual(48);
  });

  test('un mouvement trouvé avec la loupe s’ouvre dans sa liste ; « Pas de l’épargne » s’annule', async ({ page }) => {
    await openDemo(page);
    await page.getByRole('button', { name: 'Rechercher', exact: true }).click();
    const search = page.getByRole('dialog');
    await search.getByLabel('Rechercher dans Pécule').fill('epargne');
    const found = search
      .getByRole('region', { name: /^Mouvements/ })
      .getByRole('button')
      .first();
    const label = ((await found.locator('span.text-base').textContent()) ?? '').trim();
    await found.click();
    const sheet = page.getByRole('dialog', { name: label });
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: "Pas de l'épargne" }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const toast = page.getByRole('status').filter({ hasText: 'ne compte plus dans votre épargne' });
    const line = page.locator('main li.bg-secondary-container');
    await expect(line).toBeInViewport();
    await expect(line).toContainText('Hors épargne');
    await toast.getByRole('button', { name: 'Annuler' }).click();
    await expect(line).not.toContainText('Hors épargne');
  });

  test('ajout rapide : un toucher hors de la feuille garde la saisie, puis « Annuler » après l’ajout', async ({
    page,
  }) => {
    await openDemo(page);
    await expect(page.getByRole('heading', { name: 'Accueil', level: 2 })).toBeAttached();
    await page.getByRole('button', { name: 'Ajouter un mouvement' }).click();
    const dialog = page.getByRole('dialog', { name: 'Ajouter un mouvement' });
    await dialog.getByLabel('Compte').selectOption({ label: 'LDDS' });
    await dialog.getByLabel('Montant').fill('42');
    await page.mouse.click(5, 5);
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('Montant')).toHaveValue(/42/);
    await dialog.getByRole('button', { name: 'Ajouter', exact: true }).click();
    await expect(dialog).toBeHidden();
    const toast = page.getByRole('status').filter({ hasText: /\+42\s€ sur LDDS/ });
    await expect(toast).toBeVisible();
    await toast.getByRole('button', { name: 'Annuler' }).click();
    await expect(toast).toBeHidden();
  });

  test(
    'ordinateur : le bouton d’ajout est dans le menu latéral, pas sur les champs',
    { tag: '@ordinateur' },
    async ({ page, isMobile }) => {
      test.skip(isMobile, 'menu latéral de l’ordinateur');
      await openDemo(page, 'subscriptions');
      await expect(page.getByRole('heading', { name: 'Abonnements', level: 3, exact: true })).toBeAttached();
      const add = page.getByRole('button', { name: 'Ajouter un mouvement' });
      await expect(add).toHaveCount(1);
      await expect(page.locator('aside').getByRole('button', { name: 'Ajouter un mouvement' })).toBeVisible();
    },
  );
});
