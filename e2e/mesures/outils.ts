// Outils des mesures au navigateur : plus long blocage de l'écran, processeur ralenti, étalon.
import type { CDPSession, Page } from '@playwright/test';

declare global {
  interface Window {
    __blocs: number[];
  }
}
export const watch = (page: Page) =>
  page.addInitScript(() => {
    window.__blocs = [];
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) window.__blocs.push(Math.round(e.duration));
    }).observe({ type: 'longtask', buffered: true });
  });
/** Plus long blocage de l'écran pendant un geste, et ce qui le suit. */
export const longestBlock = async (page: Page, act: () => Promise<unknown>, settle: number): Promise<number> => {
  await page.evaluate(() => void (window.__blocs = []));
  await act();
  await page.waitForTimeout(settle);
  return page.evaluate(() => Math.max(0, ...window.__blocs));
};
/** Étalon : un travail fixe, au même moment. S'il double d'un tour à l'autre, l'ordinateur est occupé. */
export const witness = (page: Page) =>
  page.evaluate(() => {
    const doc = Array.from({ length: 20_000 }, (_, i) => ({ id: String(i), date: '2026-01-01', amount: i / 7 }));
    const start = performance.now();
    JSON.parse(JSON.stringify(doc));
    return Math.round(performance.now() - start);
  });

/** Processeur ralenti quatre fois : l'ordre de grandeur d'un téléphone moyen. */
export const slowDown = async (page: Page): Promise<CDPSession> => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  return cdp;
};
