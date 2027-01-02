// Motivation en mode démo (?demo=1) : bons mois, point de paie, jalons et leur réglage.
import { test, expect, type Page } from './fixtures';
import { LATEST_VERSION } from '../src/changelog';
import { goTo, openDetails } from './nav';

const openDemo = async (page: Page) => {
  // « Quoi de neuf » déjà vu : la modale ne masque pas l'écran.
  await page.addInitScript(v => {
    try {
      localStorage.setItem('last_seen_version', v);
    } catch {
      /* ignoré */
    }
  }, LATEST_VERSION);
  await page.goto('/?demo=1');
  await expect(page.getByRole('heading', { name: 'Accueil', level: 2 })).toBeAttached();
};

/** Ouvre une carte des Paramètres (repliées par défaut). */
const openCard = async (page: Page, name: string) => {
  const button = page.locator('main').getByRole('button', { name: new RegExp(`^${name}( |$)`) });
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
};

/** Carte et jauge du mois d'épargne en cours (« Épargne de novembre »), pas « Épargne de précaution ». */
const SAVINGS_MONTH =
  /^Épargne (de |d')(janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)$/;

test.describe('Motivation (démo)', () => {
  test('la carte « Bons mois » montre la série, la paie en cours est sur la jauge unique', async ({ page }) => {
    await openDemo(page);
    const card = page.getByRole('region', { name: 'Bons mois', exact: true });
    await expect(card).toBeVisible();
    await expect(card).toContainText(/\d+ d'affilée · record \d+/);
    // Le joker, les mois un par un et le prochain jalon sont dans « Plus de détails ».
    await expect(card).not.toContainText(/Joker/);
    await openDetails(page);
    const detail = page.getByRole('region', { name: 'Série et jalons' });
    await expect(detail).toContainText(/Joker \d{4}/);
    await expect(detail.getByRole('list', { name: "Derniers mois d'épargne" }).getByRole('listitem')).not.toHaveCount(
      0,
    );
    await expect(detail).toContainText('Prochain jalon');
    // Plus de seconde jauge du même montant : le seuil « bon mois » est sur la jauge de la paie.
    await expect(card.getByRole('progressbar')).toHaveCount(0);
    // La carte porte le nom du mois d'épargne ; son début (la paie) est rappelé dessous.
    const savings = page.getByRole('region', { name: SAVINGS_MONTH });
    await expect(savings).toContainText(/Du .+ à la paie du .+/);
    await expect(savings.getByRole('progressbar', { name: SAVINGS_MONTH })).toHaveAttribute(
      'aria-valuetext',
      /bon mois dès 500\s€/,
    );
    await expect(savings).toContainText(/Bon mois (dès 500\s€|acquis)/);
    // Le taux d'épargne lit la même fenêtre (la paie), plus le mois civil.
    await expect(savings).toContainText(/Taux d'épargne\s: \d+\s%/);
  });

  test('le bilan du mois se valide puis disparaît', async ({ page }) => {
    await openDemo(page);
    // Une ligne sur l'Accueil, qui s'ouvre sur le bilan complet.
    const line = page.getByRole('button', { name: /^Bilan d.* mis de côté/ });
    await line.click();
    await expect(line).toHaveCount(0);
    const review = page.getByRole('region', { name: /^Bilan d/ });
    await expect(review.getByText('Plus gros retrait :')).toBeVisible();
    await expect(review).toBeVisible();
    await expect(review).toContainText('Versements');
    await review.getByRole('button', { name: 'Valider' }).click();
    await expect(review).toHaveCount(0);
  });

  test("la feuille des jalons s'ouvre et liste les jalons", async ({ page }) => {
    await openDemo(page);
    await openDetails(page);
    await page.getByRole('button', { name: 'Voir vos jalons' }).click();
    const sheet = page.getByRole('dialog', { name: 'Vos jalons' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByText('Premier bon mois')).toBeVisible();
    await expect(sheet.getByRole('listitem')).not.toHaveCount(0);
    await sheet.getByRole('button', { name: 'Fermer' }).first().click();
    await expect(sheet).toBeHidden();
  });

  test('un nouveau jalon est signalé une seule fois', async ({ page }) => {
    await openDemo(page);
    const card = page.getByRole('region', { name: 'Bons mois', exact: true });
    await expect(card.getByText('Nouveau jalon')).toBeVisible();
    await card.getByRole('button', { name: 'Merci' }).click();
    await expect(card.getByText('Nouveau jalon')).toHaveCount(0);
  });

  test('désactiver « Bons mois et jalons » masque la carte', async ({ page, isMobile }) => {
    await openDemo(page);
    await expect(page.getByRole('region', { name: 'Bons mois', exact: true })).toBeVisible();
    await goTo(page, 'Paramètres', isMobile);
    await openCard(page, 'Motivation');
    const toggle = page.getByRole('switch', { name: 'Bons mois et jalons' });
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByLabel("Seuil d'un bon mois")).toHaveCount(0);
    await goTo(page, 'Accueil', isMobile);
    await expect(page.getByRole('heading', { name: 'Accueil', level: 2 })).toBeAttached();
    await expect(page.getByRole('region', { name: 'Votre épargne' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Bons mois', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Bilan d/ })).toHaveCount(0);
  });
});
