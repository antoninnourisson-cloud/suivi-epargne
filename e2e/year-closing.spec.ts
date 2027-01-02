// Clôture de l'année en mode démo (?demo=1), horloge figée en janvier 2027 : une seule tâche
// sur l'Accueil ouvre la feuille de clôture ; on la parcourt (taux servi, déclaration,
// paramètres fiscaux, archive JSON + CSV, « Votre année »), on clôture, et la tâche disparaît. Puis le passage en
// solo : une fois la restitution enregistrée, les textes ne parlent plus des parents, sans
// aucune modification du code (données seulement).
import { test, expect, type Page } from './fixtures';
import { readFile } from 'node:fs/promises';
import { LATEST_VERSION } from '../src/changelog';
import { goTo, openTodos } from './nav';

// 10 janvier 2027 : saison de la clôture de 2026 (les données de démo sont datées à partir
// de cette date).
const FIXED_NOW = new Date('2027-01-10T10:00:00');

const openDemo = async (page: Page) => {
  await page.clock.setFixedTime(FIXED_NOW);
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

/** La tâche « Clôture de l'année 2026 » de l'Accueil (liste dépliée au besoin). */
const closingTodo = async (page: Page) => {
  const list = await openTodos(page);
  return list.getByRole('listitem').filter({ hasText: /^Clôture de l'année 2026/ });
};

const step = (page: Page, id: string) => page.locator(`[data-step="${id}"]`);

test.describe("Clôture de l'année (démo, janvier)", () => {
  test("une tâche sur l'Accueil, la liste dans l'ordre, puis la clôture", async ({ page, isMobile }) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await openDemo(page);

    // --- Accueil : une seule tâche de clôture, rien sur le taux servi à part ---
    const todo = await closingTodo(page);
    await expect(todo).toHaveCount(1);
    await expect(todo).toContainText(/^Clôture de l'année 2026\s: 0 étape sur 9\./);
    // Taux servi, paramètres fiscaux et copie de sauvegarde : des étapes, pas des tâches à part.
    await expect(page.locator('#todo-list')).not.toContainText('Taux servi 2026');
    await expect(page.locator('#todo-list')).not.toContainText('vérifiez vos paramètres fiscaux');
    await todo.getByRole('button', { name: 'Ouvrir la clôture' }).click();

    // --- La feuille de clôture (rituel), sur l'Accueil ---
    let sheet = page.getByRole('dialog', { name: "Clôture de l'année 2026" });
    await expect(sheet).toBeVisible();
    const steps = sheet.getByRole('list', { name: 'Étapes de la clôture 2026' });
    await expect(steps.getByRole('heading', { level: 4 })).toHaveText([
      '1. Vérifier les soldes au 31 décembre',
      '2. Enregistrer les intérêts 2026',
      '3. Relevés annuels des placements',
      '4. Restitution du capital de vos parents',
      '5. Votre année 2026',
      '6. Préparer la déclaration des revenus 2026',
      '7. Paramètres fiscaux 2027',
      '8. Garder une archive sur cet appareil',
      "9. Clôturer l'année 2026",
    ]);
    // Fraîcheur compte par compte : le LEP n'a pas été vérifié depuis le 31 décembre.
    await expect(step(page, 'balances')).toContainText(/LEP\s*dernier solde constaté le/);
    await expect(step(page, 'balances')).toContainText(/Livret A\s*vérifié le 31 décembre 2026/);
    await expect(step(page, 'restitution')).toContainText(
      /Elle était prévue le 1er janvier\s: rendez l'argent \(9\s500\s€\)/,
    );
    await expect(step(page, 'restitution')).toContainText(
      /y compris les \d+\s€ produits par le capital de vos parents/,
    );

    // --- Relevés : valeur déjà reportée au 31/12, taux servi confirmé (à l'enregistrement) ---
    await step(page, 'statements').getByRole('button', { name: 'Taux inchangé' }).click();

    // --- Déclaration : coche à la main ---
    await step(page, 'tax-return').getByRole('checkbox', { name: "C'est noté" }).click();
    await expect(step(page, 'tax-return')).toContainText(/^Fait\s: /);

    // --- Paramètres fiscaux de la nouvelle année : confirmés ---
    await step(page, 'fiscal-params').getByRole('button', { name: "C'est à jour" }).click();
    await expect(step(page, 'fiscal-params')).toContainText(/^Fait\s: /);

    // --- Archive : JSON (réimportable) et CSV pour Excel ---
    const [json] = await Promise.all([
      page.waitForEvent('download'),
      step(page, 'archive').getByRole('button', { name: 'Télécharger' }).first().click(),
    ]);
    expect(json.suggestedFilename()).toBe('pecule-archive-2026.json');
    const data = JSON.parse(await readFile((await json.path())!, 'utf-8'));
    expect(data.accounts.length).toBe(5);
    expect(data.config.geminiApiKey).toBeUndefined();
    const [csv] = await Promise.all([
      page.waitForEvent('download'),
      step(page, 'archive').getByRole('button', { name: 'Télécharger' }).last().click(),
    ]);
    expect(csv.suggestedFilename()).toBe('pecule-2026-mouvements-et-soldes.csv');
    const text = await readFile((await csv.path())!, 'utf-8');
    expect(text.charCodeAt(0)).toBe(0xfeff);
    expect(text).toContain('Mouvements 2026');
    expect(text).toContain('Soldes au 31/12/2026');
    expect(text).toContain('Compte;Type;Établissement;Votre part (€);Part des parents (€);Total (€)');
    await expect(step(page, 'archive')).toContainText(/^Fait\s: /);

    // --- Un seul « Enregistrer » : intérêts confirmés un par un et taux servi ---
    // Un montant seulement proposé n'est pas enregistré : l'étape reste à faire.
    await expect(step(page, 'interest')).toContainText(/^À faire\s: /);
    const right = step(page, 'interest').getByRole('checkbox', { name: /^C'est juste, / });
    expect(await right.count()).toBeGreaterThan(0);
    for (const box of await right.all()) await box.check();
    await sheet.getByRole('button', { name: 'Enregistrer mes saisies' }).click();
    // La feuille reste ouverte, sur la même étape ; les étapes faites se replient, et le message dit ce qui est enregistré.
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText(/Intérêts de \d+ comptes et taux servi de 1 compte enregistrés/);
    // Confirmer des intérêts ne vérifie pas le solde : l'étape 1 garde le compte jamais relu.
    await expect(step(page, 'balances')).toContainText(/^À faire\s: /);
    await expect(step(page, 'statements')).toContainText(/^Fait\s: /);
    await expect(step(page, 'interest')).toContainText(/^Fait\s: /);
    await sheet.getByRole('button', { name: 'Fermer' }).click();
    await expect(sheet).toBeHidden();

    // --- « Votre année » s'ouvre depuis la clôture (Analyses › Évolution) ---
    await (await closingTodo(page)).getByRole('button', { name: 'Ouvrir la clôture' }).click();
    await expect(step(page, 'statements')).toContainText(/^Fait\s: /);
    await expect(step(page, 'interest')).toContainText(/^Fait\s: /);
    // Écran lent à charger : la fermeture de la feuille a fini de remonter l'historique quand il arrive.
    await page.route('**/assets/*.js', async route => {
      await new Promise(r => setTimeout(r, 300));
      await route.continue();
    });
    await step(page, 'review').getByRole('button', { name: 'Voir votre année 2026' }).click();
    await expect(page).toHaveTitle('Analyses · Évolution · Pécule');
    const review = page.getByRole('dialog', { name: 'Votre année 2026' });
    await expect(review).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(review).toBeHidden();
    const card = page.getByRole('region', { name: "Clôture de l'année 2026" });
    await expect(card).toContainText(/[67] étapes sur 9 faites/);

    // --- Clôturer : étapes en suspens, donc confirmation ---
    await card.getByRole('button', { name: 'Ouvrir la clôture' }).click();
    sheet = page.getByRole('dialog', { name: "Clôture de l'année 2026" });
    await step(page, 'close').getByRole('button', { name: 'Clôturer 2026' }).click();
    const confirm = page.getByRole('dialog', { name: "Clôturer l'année 2026 ?" });
    await expect(confirm).toContainText(
      /Il reste (\d+ étapes|une étape)\s:\s*•[\s\S]*Restitution du capital de vos parents/,
    );
    await confirm.getByRole('button', { name: 'Clôturer 2026' }).click();
    await expect(sheet).toContainText('Année clôturée : plus de rappel de clôture.');
    await expect(step(page, 'close')).toContainText(/Année clôturée le 10 janvier/);
    await sheet.getByRole('button', { name: 'Fermer' }).click();
    await expect(card).toContainText('Année clôturée : plus de rappel de clôture.');

    // --- Accueil : la tâche a disparu ---
    await goTo(page, 'Accueil', isMobile);
    await expect(page.getByRole('heading', { name: 'Accueil', level: 2 })).toBeAttached();
    await expect(page.getByText(/^Clôture de l'année 2026/)).toHaveCount(0);

    expect(errors).toEqual([]);
  });

  test("après la restitution, les textes passent en solo sans rien changer d'autre", async ({ page, isMobile }) => {
    await openDemo(page);
    const hero = page.getByRole('region', { name: 'Votre épargne' });
    await expect(hero).toContainText('Votre part, hors capital de vos parents');

    await goTo(page, 'Part parentale', isMobile);
    await page.getByRole('button', { name: "J'ai rendu l'argent : enregistrer la restitution" }).click();
    await page.getByLabel('Date du retrait réel').fill('2027-01-01');
    await page.getByRole('button', { name: 'Confirmer la restitution' }).click();
    await expect(page.getByRole('heading', { name: /^Restitution effectuée le 1er janvier 2027/ })).toBeVisible();

    // Accueil : plus de mention des parents.
    await goTo(page, 'Accueil', isMobile);
    await expect(hero).toContainText('Le total de vos comptes');
    await expect(hero).not.toContainText('parents');

    // Mes comptes (ordinateur) : plus de colonne « Parents ».
    if (!isMobile) {
      await goTo(page, 'Mes comptes', isMobile);
      await expect(page.locator('thead th').filter({ hasText: /^Parents$/ })).toHaveCount(0);
    }

    // Clôture : l'étape de la restitution est faite, la suite s'écrit en solo.
    await goTo(page, 'Historique', isMobile);
    await page
      .getByRole('region', { name: "Clôture de l'année 2026" })
      .getByRole('button', { name: 'Ouvrir la clôture' })
      .click();
    await expect(step(page, 'restitution')).toContainText(/^Fait\s: /);
    await expect(step(page, 'restitution')).toContainText(/9\s500\s€ rendus le 1er janvier\. Vous continuez en solo\./);
  });
});
