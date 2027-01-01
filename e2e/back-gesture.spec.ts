// Geste Retour (Android) en mode démo : Retour ferme la feuille du dessus sans quitter l'app,
// puis revient à l'écran précédent ; l'adresse (?demo=1) reste intacte.
import { test, expect, type Page } from './fixtures';
import { LATEST_VERSION } from '../src/changelog';
import { placeTitle } from './nav';

const openDemo = async (page: Page) => {
  await page.addInitScript(v => {
    try {
      localStorage.setItem('last_seen_version', v);
    } catch {
      /* ignoré */
    }
  }, LATEST_VERSION);
  await page.goto('/?demo=1');
  await expect(page.getByRole('heading', { name: 'Accueil', level: 2 })).toBeAttached();
  await page.setViewportSize({ width: 412, height: 800 });
};

test.describe('Geste Retour', () => {
  test("Retour ferme la feuille, l'app reste ouverte ; changer d'écran, Retour revient", async ({ page }) => {
    await openDemo(page);

    // Une feuille : Retour la ferme et l'app reste là.
    await page.getByRole('button', { name: 'Ajouter un mouvement' }).first().click();
    const sheet = page.getByRole('dialog', { name: 'Ajouter un mouvement' });
    await expect(sheet).toBeVisible();
    await page.goBack();
    await expect(sheet).toBeHidden();
    await expect(page).toHaveTitle(placeTitle('Accueil'));
    expect(page.url()).toContain('demo=1');

    // Fermée par son bouton : plus d'entrée en trop, un seul Retour suffit pour l'écran d'avant.
    await page.getByRole('button', { name: 'Ajouter un mouvement' }).first().click();
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: 'Fermer' }).click();
    await expect(sheet).toBeHidden();

    // Changer d'écran : Retour revient à l'Accueil.
    await page.getByRole('navigation').getByRole('button', { name: 'Pilotage' }).click();
    await expect(page).toHaveTitle(placeTitle('Pilotage'));
    await page.goBack();
    await expect(page).toHaveTitle(placeTitle('Accueil'));
    expect(page.url()).toContain('demo=1');
  });

  test('saisie commencée : Retour demande d’abord ; feuille à étapes : Retour mène à l’étape d’avant', async ({
    page,
  }) => {
    await openDemo(page);
    await page.getByRole('button', { name: 'Ajouter un mouvement' }).first().click();
    const sheet = page.getByRole('dialog', { name: 'Ajouter un mouvement' });
    await sheet.getByLabel('Montant').fill('42');
    const question = page.getByRole('dialog', { name: 'Abandonner cette saisie ?' });
    for (const answer of ['Continuer la saisie', 'Abandonner']) {
      await page.goBack();
      await expect(question).toBeVisible();
      await expect(sheet.getByLabel('Montant')).toHaveValue('42');
      await question.getByRole('button', { name: answer }).click();
      await expect(question).toBeHidden();
    }
    await expect(sheet).toBeHidden();
    await expect(page).toHaveTitle(placeTitle('Accueil'));

    await page.getByRole('navigation').getByRole('button', { name: 'Comptes', exact: true }).click();
    await page.getByRole('button', { name: 'Ajouter un mouvement' }).first().click();
    await sheet.getByRole('button', { name: "J'ai besoin d'argent : où le prendre ?" }).click();
    const need = page.getByRole('dialog', { name: "J'ai besoin d'argent" });
    await need.getByLabel("Montant dont j'ai besoin").fill('300');
    await need.getByRole('button', { name: 'Voir où le prendre' }).click();
    await expect(need.getByRole('heading', { name: /^Où prendre/ })).toBeVisible();
    await page.goBack();
    await expect(need.getByLabel("Montant dont j'ai besoin")).toHaveValue('300');
    await page.goBack();
    await question.getByRole('button', { name: 'Abandonner' }).click();
    await expect(need).toBeHidden();
    // Les entrées des fenêtres sont parties : un seul Retour mène à l'écran d'avant.
    await expect(page).toHaveTitle(placeTitle('Mes comptes'));
    await page.goBack();
    await expect(page).toHaveTitle(placeTitle('Accueil'));
  });

  test("changer d'écran après avoir défilé : le nouvel écran s'ouvre en haut, barre et bouton visibles", async ({
    page,
  }) => {
    await openDemo(page);
    const scrolled = () => page.evaluate(() => document.scrollingElement?.scrollTop ?? 0);
    const nav = page.getByRole('navigation', { name: 'Navigation principale' });
    for (const [name, label] of [
      ['Comptes', 'Mes comptes'],
      ['Accueil', 'Accueil'],
    ] as const) {
      // Écran chargé à la demande : la page n'est pas tout de suite assez longue pour défiler.
      await expect
        .poll(async () => {
          await page.evaluate(() => window.scrollTo(0, 600));
          return scrolled();
        })
        .toBeGreaterThan(200);
      await nav.getByRole('button', { name, exact: true }).click();
      await expect(page).toHaveTitle(placeTitle(label));
      await expect.poll(scrolled).toBe(0);
      await expect(page.getByRole('button', { name: 'Ajouter un mouvement' })).toBeVisible();
    }
  });
});
