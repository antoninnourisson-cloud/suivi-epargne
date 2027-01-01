// Comptes en mode démo (?demo=1) : fraîcheur du solde compte par compte (« À faire » nomme
// le compte à revérifier, « Confirmer le solde » l'éteint), performance d'un placement, rendement
// après inflation, création d'un livret bancaire (nouveau type, imposé), et mouvements d'un
// compte lisibles sur téléphone (deux niveaux, menu « ⋮ », « Voir plus »).
import { test, expect, type Page } from './fixtures';
import { LATEST_VERSION } from '../src/changelog';

const open = async (page: Page, view?: string) => {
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

const accountRow = (page: Page, name: string) =>
  page
    .locator('tbody > tr')
    .filter({ has: page.getByRole('button', { name: `${name} : voir les mouvements`, exact: true }) });

/** Déplie un compte ; sa fiche est la ligne juste en dessous. */
const openAccount = async (page: Page, name: string) => {
  await page.getByRole('button', { name: `${name} : voir les mouvements`, exact: true }).click();
  return accountRow(page, name).locator('xpath=following-sibling::tr[1]');
};
const editAccount = async (page: Page, name: string) => {
  await page.getByRole('button', { name: `Actions pour ${name}`, exact: true }).click();
  await page.getByRole('menuitem', { name: 'Modifier' }).click();
};

test.describe('Comptes (démo)', () => {
  test("« À faire » nomme le compte à revérifier, et « Confirmer le solde » l'éteint", async ({ page }) => {
    await open(page);
    const list = page.locator('#todo-list');
    await expect(list).toBeVisible();
    const more = list.getByRole('button', { name: /^Voir tout/ });
    if (await more.count()) await more.click();
    await expect(
      list.getByRole('listitem').filter({ hasText: 'Solde à vérifier : LEP (vérifié il y a 4 mois).' }),
    ).toBeVisible();

    await open(page, 'accounts');
    const lep = accountRow(page, 'LEP');
    await expect(lep).toContainText('Solde vérifié il y a 4 mois');
    // Compte partagé : on confirme le total que la banque affiche, pas « le solde ».
    await expect(lep).toContainText(/10\s000,00\s€ à la banque|10\s000\s€ à la banque/);
    await lep.getByRole('button', { name: /^Confirmer 10\s000/ }).click();
    await expect(accountRow(page, 'LEP')).toContainText("Solde vérifié aujourd'hui");
    await expect(accountRow(page, 'LEP').getByRole('button', { name: /^Confirmer/ })).toHaveCount(0);
  });

  test("le placement affiche son gain et son rendement annuel ; Rendement montre l'effet de l'inflation", async ({
    page,
  }) => {
    await open(page, 'accounts');
    await expect(await openAccount(page, 'Assurance vie')).toContainText(
      /Gain \+300\s€ · \+[\d,]+\s% par an depuis juin 2024/,
    );

    await open(page, 'yield');
    await expect(page.getByRole('heading', { name: 'Rendement', level: 3, exact: true })).toBeVisible();
    const perf = page.getByRole('table', { name: /rendement annuel de chaque placement/ });
    await expect(perf.getByRole('row', { name: /Assurance vie/ })).toContainText(/\/ an/);
    await expect(page.getByRole('table', { name: /après inflation/ })).toContainText(/après inflation [+-][\d,]+\s%/);
    await expect(page.getByText(/selon l'INSEE/)).toBeVisible();
  });

  test("le taux servi d'une assurance vie se change à une date d'effet (historisé)", async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-11-05T10:00:00')); // année du jour figée
    await open(page, 'accounts');
    await editAccount(page, 'Assurance vie');
    const rate = page.getByLabel('Taux servi (fonds euros)');
    await expect(rate).toHaveValue('2,6');
    await rate.fill('2,9');
    await page.getByLabel('Nouveau taux à partir du').fill('2026-01-01');
    await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await editAccount(page, 'Assurance vie');
    await expect(page.getByLabel('Taux servi (fonds euros)')).toHaveValue('2,9');
    await expect(page.getByText('1 changement(s) de taux gardé(s)')).toBeVisible();
  });

  test('un livret bancaire se crée avec sa règle fiscale, et compte comme disponible', async ({ page }) => {
    await open(page, 'accounts');
    await page.getByRole('button', { name: 'Ajouter un compte' }).click();
    await page
      .getByRole('group', { name: 'Raccourcis de type de compte' })
      .getByRole('button', { name: 'Livret bancaire' })
      .click();
    await expect(page.getByText(/Intérêts imposés chaque année\s: 12,8\s%/)).toBeVisible();
    await page.getByLabel(/^Banque/).fill('Banque Boost');
    await page.getByLabel('Solde total').fill('2000');
    await page.getByLabel('Taux actuel').fill('3,5');
    await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    const row = accountRow(page, 'Livret bancaire');
    await expect(row).toContainText("Solde vérifié aujourd'hui");
    await expect(await openAccount(page, 'Livret bancaire')).toContainText('Livret bancaire (imposé)');
  });

  test('mouvements d’un compte : dans la page, sur deux niveaux, actions dans « ⋮ » sur téléphone', async ({
    page,
    isMobile,
  }) => {
    await open(page, 'accounts');
    await page.getByRole('button', { name: 'Livret A : voir les mouvements', exact: true }).click();
    const list = page.getByRole('list', { name: 'Mouvements' });
    await expect(list).toBeVisible();
    // Plus de zone défilante imbriquée : la liste n'a pas de hauteur maximale.
    expect(await list.evaluate(el => getComputedStyle(el).overflowY)).toBe('visible');
    const first = list.getByRole('listitem').first();
    await expect(first.locator('time')).toHaveText(/^\d{1,2} [a-zéû]+\.? \d{4}$/);
    // Rien ne déborde de l'écran.
    const box = await list.boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    if (isMobile) {
      await expect(first.getByRole('button', { name: /^Supprimer «/ })).toBeHidden();
      const more = first.getByRole('button', { name: /^Actions pour «/ });
      await more.click();
      const menu = page.getByRole('menu');
      await expect(menu.getByRole('menuitem', { name: 'Renommer' })).toBeFocused();
      await expect(menu.getByRole('menuitem', { name: 'Supprimer' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
      await expect(more).toBeFocused();
    } else {
      await expect(first.getByRole('button', { name: /^Renommer «/ })).toBeVisible();
      await expect(first.getByRole('button', { name: /^Actions pour «/ })).toBeHidden();
    }
  });

  test('mouvement rapide : un montant déjà tapé n’est pas remplacé par une puce récente, et effacer la date bloque l’ajout (lot 1.5)', async ({
    page,
  }) => {
    await open(page);
    await page.getByRole('button', { name: 'Ajouter un mouvement' }).click();
    const dialog = page.getByRole('dialog', { name: 'Ajouter un mouvement' });
    await dialog.getByLabel('Montant').fill('500');
    await dialog.getByRole('button', { name: /^Épargne du mois · 320/ }).click();
    await expect(dialog.getByLabel('Montant')).toHaveValue('500');
    await expect(dialog.getByRole('button', { name: /^Reprendre 320/ })).toBeVisible();

    await dialog.getByLabel('Date').fill('');
    await expect(dialog.getByRole('button', { name: 'Ajouter', exact: true })).toBeDisabled();
    await expect(dialog.getByText('Choisissez une date pour pouvoir ajouter.')).toBeVisible();

    await dialog.getByLabel('Date').fill('2026-11-05');
    await dialog.getByRole('button', { name: 'Ajouter', exact: true }).click();
    await expect(page.getByText(/Épargne du mois\s: \+500\s€ sur Livret A/)).toBeVisible();
  });
});
