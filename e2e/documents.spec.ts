// Relevés et documents (démo) : ce que Pécule remarque dans un relevé, capture des soldes
// partagée qui remplit Actualiser, facture qui remplit un abonnement, mouvements vers un tableur.
import { test, expect, type Page } from './fixtures';
import { goTo } from './nav';
import { LATEST_VERSION } from '../src/changelog';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(v => {
    try {
      localStorage.setItem('last_seen_version', v);
    } catch {
      /* ignoré */
    }
  }, LATEST_VERSION);
});
// Image d'un pixel : la lecture est fictive en démo.
const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const shareImage = async (page: Page) => {
  await page.goto('/presentation.html');
  await page.evaluate(async b64 => {
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const cache = await caches.open('pecule-partage');
    await cache.put(
      new URL('partage/fichier', location.href).href,
      new Response(bytes, {
        headers: { 'Content-Type': 'image/png', 'X-Pecule-Nom': 'capture.png', 'X-Pecule-Recu': String(Date.now()) },
      }),
    );
  }, PIXEL);
};

test.describe('Relevés et documents (démo)', () => {
  test('relevé : abonnement oublié suivi, frais ajoutés, puis la paie préremplie', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-11-05T10:00:00'));
    await page.goto('/?demo=1&view=update');
    await page.getByRole('button', { name: 'Lire un relevé' }).click({ timeout: 20_000 });
    const dialog = page.getByRole('dialog', { name: 'Lire un relevé' });
    const line = (day: string, amount: string, name: string) =>
      `<STMTTRN><DTPOSTED>${day}<TRNAMT>${amount}<FITID>${name}<NAME>${name}</STMTTRN>`;
    const ofx = `<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>EUR<BANKACCTFROM><ACCTID>0001234567<ACCTTYPE>CHECKING</BANKACCTFROM><BANKTRANLIST>
${line('20261103', '-29.90', 'PRLV SALLE DE SPORT')}${line('20261103', '-45.00', 'COTISATION CARTE VISA')}${line('20261104', '4321.00', 'VIR SALAIRE NOVEMBRE')}
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
    await dialog
      .getByTestId('statement-file')
      .setInputFiles({ name: 'releve.ofx', mimeType: 'application/x-ofx', buffer: Buffer.from(ofx) });
    const found = dialog.getByTestId('statement-insights');
    await found.getByRole('button', { name: /Suivre cet abonnement/ }).click();
    await found.getByRole('button', { name: /Ajouter au total de 2026/ }).click();
    await expect(found.getByText(/Total noté en 2026\s: 45/)).toBeVisible();
    await found.getByRole('button', { name: /Noter ma paie ensuite/ }).click();
    await dialog.getByRole('button', { name: /oter la paie/ }).click();
    // Le rituel commence par le bilan du mois qui s'achève, à la date de la paie du relevé.
    const pay = page.getByRole('dialog', { name: "J'ai reçu ma paie" });
    await expect(pay.getByLabel('Paie reçue le')).toHaveValue('2026-11-04', { timeout: 20_000 });
    if (await pay.getByRole('heading', { name: /^Bilan/ }).count())
      await pay.getByRole('button', { name: 'Continuer' }).click();
    await expect(pay.getByLabel('Montant reçu')).toHaveValue(/^4\s?321$/);
  });

  test('relevé sans rien à importer : ce qui est appliqué reste, avec le total des frais', async ({
    page,
    isMobile,
  }) => {
    await page.clock.setFixedTime(new Date('2026-11-05T10:00:00'));
    await page.goto('/?demo=1&view=update');
    await page.getByRole('button', { name: 'Lire un relevé' }).click({ timeout: 20_000 });
    const dialog = page.getByRole('dialog', { name: 'Lire un relevé' });
    await dialog.getByTestId('statement-file').setInputFiles({
      name: 'releve.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(
        'Date;Libellé;Montant\n03/11/2026;PRLV SALLE DE SPORT;-29,90\n03/11/2026;COTISATION CARTE VISA;-45,00\n',
      ),
    });
    const found = dialog.getByTestId('statement-insights');
    await found.getByRole('button', { name: /Suivre cet abonnement\s: Salle de sport/ }).click();
    await found.getByRole('button', { name: /Ajouter au total de 2026/ }).click();
    await dialog.getByRole('button', { name: 'Fermer' }).last().click();
    await goTo(page, 'Abonnements', isMobile);
    await expect(page.getByRole('button', { name: 'Modifier Salle de sport' })).toBeVisible();
    await expect(page.getByText(/Votre banque vous a pris/)).toContainText('45 €');
  });

  test('capture des soldes partagée : Actualiser se remplit, à valider', async ({ page }) => {
    await shareImage(page);
    await page.goto('/?demo=1&partage=1');
    await page.getByRole('button', { name: /Soldes de mes comptes/ }).click({ timeout: 20_000 });
    const sheet = page.getByRole('dialog', { name: 'Soldes de mes comptes' });
    await expect(sheet.getByAltText('Aperçu de ce qui sera envoyé')).toBeVisible();
    await sheet.getByLabel('Couper le haut').fill('20');
    await sheet.getByRole('button', { name: "Lire l'image" }).click();
    await expect(page.getByRole('heading', { name: 'Actualiser les soldes', level: 2 })).toBeVisible();
    await expect(page.getByText(/Pas reconnu\s: Carte cadeau/)).toBeVisible();
    await expect(page.getByText(/1 compte modifié \(saisie restaurée\)/)).toBeVisible();
    await page.getByRole('button', { name: 'Tout enregistrer' }).first().click();
    await expect(page.getByRole('button', { name: /^Livret A/ })).toContainText('15 350');
  });

  test('facture : l abonnement se remplit, puis s ajoute', async ({ page }) => {
    await page.goto('/?demo=1&view=subscriptions');
    await page.getByRole('button', { name: 'Remplir avec une facture' }).click({ timeout: 20_000 });
    const sheet = page.getByRole('dialog', { name: 'Lire une facture' });
    // La feuille touche le bas de l'écran, même ouverte depuis une colonne espacée.
    await expect
      .poll(async () => {
        const b = (await sheet.boundingBox())!;
        return Math.round(b.y + b.height);
      })
      .toBeGreaterThanOrEqual(page.viewportSize()!.height - 1);
    await sheet
      .getByTestId('capture-file')
      .setInputFiles({ name: 'facture.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
    await sheet.getByRole('button', { name: 'Lire le document' }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByLabel("Nom de l'abonnement")).toHaveValue('Internet Démo');
    await expect(page.getByLabel('Montant', { exact: true })).toHaveValue('29,99');
    await page.getByRole('button', { name: "Ajouter l'abonnement" }).click();
    await expect(page.getByRole('button', { name: 'Modifier Internet Démo' })).toBeVisible();
  });

  test('mouvements : un fichier pour le tableur', async ({ page }) => {
    await page.goto('/?demo=1&view=journal');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Vers un tableur' }).click({ timeout: 20_000 });
    expect((await download).suggestedFilename()).toMatch(/^pecule-mouvements-\d{4}-\d{2}-\d{2}\.csv$/);
  });
});
