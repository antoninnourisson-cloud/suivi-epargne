// Répétition générale de la restitution du capital des parents (prévue vers le 1er janvier
// 2027), en mode démo, par la vraie interface : planifier, enregistrer, vérifier les soldes
// écran par écran, le passage en mode solo et le relevé, puis annuler (par le toast, puis
// depuis l'écran, avec confirmation et « Rétablir ») et vérifier que tout est revenu.
import { test, expect, e2eNow, type Page } from './fixtures';
import { readFile } from 'node:fs/promises';
import { LATEST_VERSION } from '../src/changelog';
import { DEMO_DATA } from '../src/dev/demoData';
import { installFakeDrive } from './fakeDrive';
import { goTo } from './nav';

// Données de démo (src/dev/demoData.ts) : les deux comptes qui ont une part parentale.
const WITH_PARENTS = ['Livret A', 'LEP'];
const ALL = ['Livret A', 'LEP', 'LDDS', 'Assurance vie', 'Compte courant'];
const SCREENS = [
  'Accueil',
  'Actualiser les soldes',
  'Mes comptes',
  'Virements',
  'Journal',
  'Pilotage',
  'Abonnements',
  'Fiches de paie',
  'Dons et impôts',
  'Rendement',
  'Historique',
  'Agenda',
  'Paramètres',
];

/** L'app s'ouvre le jour du retrait : une date future serait refusée. */
const openDemo = async (page: Page, day: string) => {
  await page.clock.setFixedTime(new Date(`${day}T10:00:00`));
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

/** « 8 200,00 € » → 8200 */
const euros = (text: string | null) => {
  const n = Number((text || '').replace(/[^\d,-]/g, '').replace(',', '.'));
  if (!Number.isFinite(n)) throw new Error(`montant illisible : ${text}`);
  return n;
};

type Figures = Record<string, { owned: number; parental: number }>;

/** Part propre et part des parents de chaque compte, lues dans « Mes comptes ». */
const readAccounts = async (page: Page, isMobile: boolean): Promise<Figures> => {
  await goTo(page, 'Mes comptes', isMobile);
  const out: Figures = {};
  for (const name of ALL) {
    const row = page
      .locator('tbody > tr')
      .filter({ has: page.getByRole('button', { name: `${name} : voir les mouvements`, exact: true }) });
    await expect(row).toHaveCount(1);
    const owned = euros(await row.locator('td').nth(1).locator('div').first().textContent());
    let parental: number;
    if (isMobile) {
      // Téléphone : la part des parents est dans la fiche dépliée.
      const toggle = page.getByRole('button', { name: `${name} : voir les mouvements`, exact: true });
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      const tag = row.locator('xpath=following-sibling::tr[1]').getByText(/^Parents\s: /);
      parental = (await tag.count()) ? euros(await tag.textContent()) : 0;
      await toggle.click();
    } else {
      // Mode solo : plus de colonne « Parents » (textes et colonnes selon les données).
      const column = await page
        .locator('thead th')
        .filter({ hasText: /^Parents$/ })
        .count();
      parental = column ? euros(await row.locator('td').nth(2).textContent()) : 0;
    }
    out[name] = { owned, parental };
  }
  return out;
};

/** Champ « Part des parents » de l'écran Actualiser, pour un compte (déplié). */
const parentalFieldInUpdate = async (page: Page, isMobile: boolean, name: string) => {
  await goTo(page, 'Actualiser les soldes', isMobile);
  const toggle = page.locator('li > h3 > button').filter({ hasText: name }).first();
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await expect(page.getByRole('textbox', { name: `Votre part sur ${name}` })).toBeVisible();
  return page.getByRole('textbox', { name: `Part des parents sur ${name}` });
};

const recordRestitution = async (page: Page, date: string) => {
  await page.getByRole('button', { name: "J'ai rendu l'argent : enregistrer la restitution" }).click();
  await page.getByLabel('Date du retrait réel').fill(date);
  await page.getByRole('button', { name: 'Confirmer la restitution' }).click();
};

test.describe('Répétition générale de la restitution', () => {
  // Le lendemain du 1er janvier, puis quinze jours plus tard : 2027 a alors commencé à rapporter.
  for (const [day, dayText, years] of [
    ['2027-01-02', '2 janvier 2027', '2026'],
    ['2027-01-16', '16 janvier 2027', '2026\\s: .*2027'],
  ] as const)
    test(`le ${dayText} : planifier, enregistrer, vérifier le mode solo et le relevé, puis annuler`, async ({
      page,
      isMobile,
    }) => {
      // Parcours d'une quarantaine de secondes à lui seul : la limite commune d'une minute ne laisse
      // pas de marge sur un ordinateur occupé.
      test.setTimeout(120_000);
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await openDemo(page, day);

      // --- Avant : les soldes de référence ---
      const before = await readAccounts(page, isMobile);
      for (const name of WITH_PARENTS) expect(before[name].parental, name).toBeGreaterThan(0);
      const totalParents = Object.values(before).reduce((s, a) => s + a.parental, 0);
      await expect(await parentalFieldInUpdate(page, isMobile, 'Livret A')).toBeVisible();

      // --- Planifier ---
      await goTo(page, 'Part parentale', isMobile);
      await expect(page.getByRole('heading', { name: 'Restitution du capital' })).toBeVisible();
      const plannedDate = page.getByLabel('Date de retrait prévue');
      await expect(plannedDate).toHaveValue('2027-01-01'); // déjà planifiée dans la démo
      await page.getByRole('button', { name: 'Retirer les rappels' }).click();
      await expect(page.getByText(/^Rappels prévus/)).toHaveCount(0);
      await page.getByRole('button', { name: 'Planifier (rappels)' }).click();
      await expect(
        page.getByText("Retrait prévu le 1er janvier 2027 : enregistrez-le une fois l'argent rendu."),
      ).toBeVisible();
      await expect(page.getByText(/^Toute l'année 2026 d'intérêts est acquise/)).toBeVisible();

      // Le tableau « À rendre » annonce exactement la part des parents de chaque compte.
      const planTable = page.locator('table').filter({ hasText: 'À rendre' });
      for (const name of WITH_PARENTS) {
        const row = planTable.locator('tbody tr').filter({ has: page.getByRole('cell', { name, exact: true }) });
        expect(euros(await row.locator('td').nth(1).textContent()), name).toBe(before[name].parental);
      }
      const totalRow = planTable
        .locator('tbody tr')
        .filter({ has: page.getByRole('cell', { name: 'Total', exact: true }) });
      expect(euros(await totalRow.locator('td').nth(1).textContent())).toBe(totalParents);

      // Date du retrait effacée ou pas encore arrivée : la raison est écrite, et rien ne peut partir.
      await page.getByRole('button', { name: "J'ai rendu l'argent : enregistrer la restitution" }).click();
      const confirm = page.getByRole('button', { name: 'Confirmer la restitution' });
      for (const [value, why] of [
        ['', 'Indiquez le jour du retrait.'],
        ['2027-06-30', "Ce jour n'est pas encore arrivé"],
      ]) {
        await page.getByLabel('Date du retrait réel').fill(value);
        await expect(page.getByRole('alert').filter({ hasText: why })).toBeVisible();
        await expect(confirm).toBeDisabled();
      }
      await confirm.locator('xpath=..').getByRole('button', { name: 'Annuler', exact: true }).click();

      // --- 1er passage : enregistrer puis annuler aussitôt par le toast ---
      await recordRestitution(page, day);
      const toast = page.getByRole('status').filter({ hasText: 'Restitution enregistrée' });
      await expect(toast).toContainText(/Restitution enregistrée\s: 9\s500\s€/);
      await toast.getByRole('button', { name: 'Annuler' }).click();
      await expect(page.getByRole('heading', { name: 'Restitution du capital' })).toBeVisible();
      expect(await readAccounts(page, isMobile)).toEqual(before);

      // --- 2e passage : enregistrer pour de bon ---
      await goTo(page, 'Part parentale', isMobile);
      await recordRestitution(page, day);
      const doneTitle = page.getByRole('heading', { name: `Restitution effectuée le ${dayText}` });
      await expect(doneTitle).toBeVisible();
      await expect(page.getByText(/rendus à vos parents\. Votre part n'a pas bougé\./)).toContainText(/^9\s500\s€/);
      await expect(page.getByText(/^Intérêts de leur capital qu'ils vous ont offerts/)).toHaveText(
        new RegExp(`\\s: ${years}`),
      );
      // Plus de part parentale : les cartes « Votre part / Capital de vos parents » disparaissent.
      await expect(page.getByText('Capital de vos parents')).toHaveCount(0);

      // Relevé CSV
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Exporter le relevé (CSV)' }).click(),
      ]);
      expect(download.suggestedFilename()).toBe(`restitution-parents-${day}.csv`);
      // Format d'Excel en français (lib/csv) : BOM UTF-8, « ; », virgule décimale.
      const csv = await readFile((await download.path())!, 'utf-8');
      const csvEuros = (n: number) => n.toFixed(2).replace('.', ',');
      expect(csv.charCodeAt(0)).toBe(0xfeff);
      expect(csv).toContain(`Relevé de restitution du capital de vos parents;${day}`);
      for (const name of WITH_PARENTS) expect(csv).toContain(`${name};${csvEuros(before[name].parental)}`);
      expect(csv).toContain(`Total;${csvEuros(totalParents)}`);
      expect(csv).toMatch(/\r\n2026;\d+,\d\d\r\n/);

      // Soldes : part des parents à 0 partout, part propre inchangée.
      const after = await readAccounts(page, isMobile);
      for (const name of ALL) {
        expect(after[name].parental, name).toBe(0);
        expect(after[name].owned, name).toBe(before[name].owned);
      }
      // Mode solo : plus de champ « Part des parents » dans Actualiser.
      await expect(await parentalFieldInUpdate(page, isMobile, 'Livret A')).toHaveCount(0);
      // Évolution : un seul chiffre, le vôtre, et aucune « perte » de l'argent rendu.
      await goTo(page, 'Historique', isMobile);
      await expect(page.getByText('Votre patrimoine', { exact: true }).first()).toBeVisible();
      await expect(page.getByText('Total actuel', { exact: true })).toHaveCount(0);
      const own = page.getByText(/^Votre part depuis /).locator('xpath=following-sibling::*[1]');
      await expect(own).toHaveText(/^\+/);
      // Journal : chaque compte porte sa sortie, comptée une seule fois.
      await goTo(page, 'Journal', isMobile);
      const lines = await page.getByRole('listitem').filter({ hasText: 'Restitution' }).allTextContents();
      expect(lines).toHaveLength(WITH_PARENTS.length);
      expect(lines.reduce((s, l) => s + euros(l.match(/−([\d\s]+(?:,\d+)?)\s?€/)?.[1] ?? 'absent'), 0)).toBe(
        totalParents,
      );

      // Mode solo : chaque écran fonctionne sans part parentale.
      for (const label of SCREENS) {
        await goTo(page, label, isMobile);
        await expect(page.getByText("Cet écran n'a pas pu s'afficher")).toHaveCount(0);
      }
      // L'écran Part parentale reste accessible (relevé).
      await goTo(page, 'Part parentale', isMobile);
      await expect(page.getByRole('heading', { name: /^Restitution effectuée/ })).toBeVisible();

      // --- Annulation depuis l'écran : toujours confirmée, puis rétablissable ---
      const confirmUndo = page.getByRole('dialog', { name: 'Annuler la restitution ?' });
      const undoneToast = page
        .getByRole('status')
        .filter({ hasText: 'Restitution annulée : la part de vos parents est rétablie' });
      await page.getByRole('button', { name: 'Annuler la restitution' }).click();
      await expect(confirmUndo).toContainText(
        /9\s500\s€ de capital de vos parents seront remis sur 2 comptes, et le relevé du .* sera effacé/,
      );
      // « Garder la restitution » ne change rien.
      await confirmUndo.getByRole('button', { name: 'Garder la restitution' }).click();
      await expect(confirmUndo).toHaveCount(0);
      await expect(page.getByRole('heading', { name: /^Restitution effectuée/ })).toBeVisible();
      // Confirmée puis rétablie depuis le toast : la restitution revient à l'identique.
      await page.getByRole('button', { name: 'Annuler la restitution' }).click();
      await confirmUndo.getByRole('button', { name: 'Remettre leur capital' }).click();
      await expect(page.getByRole('heading', { name: 'Restitution du capital' })).toBeVisible();
      await undoneToast.last().getByRole('button', { name: 'Rétablir' }).click();
      await expect(doneTitle).toBeVisible();
      expect(await readAccounts(page, isMobile)).toEqual(after);
      // Puis annulée pour de bon.
      await goTo(page, 'Part parentale', isMobile);
      await page.getByRole('button', { name: 'Annuler la restitution' }).click();
      await confirmUndo.getByRole('button', { name: 'Remettre leur capital' }).click();
      await expect(undoneToast.last()).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Restitution du capital' })).toBeVisible();
      await expect(page.getByText(/^Retrait prévu le 1er janvier 2027/)).toBeVisible();
      expect(await readAccounts(page, isMobile)).toEqual(before);
      await expect(await parentalFieldInUpdate(page, isMobile, 'Livret A')).toBeVisible();

      expect(errors).toEqual([]);
    });
});

test('argent gardé : la part des parents devient la vôtre, sans bouger à la banque ; annulable tout de suite et plus tard', async ({
  page,
  isMobile,
}) => {
  await openDemo(page, '2026-12-30');
  const before = await readAccounts(page, isMobile);
  const keep = async () => {
    await goTo(page, 'Part parentale', isMobile);
    await page.getByRole('button', { name: 'Garder cet argent' }).click();
    const dialog = page.getByRole('dialog', { name: /Garder les 9\s500\s€ de vos parents/ });
    await dialog.getByRole('button', { name: 'Garder cet argent' }).click();
    await expect(page.getByRole('heading', { name: 'À vous depuis le 30 décembre 2026' })).toBeVisible();
  };
  await keep();
  await page
    .getByRole('status')
    .filter({ hasText: 'sont maintenant à vous' })
    .getByRole('button', { name: 'Annuler' })
    .click();
  await expect(page.getByRole('button', { name: 'Garder cet argent' })).toBeVisible();
  expect(await readAccounts(page, isMobile)).toEqual(before);

  await keep();
  const after = await readAccounts(page, isMobile);
  for (const name of ALL)
    expect(after[name], name).toEqual({
      owned: Math.round((before[name].owned + before[name].parental) * 100) / 100,
      parental: 0,
    });
  await goTo(page, 'Agenda', isMobile);
  await expect(page.getByText('Restitution du capital de vos parents')).toHaveCount(0);
  await goTo(page, 'Journal', isMobile);
  await expect(page.getByRole('listitem').filter({ hasText: 'Argent de vos parents, gardé' })).toHaveCount(
    WITH_PARENTS.length,
  );

  await goTo(page, 'Part parentale', isMobile);
  await page.getByRole('button', { name: 'Remettre la part de vos parents' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remettre leur part' }).click();
  await expect(page.getByRole('button', { name: 'Garder cet argent' })).toBeVisible();
  expect(await readAccounts(page, isMobile)).toEqual(before);
});

test('première ouverture après la restitution : une page à lire, une seule fois', async ({ page }) => {
  const doneOn = new Date(e2eNow().getTime() - 86_400_000).toLocaleDateString('sv');
  const solo = {
    ...DEMO_DATA,
    accounts: DEMO_DATA.accounts.map(a => ({ ...a, totalAmount: a.ownedAmount, parentalCapital: 0 })),
    parentalRestitution: {
      plannedDate: doneOn,
      done: {
        date: doneOn,
        accounts: [{ accountId: 'x', name: 'Livret A', amount: 7000 }],
        interestsOffered: [{ year: 2026, amount: 121.5 }],
      },
    },
  };
  await installFakeDrive(page, solo);
  await page.goto('/');
  const welcome = page.getByRole('dialog', { name: 'Cette épargne est entièrement la vôtre' });
  await expect(welcome).toBeVisible({ timeout: 20_000 });
  await expect(welcome).toContainText(/vous avez rendu 7\s000\s€ à vos parents/);
  await welcome.getByRole('button', { name: "C'est parti" }).click();
  await expect(welcome).toBeHidden();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Accueil', level: 2 })).toBeAttached();
  await expect(page.getByRole('region', { name: 'Votre épargne' })).toBeVisible();
  await expect(welcome).toHaveCount(0);
});
