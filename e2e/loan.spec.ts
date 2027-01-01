// Prêt étudiant, de bout en bout : garder l'argent des parents, le réserver au prêt, noter les
// mensualités, retrouver la carte après rechargement (faux Drive), puis retirer et annuler.
// Montants inventés.
import { test, expect } from './fixtures';
import { LATEST_VERSION } from '../src/changelog';
import { DEMO_DATA } from '../src/dev/demoData';
import { installFakeDrive } from './fakeDrive';
import { goTo } from './nav';

test('argent gardé, réservé au prêt, carte du Pilotage, puis retrait annulable', async ({ page, isMobile }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.setFixedTime(new Date('2026-12-30T10:00:00'));
  await page.addInitScript(v => {
    try {
      localStorage.setItem('last_seen_version', v);
    } catch {
      /* ignoré */
    }
  }, LATEST_VERSION);
  const drive = await installFakeDrive(page, DEMO_DATA);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Accueil', level: 2 })).toBeAttached({ timeout: 20_000 });

  await goTo(page, 'Part parentale', isMobile);
  await page.getByRole('button', { name: 'Garder cet argent' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Garder cet argent' }).click();
  await page.getByRole('button', { name: 'Le réserver à mon prêt étudiant' }).click();

  const sheet = page.getByRole('dialog', { name: 'Votre prêt étudiant' });
  await expect(sheet.getByLabel('Réservé au prêt (€)')).toHaveValue(/^9\s?500$/);
  await sheet.getByLabel('Mensualité (€)').fill('512,34');
  await sheet.getByLabel('Prochain prélèvement').fill('2027-01-31');
  await sheet.getByLabel('Mensualités restantes').fill('20');
  await sheet.getByLabel('Dont payées par vos parents').fill('2');
  await expect(sheet.getByText(/^10\s246,80\s€ à prélever, jusqu'au 31 août 2028\.$/)).toBeVisible();
  await sheet.getByRole('button', { name: 'Ajouter le prêt' }).click();

  const card = page.getByTestId('loan');
  await expect(card).toContainText(/20 mensualités, la dernière le 31 août 2028/);
  await expect(card).toContainText(/Vous prenez le relais en mars 2027\./);
  await expect(card).toContainText(
    /Vos 18 mensualités font 9\s222,12\s€\s: la réserve couvre tout, et il restera 277,88\s€\./,
  );
  // Rien ne déborde sur le téléphone.
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(0);

  await card.getByRole('button', { name: 'Modifier' }).click();
  await page.getByRole('dialog', { name: 'Modifier le prêt' }).getByRole('button', { name: 'Retirer' }).click();
  await expect(card).toHaveCount(0);
  // Le message le plus récent est le dernier ; ceux d'avant s'annulent aussi.
  await expect(page.getByText('Prêt retiré')).toBeVisible();
  await page.getByRole('button', { name: 'Annuler', exact: true }).last().click();
  await expect(card).toContainText(/20 mensualités/);

  // Enregistré dans le fichier, et retrouvé après rechargement.
  await expect
    .poll(() => (drive.content as { loan?: unknown }).loan, { timeout: 20_000 })
    .toEqual({ monthly: 512.34, nextOn: '2027-01-31', count: 20, parents: 2, reserve: 9500 });
  await page.reload();
  await expect(card).toContainText(/Vous prenez le relais en mars 2027\./, { timeout: 20_000 });
  expect(errors).toEqual([]);
});

test('mensualité à votre charge : avec la paie ou avec la réserve, partout la même réponse', async ({
  page,
  isMobile,
}) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.setFixedTime(new Date('2026-12-30T10:00:00'));
  await page.addInitScript(v => {
    try {
      localStorage.setItem('last_seen_version', v);
    } catch {
      /* ignoré */
    }
  }, LATEST_VERSION);
  const drive = await installFakeDrive(page, {
    ...DEMO_DATA,
    loan: { monthly: 310.45, nextOn: '2027-01-05', count: 6, reserve: 2000 },
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Accueil', level: 2 })).toBeAttached({ timeout: 20_000 });

  await goTo(page, 'Pilotage', isMobile);
  const card = page.getByTestId('loan');
  const fixed = page.getByRole('button', { name: /^Virements fixes/ });
  await fixed.click();
  const inPlan = page.getByText(/310,45\s€ de prêt étudiant ce mois-ci, prélevés sur le compte courant/);
  await expect(inPlan).toBeVisible();
  await card.getByRole('button', { name: 'Avec la réserve' }).click();
  await expect(card).toContainText(/Avant le 5 janvier, virez 310,45\s€ de votre réserve vers votre compte courant\./);
  await expect(inPlan).toHaveCount(0);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(0);

  await expect
    .poll(() => (drive.content as { loan?: { fromReserve?: string[] } }).loan?.fromReserve, { timeout: 20_000 })
    .toEqual(['2027-01']);
  await page.reload();
  await expect(card).toContainText(/Avant le 5 janvier, virez 310,45\s€/, { timeout: 20_000 });
  expect(errors).toEqual([]);
});

test('tableau d’amortissement lu (démo), puis « Et si… » : rembourser d’avance ou garder placé', async ({
  page,
  isMobile,
}) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.setFixedTime(new Date('2026-12-30T10:00:00'));
  await page.addInitScript(v => {
    try {
      localStorage.setItem('last_seen_version', v);
    } catch {
      /* ignoré */
    }
  }, LATEST_VERSION);
  await page.goto('/?demo=1');
  await expect(page.getByRole('heading', { name: 'Accueil', level: 2 })).toBeAttached({ timeout: 20_000 });

  await goTo(page, 'Pilotage', isMobile);
  await page.getByRole('button', { name: 'Suivre un prêt étudiant' }).click();
  await page.getByRole('button', { name: "Lire le tableau d'amortissement" }).click();
  const reader = page.getByRole('dialog', { name: "Lire le tableau d'amortissement" });
  await reader
    .getByTestId('capture-file')
    .setInputFiles({ name: 'tableau.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await reader.getByRole('button', { name: 'Lire le document' }).click();

  // La fiche est remplie, relue, puis enregistrée : 4 des 24 mensualités sont passées.
  const sheet = page.getByRole('dialog', { name: 'Votre prêt étudiant' });
  await expect(sheet.getByText(/Fiche remplie d'après le document/)).toBeVisible();
  await expect(sheet.getByLabel('Mensualité (€)')).toHaveValue('256,14');
  await expect(sheet.getByLabel('Prochain prélèvement')).toHaveValue('2027-01-05');
  await expect(sheet.getByLabel('Mensualités restantes')).toHaveValue('20');
  await expect(sheet.getByText(/^Assurance et frais\s: environ 3\s€ par mois\.$/)).toBeVisible();
  await sheet.getByRole('button', { name: 'Ajouter le prêt' }).click();
  await expect(page.getByTestId('loan')).toContainText(/20 mensualités, la dernière le 5 août 2028/);

  await goTo(page, 'Et si…', isMobile);
  await page.getByRole('button', { name: 'Rembourser le prêt', exact: true }).click();
  await page.getByLabel("Montant remboursé d'avance").fill('1000');
  await expect(
    page.getByText(/^1\s000\s€ remboursés dans un mois\s: dernière mensualité en avril 2028 au lieu d'août 2028\.$/),
  ).toBeVisible();
  await expect(page.getByText(/^Une fois le prêt fini, vous auriez .* qu'en gardant cet argent placé/)).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});
