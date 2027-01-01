// Le vrai chemin de synchronisation, sans le mode démo, contre un faux Drive (e2e/fakeDrive.ts) :
// les écrans qui décident du sort des données (Réessayer, conflit, sauvegarde locale, hors
// ligne, session expirée) sont affichés et leurs choix vérifiés côté « Drive ».
// Après un chargement, l'app peut écrire d'elle-même (point mensuel de l'historique) : les
// vérifications portent donc sur ce qui est écrit (montant du LDDS), pas sur le nombre d'écritures.
import { test, expect, type Page } from './fixtures';
import { DEMO_DATA } from '../src/dev/demoData';
import { installFakeDrive, addLddsDeposit, lddsOf, withLdds, FILE_ID } from './fakeDrive';

const home = (page: Page) => page.getByRole('heading', { name: 'Accueil', level: 2 });
// La sauvegarde automatique part ~2 s après une saisie.
const SAVE_WAIT_MS = 3_500;
const lddsWritten = (writes: unknown[]) => writes.map(lddsOf);
// Drive répond de nouveau. L'app réessaie aussi toute seule (au bout de 5 s) : si elle passe la première, le bouton
// n'est déjà plus là. Ce qui compte, la saisie arrivée sur Drive, est vérifié après chaque appel.
const retryNow = (page: Page) =>
  page
    .getByRole('button', { name: 'Réessayer' })
    .first()
    .click({ timeout: 5000 })
    .catch(() => undefined);

test.describe('Synchronisation avec Drive (faux Drive)', () => {
  test('lecture en échec (503) : message, « Réessayer » recharge, jamais un document vide écrit', async ({ page }) => {
    const drive = await installFakeDrive(page);
    drive.failStatus = 503;
    await page.goto('/');
    const alert = page.getByRole('alert').filter({ has: page.getByRole('button', { name: 'Réessayer' }) });
    await expect(alert).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1_000);
    expect(drive.writes).toEqual([]); // rien tant que le chargement n'a pas réussi
    // Aucun écran à 0 € : on dit que les données ne sont pas là.
    await expect(page.getByText('Vos données ne sont pas affichées')).toBeVisible();
    await expect(home(page)).toHaveCount(0);

    drive.failStatus = 0;
    await alert.getByRole('button', { name: 'Réessayer' }).click();
    await expect(alert).toBeHidden();
    await expect(home(page)).toBeAttached();
    await page.waitForTimeout(SAVE_WAIT_MS);
    // Ce qui part ensuite, ce sont les données de Drive (point mensuel éventuel), jamais un fichier vidé.
    for (const w of drive.writes)
      expect((w as { accounts: unknown[] }).accounts).toHaveLength(DEMO_DATA.accounts.length);
    expect(lddsOf(drive.content)).toBe(3000);
  });

  test('une saisie part sur Drive, avec contrôle de révision', async ({ page }) => {
    const drive = await installFakeDrive(page);
    await page.goto('/');
    await expect(home(page)).toBeAttached({ timeout: 20_000 });
    await addLddsDeposit(page, 100);
    await expect.poll(() => lddsOf(drive.content), { timeout: 15_000 }).toBe(3100);
  });

  test('autre appareil entre-temps : rien n’est écrasé ; « Garder la version de cet appareil » réécrit la mienne', async ({
    page,
  }) => {
    const drive = await installFakeDrive(page);
    await page.goto('/');
    await expect(home(page)).toBeAttached({ timeout: 20_000 });
    await page.waitForTimeout(SAVE_WAIT_MS);
    drive.remoteWrite(withLdds(5000)); // l'autre appareil
    await addLddsDeposit(page, 100);

    const dialog = page.getByRole('dialog', { name: 'Vos données ont changé sur un autre appareil' });
    await expect(dialog).toBeVisible({ timeout: 15_000 });
    expect(lddsOf(drive.content)).toBe(5000);
    expect(lddsWritten(drive.writes)).not.toContain(3100);

    await dialog.getByRole('button', { name: 'Garder la version de cet appareil' }).click();
    await dialog
      .getByLabel('Confirmer votre choix')
      .getByRole('button', { name: 'Garder la version de cet appareil' })
      .click();
    await expect(dialog).toBeHidden();
    await expect.poll(() => lddsOf(drive.content), { timeout: 15_000 }).toBe(3100);
  });

  test('autre appareil entre-temps : « Garder la version de Drive » l’affiche, ma saisie n’est jamais écrite', async ({
    page,
  }) => {
    const drive = await installFakeDrive(page);
    await page.goto('/');
    await expect(home(page)).toBeAttached({ timeout: 20_000 });
    await page.waitForTimeout(SAVE_WAIT_MS);
    drive.remoteWrite(withLdds(5000));
    await addLddsDeposit(page, 100);

    const dialog = page.getByRole('dialog', { name: 'Vos données ont changé sur un autre appareil' });
    await expect(dialog).toBeVisible({ timeout: 15_000 });
    await dialog.getByRole('button', { name: 'Garder la version de Drive' }).click();
    await dialog
      .getByLabel('Confirmer votre choix')
      .getByRole('button', { name: 'Garder la version de Drive' })
      .click();
    await expect(dialog).toBeHidden();
    await page.waitForTimeout(SAVE_WAIT_MS);
    expect(lddsWritten(drive.writes)).not.toContain(3100);
    expect(lddsOf(drive.content)).toBe(5000);

    // Un doigt ne survole rien : la souris du robot, restée sur le message du bas, l'empêcherait de partir.
    await page.mouse.move(0, 0);
    // La saisie suivante part de la version de Drive (5 000 €), avec contrôle.
    await addLddsDeposit(page, 1);
    await expect.poll(() => lddsOf(drive.content), { timeout: 15_000 }).toBe(5001);
  });

  test.describe('sauvegarde locale jamais envoyée, trouvée au démarrage', () => {
    const pending = JSON.stringify({ savedAt: '2026-10-18T20:00:00.000Z', fileId: FILE_ID, data: withLdds(3999) });

    test('« Restaurer cette sauvegarde » la remet à l’écran puis l’envoie', async ({ page }) => {
      const drive = await installFakeDrive(page, DEMO_DATA, { localStorage: { suivi_epargne_pending: pending } });
      await page.goto('/');
      const restore = page.getByRole('button', { name: 'Restaurer cette sauvegarde' });
      await expect(restore).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(SAVE_WAIT_MS);
      expect(lddsWritten(drive.writes)).not.toContain(3999); // rien sans le choix de l'utilisateur
      await restore.click();
      await expect(restore).toBeHidden();
      await expect.poll(() => lddsOf(drive.content), { timeout: 15_000 }).toBe(3999);
      // « Annuler » remet les données d'avant, et Drive suit.
      await page.getByRole('button', { name: 'Annuler' }).last().click();
      await expect.poll(() => lddsOf(drive.content), { timeout: 15_000 }).toBe(3000);
    });

    test('« Ignorer » la garde de côté sans rien envoyer', async ({ page }) => {
      const drive = await installFakeDrive(page, DEMO_DATA, { localStorage: { suivi_epargne_pending: pending } });
      await page.goto('/');
      const banner = page.getByRole('status').filter({ hasText: 'ne sont jamais arrivées sur Drive' });
      await expect(banner).toBeVisible({ timeout: 20_000 });
      await expect(banner).toContainText(/LDDS\s: 3\s999\s€ dans cette sauvegarde, 3\s000\s€ à l'écran/);
      await banner.getByRole('button', { name: 'Ignorer' }).click();
      await expect(banner).toBeHidden();
      await page.waitForTimeout(SAVE_WAIT_MS);
      expect(lddsWritten(drive.writes)).not.toContain(3999);
      expect(lddsOf(drive.content)).toBe(3000);
      expect(await page.evaluate(() => localStorage.getItem('suivi_epargne_pending'))).toBeNull();
      expect(await page.evaluate(() => localStorage.getItem('suivi_epargne_set_aside'))).not.toBeNull();
    });
  });

  test('hors ligne : la saisie reste sur l’appareil, puis part au retour du réseau', async ({ page, context }) => {
    const drive = await installFakeDrive(page);
    await page.goto('/');
    await expect(home(page)).toBeAttached({ timeout: 20_000 });
    // Fenêtre de saisie ouverte avant la coupure (sans service worker, son code ne se
    // chargerait plus hors ligne).
    await page.getByRole('button', { name: 'Ajouter un mouvement' }).click();
    const dialog = page.getByRole('dialog', { name: 'Ajouter un mouvement' });
    await expect(dialog).toBeVisible();
    await context.setOffline(true);
    await dialog.getByLabel('Compte').selectOption({ label: 'LDDS' });
    await dialog.getByLabel('Montant').fill('100');
    await dialog.getByRole('button', { name: 'Ajouter', exact: true }).click();
    await expect(dialog).toBeHidden();
    // Indicateur de synchronisation (barre latérale sur ordinateur, en-tête sur mobile).
    await expect(page.getByText('Hors ligne', { exact: true }).filter({ visible: true }).first()).toBeVisible({
      timeout: 15_000,
    });
    await page.waitForTimeout(SAVE_WAIT_MS);
    expect(lddsWritten(drive.writes)).not.toContain(3100);

    await context.setOffline(false);
    await expect.poll(() => lddsOf(drive.content), { timeout: 20_000 }).toBe(3100);
  });

  test('25 000 mouvements, hors ligne : la saisie survit à la fermeture de l’app (lot 1.13)', async ({ page }) => {
    const big = withLdds(3000);
    const livret = big.accounts[0];
    const movements = Array.from({ length: 25_000 }, (_, i) => ({
      id: `gros-${i}`,
      date: `20${10 + (i % 15)}-${String((i % 12) + 1).padStart(2, '0')}-15`,
      amount: 1,
      type: 'IN' as const,
      label: 'Virement mensuel vers le livret',
    }));
    const drive = await installFakeDrive(page, {
      ...big,
      accounts: [{ ...livret, movements }, ...big.accounts.slice(1)],
    });
    await page.goto('/');
    await expect(home(page)).toBeAttached({ timeout: 40_000 });
    // La copie hors ligne ne tient pas dans localStorage : elle est rangée ailleurs, un renvoi reste.
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('pecule_offline_copy')?.slice(0, 5)), { timeout: 20_000 })
      .toBe('idb1:');
    drive.unreachable = true;
    await addLddsDeposit(page, 100);
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('suivi_epargne_backup')?.slice(0, 5)), { timeout: 20_000 })
      .toBe('idb1:');
    await expect(page.getByText(/n'est pas encore protégée/)).toHaveCount(0);

    await page.reload(); // l'app est fermée puis rouverte, Drive toujours injoignable
    const restore = page.getByRole('button', { name: 'Restaurer cette sauvegarde' });
    await expect(restore).toBeVisible({ timeout: 40_000 });
    drive.unreachable = false;
    await retryNow(page);
    await expect(page.getByText(/Hors ligne/).filter({ visible: true })).toHaveCount(0, { timeout: 30_000 });
    await restore.click();
    await expect.poll(() => lddsOf(drive.content), { timeout: 30_000 }).toBe(3100);
  });

  test('mémoire du navigateur pleine, hors ligne : l’app dit de la laisser ouverte, puis tout part (lot 1.13)', async ({
    page,
  }) => {
    const drive = await installFakeDrive(page);
    await page.goto('/');
    await expect(home(page)).toBeAttached({ timeout: 20_000 });
    await page.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('plein', 'QuotaExceededError');
      };
      IDBObjectStore.prototype.put = () => {
        throw new DOMException('plein', 'QuotaExceededError');
      };
    });
    drive.unreachable = true;
    await addLddsDeposit(page, 100);
    const warning = page.getByRole('alert').filter({ hasText: 'Laissez Pécule ouvert' });
    await expect(warning).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/restent sur cet appareil/).filter({ visible: true })).toHaveCount(0);
    drive.unreachable = false;
    await retryNow(page);
    await expect.poll(() => lddsOf(drive.content), { timeout: 20_000 }).toBe(3100);
    await expect(warning).toHaveCount(0);
  });

  test('autre compte Google sur le même téléphone : la saisie du premier ne lui est pas proposée (lot 1.13)', async ({
    page,
  }) => {
    const drive = await installFakeDrive(page);
    await page.goto('/');
    await expect(home(page)).toBeAttached({ timeout: 20_000 });
    await page.waitForTimeout(SAVE_WAIT_MS); // point mensuel éventuel, envoyé normalement
    drive.unreachable = true;
    await addLddsDeposit(page, 100);
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('suivi_epargne_backup') !== null), { timeout: 20_000 })
      .toBe(true);
    // Le second compte n'a aucun fichier Pécule : un premier démarrage, pas « fichier introuvable ».
    Object.assign(drive, { unreachable: false, account: '900800700', fileMissing: true, fileId: 'fichier-second' });
    await page.evaluate(() => localStorage.removeItem('pecule_offline_copy')); // oubliée à chaque connexion
    await page.reload();
    await expect.poll(() => drive.created.length, { timeout: 20_000 }).toBe(1);
    expect(lddsOf(drive.created[0])).toBeUndefined();
    await expect(page.getByRole('button', { name: 'Restaurer cette sauvegarde' })).toHaveCount(0);
    expect(
      await page.evaluate(
        () => localStorage.getItem('suivi_epargne_backup') ?? localStorage.getItem('suivi_epargne_held'),
      ),
    ).not.toBeNull();
  });

  test('réseau coupé pendant un envoi arrivé sur Drive : pas de faux conflit, la saisie suivante part', async ({
    page,
  }) => {
    const drive = await installFakeDrive(page);
    await page.goto('/');
    await expect(home(page)).toBeAttached({ timeout: 20_000 });
    await page.waitForTimeout(SAVE_WAIT_MS); // point mensuel éventuel, envoyé normalement
    // Le prochain envoi arrive sur Drive, mais sa réponse se perd.
    let lost = false;
    await page.route(/^https:\/\/www\.googleapis\.com\/upload\/drive\/v3\/files\//, route => {
      const req = route.request();
      if (lost || req.method() !== 'PATCH' || !req.url().includes(FILE_ID)) return route.fallback();
      lost = true;
      const content: unknown = JSON.parse(req.postData() ?? 'null');
      drive.writes.push(content);
      drive.remoteWrite(content);
      return route.abort('internetdisconnected');
    });
    await addLddsDeposit(page, 100);
    await expect.poll(() => lost, { timeout: 15_000 }).toBe(true);
    expect(lddsOf(drive.content)).toBe(3100);
    await addLddsDeposit(page, 50);
    await expect.poll(() => lddsOf(drive.content), { timeout: 20_000 }).toBe(3150);
    await expect(page.getByRole('dialog', { name: 'Vos données ont changé sur un autre appareil' })).toHaveCount(0);
  });

  test('session expirée : bandeau « Se reconnecter », plus aucune écriture, saisie gardée', async ({
    page,
    isMobile,
  }) => {
    const drive = await installFakeDrive(page);
    await page.goto('/');
    await expect(home(page)).toBeAttached({ timeout: 20_000 });
    await page.waitForTimeout(SAVE_WAIT_MS);
    drive.sessionRevoked = true;
    await addLddsDeposit(page, 100);
    const alert = page.getByRole('alert').filter({ hasText: 'Votre session Google a expiré' });
    await expect(alert).toBeVisible({ timeout: 15_000 });
    await expect(alert.getByRole('button', { name: 'Se reconnecter' })).toBeVisible();
    // L'indicateur de synchronisation le dit aussi (pas de « Sur Drive à … » en vert).
    const indicator = isMobile ? page.getByRole('banner') : page.locator('aside');
    await expect(indicator.getByText(isMobile ? 'Reconnexion' : 'Reconnexion requise', { exact: true })).toBeVisible();
    await expect(indicator.getByText(/Sur Drive à|Synchronisé/)).toHaveCount(0);
    await page.waitForTimeout(SAVE_WAIT_MS);
    expect(lddsWritten(drive.writes)).not.toContain(3100);
    // La saisie reste sur l'appareil (copie locale), prête à partir après reconnexion.
    expect(await page.evaluate(() => localStorage.getItem('suivi_epargne_backup'))).not.toBeNull();
  });

  test('fichier Drive disparu : rien n’est créé, un choix est proposé, la copie de l’appareil recrée le fichier', async ({
    page,
  }) => {
    const drive = await installFakeDrive(page);
    await page.goto('/');
    await expect(home(page)).toBeAttached({ timeout: 20_000 });
    // La copie hors ligne de l'appareil est écrite après le chargement.
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('pecule_offline_copy')), { timeout: 15_000 })
      .not.toBeNull();
    await page.waitForTimeout(SAVE_WAIT_MS);
    const offlineBefore = await page.evaluate(() => localStorage.getItem('pecule_offline_copy'));

    const writesBefore = drive.writes.length; // écritures de la première ouverture (avant la disparition)
    drive.fileMissing = true; // mis à la corbeille depuis Drive
    await page.reload();
    const dialog = page.getByRole('dialog', { name: 'Votre fichier Pécule est introuvable sur Drive' });
    await expect(dialog).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1_000);
    expect(drive.created).toEqual([]); // jamais de fichier vide créé
    expect(drive.writes.slice(writesBefore)).toEqual([]); // rien d'écrit depuis la disparition
    expect(await page.evaluate(() => localStorage.getItem('pecule_offline_copy'))).toBe(offlineBefore); // copie intacte

    // « Chercher à nouveau » répond dans la fenêtre, qui reste ouverte ; une panne n'est pas une réponse.
    await dialog.getByRole('button', { name: 'Chercher à nouveau le fichier' }).click();
    await expect(dialog.getByText('Le fichier est toujours introuvable.')).toBeVisible();
    drive.failStatus = 503;
    await dialog.getByRole('button', { name: 'Chercher à nouveau le fichier' }).click();
    await expect(dialog.getByText(/Drive n'a pas pu être consulté/)).toBeVisible({ timeout: 20_000 });
    drive.failStatus = 0;

    await dialog.getByRole('button', { name: /Restaurer la copie de cet appareil/ }).click();
    await expect(dialog).toBeHidden({ timeout: 15_000 });
    await expect(home(page)).toBeAttached();
    expect(drive.created).toHaveLength(1);
    expect((drive.created[0] as { accounts: unknown[] }).accounts).toHaveLength(DEMO_DATA.accounts.length);
    expect(lddsOf(drive.content)).toBe(3000);
  });

  for (const [state, title] of [
    ['illisible', 'Votre fichier Pécule est illisible sur Drive'],
    ['disparu', 'Votre fichier Pécule est introuvable sur Drive'],
  ] as const) {
    test(`fichier Drive ${state} : une copie mensuelle le remplace, et elle est toujours là après rechargement`, async ({
      page,
    }) => {
      const drive = await installFakeDrive(page);
      drive.backups = [{ id: 'copie-nov', month: '2026-11', content: withLdds(2700) }];
      await page.goto('/');
      await expect(home(page)).toBeAttached({ timeout: 20_000 });
      await expect
        .poll(() => page.evaluate(() => localStorage.getItem('pecule_offline_copy')), { timeout: 15_000 })
        .not.toBeNull();
      await page.waitForTimeout(SAVE_WAIT_MS);
      const writesBefore = drive.writes.length;
      if (state === 'illisible') drive.damaged = true;
      else drive.fileMissing = true;
      await page.reload();
      const dialog = page.getByRole('dialog', { name: title });
      await expect(dialog).toBeVisible({ timeout: 20_000 });
      expect(drive.writes.slice(writesBefore)).toEqual([]);
      await dialog.getByRole('button', { name: /novembre 2026/i }).click();
      await page.getByRole('button', { name: 'Remplacer par la copie de novembre 2026' }).click();
      await expect(dialog).toBeHidden({ timeout: 15_000 });
      await expect(home(page)).toBeAttached();
      expect(lddsOf(drive.content)).toBe(2700);
      expect(drive.created).toHaveLength(state === 'illisible' ? 0 : 1);
      // La saisie suivante part de cette version, avec contrôle de révision.
      await addLddsDeposit(page, 10);
      await expect.poll(() => lddsOf(drive.content), { timeout: 15_000 }).toBe(2710);
      await page.reload();
      await expect(home(page)).toBeAttached({ timeout: 20_000 });
      await expect(page.getByRole('dialog', { name: title })).toHaveCount(0);
      expect(lddsOf(drive.content)).toBe(2710);
    });
  }

  test('fichier Drive disparu : « Repartir de zéro » demande une confirmation', async ({ page }) => {
    const drive = await installFakeDrive(page);
    await page.goto('/');
    await expect(home(page)).toBeAttached({ timeout: 20_000 });
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('pecule_offline_copy')), { timeout: 15_000 })
      .not.toBeNull();
    drive.fileMissing = true;
    await page.reload();
    const dialog = page.getByRole('dialog', { name: 'Votre fichier Pécule est introuvable sur Drive' });
    await expect(dialog).toBeVisible({ timeout: 20_000 });
    await dialog.getByRole('button', { name: 'Repartir de zéro' }).click();
    expect(drive.created).toEqual([]); // pas avant la confirmation
    await dialog.getByRole('button', { name: 'Oui, repartir de zéro' }).click();
    await expect(dialog).toBeHidden({ timeout: 15_000 });
    expect(drive.created).toHaveLength(1);
    expect((drive.created[0] as { accounts: unknown[] }).accounts).toHaveLength(0);
  });

  test("fiche d'un compte ouverte pendant un dépôt fait sur un autre onglet : enregistrer le renommage conserve le dépôt (lot 1.5)", async ({
    page,
    isMobile,
  }) => {
    const drive = await installFakeDrive(page);
    await page.goto('/');
    await expect(home(page)).toBeAttached({ timeout: 20_000 });
    await page.waitForTimeout(SAVE_WAIT_MS);

    if (isMobile)
      await page
        .getByRole('navigation', { name: 'Navigation principale' })
        .getByRole('button', { name: 'Comptes', exact: true })
        .click();
    else await page.locator('aside').getByRole('button', { name: 'Comptes', exact: true }).click();
    await page.getByRole('button', { name: 'Actions pour LDDS', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Modifier' }).click();
    await page.getByLabel('Nom du compte').fill('LDDS renommé');

    // Un autre onglet enregistre un dépôt de 50 € sur le LDDS (3 000 € → 3 050 €) pendant que la fiche est ouverte.
    const offlineBefore = await page.evaluate(() => localStorage.getItem('pecule_offline_copy'));
    const nextDoc = withLdds(3050);
    const ldds = nextDoc.accounts.find(a => a.id === 'demo-ldds')!;
    ldds.movements.push({
      id: 'dep-autre-onglet',
      date: '2026-11-05',
      amount: 50,
      label: 'Dépôt autre onglet',
      type: 'IN',
    });
    drive.remoteWrite(nextDoc);

    // Retour au premier plan après la pause de vérification : l'onglet recharge Drive en silence.
    await page.evaluate(() => {
      const orig = Date.now;
      Date.now = () => orig() + 65_000;
      window.dispatchEvent(new Event('focus'));
    });
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('pecule_offline_copy')), { timeout: 10_000 })
      .not.toBe(offlineBefore);

    // Enregistrer la fiche (seul le nom a changé) conserve les 3 050 € et le dépôt.
    await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect
      .poll(
        () => {
          const acc = (
            drive.content as {
              accounts?: { id: string; name: string; totalAmount: number; movements: { label: string }[] }[];
            }
          )?.accounts?.find(a => a.id === 'demo-ldds');
          return acc
            ? {
                name: acc.name,
                total: acc.totalAmount,
                hasCorrection: acc.movements.some(m => m.label.startsWith('Correction de solde')),
              }
            : null;
        },
        { timeout: 15_000 },
      )
      .toEqual({ name: 'LDDS renommé', total: 3050, hasCorrection: false });
  });
});
