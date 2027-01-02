// « Vérifier mes données » et fichier abîmé (AUDIT-DATA-11, AUDIT-DATA-12), en mode démo.
import { test, expect, type Page } from './fixtures';
import { LATEST_VERSION } from '../src/changelog';
import { goTo } from './nav';

const openData = async (page: Page) => {
  await page.addInitScript(v => {
    try {
      localStorage.setItem('last_seen_version', v);
    } catch {
      /* ignoré */
    }
  }, LATEST_VERSION);
  await page.goto('/?demo=1&view=settings');
  await page
    .locator('main')
    .getByRole('button', { name: /^Sauvegardes et données/ })
    .click();
};
const check = (page: Page) => page.getByRole('button', { name: 'Vérifier mes données' }).click();
const result = (page: Page) => page.getByRole('status').filter({ hasText: /écart/ }).first();

test('la démo ne montre aucun écart, avec le détail de chaque compte', async ({ page }) => {
  await openData(page);
  await check(page);
  await expect(result(page)).toHaveText("Aucun écart : l'historique de vos 5 comptes explique leurs soldes.");
  await page.getByText('Détail par compte').click();
  await expect(
    page.getByText(/^aucun mouvement · aucun écart · solde de départ jamais noté\s: 10\s000,00\s€/),
  ).toBeVisible();
});

test('un fichier abîmé s’ouvre, nomme ce qui est à corriger, et son écart se corrige puis s’annule', async ({
  page,
  isMobile,
}) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await openData(page);
  const file = {
    accounts: [
      {
        id: 'la',
        name: 'Livret A',
        type: 'Livret A',
        institution: 'Banque',
        ownedAmount: 640,
        parentalCapital: 0,
        totalAmount: 640,
        movements: [
          { id: 'i', date: '2026-01-05', amount: 500, label: 'Solde initial', type: 'IN', tag: 'initial' },
          { id: 'm', date: '2026-02-10', amount: 100, label: 'Versement', type: 'IN' },
        ],
      },
    ],
    expenses: [],
    history: [],
    config: {},
    subscriptions: [
      {
        id: 's',
        name: 'Salle',
        amount: 30,
        debitAccount: 'Banque',
        frequency: 'monthly',
        anchorDate: '05/01/2026',
        active: true,
      },
    ],
  };
  await page
    .getByLabel(/Importer un fichier/)
    .setInputFiles({ name: 'abime.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await page.getByRole('button', { name: 'Remplacer mes données' }).click();
  await expect(page.getByText('À corriger dans vos données : Abonnement « Salle » : date.')).toBeVisible();

  await check(page);
  await expect(result(page)).toHaveText("2 écarts trouvés. Rien n'est modifié tant que vous ne corrigez pas.");
  await page.getByRole('button', { name: /^Corriger l'historique\s: Livret A/ }).click();
  await expect(result(page)).toHaveText("1 écart trouvé. Rien n'est modifié tant que vous ne corrigez pas.");
  // Le message de l'import est encore là, avec son propre « Annuler » : le dernier est celui de la correction.
  await expect(page.getByText("Écart corrigé, vos soldes n'ont pas bougé")).toBeVisible();
  await page.getByRole('button', { name: 'Annuler', exact: true }).last().click();
  await expect(result(page)).toHaveText("2 écarts trouvés. Rien n'est modifié tant que vous ne corrigez pas.");

  // L'abonnement sans date n'arrête ni son écran ni l'Accueil.
  await page.getByRole('button', { name: 'Ouvrir les abonnements' }).click();
  await expect(page.getByText('date du prélèvement à préciser')).toBeVisible();
  await goTo(page, 'Accueil', isMobile);
  await expect(page.locator('main h2').first()).toBeAttached();
  expect(errors).toEqual([]);
});
