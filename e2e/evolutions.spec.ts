// Évolutions du lot 4.6 (démo) : parcours guidé revu depuis les Paramètres, mouvement corrigé, total des
// comptes, scénarios gardés.
import { test, expect, type Page } from './fixtures';
import { LATEST_VERSION } from '../src/changelog';
import { TOUR_STEPS } from '../src/lib/guidedTour';

const open = async (page: Page, view: string) => {
  await page.addInitScript(v => localStorage.setItem('last_seen_version', v), LATEST_VERSION);
  await page.goto(`/?demo=1&view=${view}`);
};
const replayTour = async (page: Page) => {
  await open(page, 'settings');
  const about = page.getByRole('button', { name: /^À propos/ });
  if ((await about.getAttribute('aria-expanded')) !== 'true') await about.click();
  await page.getByRole('button', { name: 'Revoir le parcours guidé' }).click();
};

test('parcours guidé à 320 px, texte à 200 %, au clavier : chaque étape se lit en entier et se passe', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await replayTour(page);
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  for (const [i, step] of TOUR_STEPS.entries()) {
    const card = page.getByRole('region', { name: step.title });
    await expect(card).toContainText(step.text);
    await expect(card.getByRole('heading', { name: step.title })).toBeFocused();
    const last = i === TOUR_STEPS.length - 1;
    if (!last) await expect(card.getByRole('button', { name: 'Passer' })).toBeVisible();
    const box = await card.boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= 320, step.title).toBe(true);
    expect(await card.evaluate(el => el.scrollWidth <= el.clientWidth), step.title).toBe(true);
    await card.getByRole('button', { name: last ? 'Terminer' : 'Suivant' }).focus();
    await page.keyboard.press('Enter');
  }
  await expect(page.getByText(/^Parcours guidé/)).toHaveCount(0);
});

test('parcours guidé passé : il disparaît de tous les écrans', async ({ page }) => {
  await replayTour(page);
  const card = page.getByRole('region', { name: 'Vos comptes', exact: true });
  await card.getByRole('button', { name: 'Passer' }).click();
  await expect(page.getByText(/^Parcours guidé/)).toHaveCount(0);
});

test('corriger un mouvement : le nouveau solde est annoncé avant, et « Annuler » remet l’ancien', async ({ page }) => {
  await open(page, 'journal');
  const openFirst = async () => {
    await page
      .getByRole('button', { name: /Épargne/ })
      .first()
      .click();
    await page.getByRole('dialog').getByRole('button', { name: 'Corriger' }).click();
  };
  await openFirst();
  const sheet = page.getByRole('dialog', { name: 'Corriger un mouvement' });
  await expect(page.getByRole('dialog')).toHaveCount(1);
  // Le geste Retour ferme cette feuille, et reste sur le journal.
  await page.waitForTimeout(300);
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Mouvements' })).toHaveAttribute('aria-selected', 'true');
  await openFirst();
  const amount = sheet.getByLabel('Montant');
  await expect(amount).toBeFocused();
  await amount.fill('123,45');
  await expect(sheet.getByText('→')).toBeVisible();
  await sheet.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText(/corrigé\s: .*→\s123,45/)).toBeVisible();
  await page.getByRole('button', { name: 'Annuler' }).click();
  await expect(page.getByText('123,45')).toHaveCount(0);
});

test('« Et si… » : un scénario composé est encore là après un autre écran', async ({ page }) => {
  await open(page, 'simulator');
  await page.getByRole('button', { name: 'Achat' }).click();
  await page.getByLabel(/^Montant/).fill('1200');
  await page.getByRole('tab', { name: 'Évolution' }).click();
  await page.getByRole('tab', { name: 'Et si' }).click();
  await expect(page.getByLabel(/^Montant/)).toHaveValue(/1.?200/);
});

test('solde relu à la banque : l’écart est expliqué en un geste dans la fiche du compte', async ({ page }) => {
  await open(page, 'update');
  await page.getByRole('button', { name: /^LDDS/ }).click();
  // Démo : LDDS à 3 000 €.
  await page.getByLabel('Votre part sur LDDS').fill('3012,40');
  await page.getByRole('button', { name: 'Tout enregistrer' }).click();
  await page
    .getByRole('tab', { name: 'Soldes' })
    .or(page.getByRole('button', { name: 'Comptes' }))
    .first()
    .click();
  await page.getByRole('button', { name: 'LDDS : voir les mouvements', exact: true }).click();
  await expect(page.getByText(/^12,40\s€ sans explication$/)).toBeVisible();
  await page.getByRole('button', { name: 'Des intérêts' }).click();
  await expect(page.getByText(/^Expliqué au centime jusqu’au/)).toBeVisible();
  await expect(page.getByText(/sans explication/)).toHaveCount(0);
});
