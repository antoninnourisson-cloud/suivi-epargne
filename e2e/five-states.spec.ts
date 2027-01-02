// Les cinq états de chaque écran (lot 3.8) : attente, vide, erreur, nominal et extrêmes, au téléphone.
// Captures : PECULE_SHOTS=<dossier>.
import { test, expect, type Page } from './fixtures';
import { LATEST_VERSION } from '../src/changelog';
import { emptyData } from '../src/lib/schema';
import { DEMO_DATA } from '../src/dev/demoData';
import { installFakeDrive } from './fakeDrive';

/** Écran (`?view=`, `&tab=`), son fichier, la forme de son attente, et ce qui dit qu'il est vide. */
const SCREENS: { view: string; file: string; wait: 'figure' | 'list' | 'form'; empty?: RegExp }[] = [
  { view: 'dashboard', file: 'Dashboard', wait: 'figure' },
  { view: 'update', file: 'AccountUpdate', wait: 'list', empty: /Ajoutez d'abord un compte/ },
  { view: 'accounts', file: 'AccountsView', wait: 'list', empty: /Ajoutez votre premier compte/ },
  { view: 'journal', file: 'Journal', wait: 'list' },
  { view: 'parental', file: 'ParentalShare', wait: 'figure' },
  { view: 'pilot', file: 'AssistantPilot', wait: 'figure' },
  { view: 'subscriptions', file: 'Subscriptions', wait: 'list' },
  { view: 'payslips', file: 'Payslips', wait: 'list', empty: /Aucune fiche de paie/ },
  { view: 'wishes', file: 'Wishes', wait: 'list' },
  { view: 'history', file: 'History', wait: 'figure', empty: /se construit au fil des mois/ },
  { view: 'yield', file: 'Yield', wait: 'figure' },
  { view: 'simulator', file: 'Simulator', wait: 'form', empty: /Aucun compte/ },
  { view: 'agenda', file: 'agendaQuickAdd', wait: 'list' },
  { view: 'donations', file: 'Donations', wait: 'list' },
  { view: 'taxes&tab=calendar', file: 'FiscalCalendar', wait: 'list' },
  { view: 'settings', file: 'Settings', wait: 'form' },
];
/** La démonstration, avec un nom de 150 caractères partout où l'on en écrit un, et des montants à sept chiffres. */
const long = (s: string) => `${s} ${'très très long intitulé recopié de la banque '.repeat(4)}`.slice(0, 150);
const BIG = 1_234_567.89;
const EXTREME: typeof DEMO_DATA = {
  ...DEMO_DATA,
  accounts: DEMO_DATA.accounts.map(a => ({
    ...a,
    name: long(a.name),
    institution: long(a.institution),
    totalAmount: BIG + a.parentalCapital,
    ownedAmount: BIG,
    movements: a.movements.map(m => ({ ...m, label: long(m.label), amount: BIG })),
  })),
  expenses: DEMO_DATA.expenses.map(e => ({ ...e, name: long(e.name) })),
  subscriptions: (DEMO_DATA.subscriptions ?? []).map(x => ({ ...x, name: long(x.name), amount: BIG })),
  donations: (DEMO_DATA.donations ?? []).map(x => ({ ...x, organization: long(x.organization), amount: BIG })),
  wishes: (DEMO_DATA.wishes ?? []).map(w => ({ ...w, name: long(w.name), price: BIG })),
};
const fileOf = (name: string) => new RegExp(`/${name}-[\\w-]+\\.js$`);

test.describe('les cinq états de chaque écran', () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(120_000); // seize écrans dans un même parcours
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(v => {
      try {
        localStorage.setItem('last_seen_version', v);
      } catch {
        /* ignoré */
      }
    }, LATEST_VERSION);
  });
  const shot = async (page: Page, state: string, view: string) => {
    const dir = process.env.PECULE_SHOTS;
    if (dir) await page.screenshot({ path: `${dir}/${state}-${view.replace(/\W/g, '-')}.png` });
  };
  const waiting = (page: Page) => page.locator('[data-skeleton]');
  const problem = (page: Page) => page.getByRole('heading', { name: /n'a pas pu s'afficher|Pas de réseau/ });
  const ready = async (page: Page, view: string) => {
    await expect(page.locator('main :is(h2, h3)').first(), view).toBeVisible({ timeout: 20_000 });
    await expect(waiting(page), view).toHaveCount(0);
    await expect(problem(page), view).toHaveCount(0);
  };
  /** Premier envoi fini : ouvert puis rechargé aussitôt, chaque écran porterait le bandeau des saisies non envoyées. */
  const settled = async (page: Page) => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: /^Synchronisation : .*Drive à/ })).toBeVisible({ timeout: 20_000 });
  };
  /** Ce qui sort de l'écran, ou de sa propre case et s'écrit sur la voisine. */
  const faults = (page: Page) =>
    page.evaluate(() => {
      const main = document.querySelector('main');
      const wide = [document.documentElement, main].some(el => el && el.scrollWidth > el.clientWidth);
      const spilled = new Set<string>();
      const texts = document.createTreeWalker(main ?? document.body, NodeFilter.SHOW_TEXT);
      for (let n = texts.nextNode(); n; n = texts.nextNode()) {
        const text = n.textContent?.trim();
        if (!text || n.parentElement?.closest('.sr-only, svg, [hidden]')) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        const right = range.getBoundingClientRect().right;
        for (let box = n.parentElement, up = 0; box && box !== main && up < 4; box = box.parentElement, up++) {
          if (box.clientWidth > 1 && right > box.getBoundingClientRect().right + 1) spilled.add(text.slice(0, 60));
          if (getComputedStyle(box).overflowX !== 'visible') break;
        }
      }
      return [...(wide ? ['écran trop large'] : []), ...[...spilled].map(text => `déborde : ${text}`)];
    });

  test('attente : la forme de l’écran qui arrive, puis l’écran, sans décalage', async ({ page }) => {
    await page.addInitScript(() => {
      type Shift = PerformanceEntry & { value: number; sources: { node: Node | null }[] };
      const w = window as Window & { __shift?: number; __moved?: string[] };
      w.__shift = 0;
      w.__moved = [];
      new PerformanceObserver(list => {
        for (const e of list.getEntries() as Shift[]) {
          w.__shift = (w.__shift ?? 0) + e.value;
          for (const s of e.sources) w.__moved?.push((s.node?.textContent ?? '').trim().slice(0, 40));
        }
      }).observe({ type: 'layout-shift', buffered: true });
    });
    for (const { view, file, wait } of SCREENS) {
      let release = () => {};
      const held = new Promise<void>(r => (release = r));
      await page.route(fileOf(file), async route => {
        await held;
        await route.continue();
      });
      await page.goto(`/?demo=1&view=${view}`, { waitUntil: 'commit' });
      await expect(waiting(page), view).toHaveAttribute('data-skeleton', wait, { timeout: 20_000 });
      await shot(page, 'attente', view);
      release();
      await ready(page, view);
      const [shift, moved] = await page.evaluate(() => {
        const w = window as Window & { __shift?: number; __moved?: string[] };
        return [w.__shift ?? 0, w.__moved ?? []] as const;
      });
      expect.soft(shift, `${view}, ce qui a bougé : ${moved.join(' | ')}`).toBeLessThan(0.02);
      await page.unroute(fileOf(file));
    }
  });

  test('la police est demandée avec la page, une seule fois : le texte ne se recale pas', async ({ page }) => {
    await page.goto('/?demo=1');
    await ready(page, 'dashboard');
    const fonts = await page.evaluate(() =>
      (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
        .filter(r => r.name.includes('latin-wght-normal'))
        .map(r => r.initiatorType),
    );
    expect(fonts).toEqual(['link']);
  });

  test('erreur : hors réseau, chaque écran le dit, et « Réessayer » l’ouvre', async ({ page, context }) => {
    for (const { view, file } of SCREENS) {
      await page.route(fileOf(file), route => route.abort());
      await page.addInitScript(() => Object.defineProperty(navigator, 'onLine', { get: () => false }));
      await page.goto(`/?demo=1&view=${view}`);
      await expect(problem(page), view).toBeVisible({ timeout: 20_000 });
      await shot(page, 'erreur', view);
      await page.unroute(fileOf(file));
      // Celui de l'écran ; le bandeau « Hors ligne », au-dessus, a le sien.
      await page.locator('main').getByRole('button', { name: 'Réessayer' }).last().click();
      await ready(page, view);
    }
    expect(context.pages()).toHaveLength(1);
  });

  test('vide : rien ne plante, et l’écran dit quoi faire', async ({ page }) => {
    await installFakeDrive(page, emptyData());
    await settled(page);
    for (const { view, empty } of SCREENS) {
      await page.goto(`/?view=${view}`);
      await ready(page, view);
      if (empty) await expect(page.locator('main').getByText(empty).first(), view).toBeVisible();
      expect.soft(await faults(page), view).toEqual([]);
      await shot(page, 'vide', view);
    }
  });

  test('nominal : chaque écran s’ouvre avec ses données', async ({ page }) => {
    for (const { view } of SCREENS) {
      await page.goto(`/?demo=1&view=${view}`);
      await ready(page, view);
      expect.soft(await faults(page), view).toEqual([]);
      await shot(page, 'nominal', view);
    }
  });

  test('extrêmes : noms de 150 caractères et montants à sept chiffres tiennent sur 320 px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await installFakeDrive(page, EXTREME);
    await settled(page);
    for (const { view } of SCREENS) {
      await page.goto(`/?view=${view}`);
      await ready(page, view);
      expect.soft(await faults(page), view).toEqual([]);
      await shot(page, 'extremes', view);
    }
  });

  test('Actualiser : la barre d’enregistrement reste au-dessus de la zone de gestes (AUDIT-UI-24)', async ({
    page,
  }) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: 24, bottomMax: 24 } });
    await page.goto('/?demo=1&view=update');
    await page.getByRole('button', { name: 'Solde de LEP inchangé' }).click({ timeout: 20_000 });
    const bar = page.locator('[data-save-bar]');
    const nav = page.getByRole('navigation', { name: 'Navigation principale' });
    await expect(bar).toBeVisible();
    await expect(page.getByRole('button', { name: /enregistrer/i })).toHaveCount(1);
    const [b, n] = [await bar.boundingBox(), await nav.boundingBox()];
    expect(n?.height).toBeGreaterThanOrEqual(104);
    expect((b?.y ?? 0) + (b?.height ?? 0)).toBeLessThanOrEqual(n?.y ?? 0);
  });
});
