// Images de la page de présentation, du README et des liens partagés : `npm run dev` dans une fenêtre, puis
// `npm run captures`. Données de la démo et horloge figée : les images ne changent que si l'app change.
// Chrome installé, comme les tests de bout en bout.
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';

const [url = 'http://localhost:5173', now = '2026-10-27T10:00:00'] = process.argv.slice(2);
const dir = 'public/presentation';
const shot = name => ({ path: `${dir}/${name}.jpg`, type: 'jpeg', quality: 82 });

const browser = await chromium.launch({ channel: 'chrome' });
const phone = await browser.newPage({
  viewport: { width: 412, height: 839 },
  deviceScaleFactor: 2.625,
  isMobile: true,
  hasTouch: true,
  locale: 'fr-FR',
  timezoneId: 'Europe/Paris',
  colorScheme: 'light',
  reducedMotion: 'reduce',
  serviceWorkers: 'block',
});
await phone.clock.setFixedTime(new Date(now));

/** Ouvre un écran de la démo, police chargée et animations finies. */
const open = async view => {
  await phone.goto(`${url}/?demo=1&view=${view}`);
  await phone.getByRole('main').getByRole('heading').first().waitFor();
  await phone.evaluate('document.fonts.ready.then(() => true)');
  await phone.waitForTimeout(800);
};

await open('dashboard');
await phone.getByRole('button', { name: "C'est noté" }).click();
await phone.waitForTimeout(600);
await phone.screenshot(shot('accueil'));
await open('pilot');
await phone.screenshot(shot('ma-paie'));
await open('journal');
await phone.getByRole('button', { name: /J'ai besoin d'argent/ }).click();
const sheet = phone.getByRole('dialog');
await sheet
  .getByLabel(/Montant|Combien/)
  .first()
  .fill('20000');
await sheet
  .getByRole('button', { name: /Voir où|Continuer|Où le prendre/ })
  .first()
  .click();
await phone.waitForTimeout(600);
await phone.screenshot(shot('besoin'));

// Image des liens partagés (1280 × 640) : le logo, la phrase et deux écrans.
const data = (path, type) => `data:${type};base64,${readFileSync(path).toString('base64')}`;
const card = await browser.newPage({ viewport: { width: 1280, height: 640 } });
await card.setContent(`<style>
  @font-face { font-family: G; src: url('${data('public/fonts/google-sans-flex-latin-wght.woff2', 'font/woff2')}'); font-weight: 100 1000 }
  body { margin: 0; width: 1280px; height: 640px; background: #14532d; color: #fff; font-family: G; position: relative; overflow: hidden }
  div { position: absolute; left: 80px; width: 600px }
  .name { top: 142px; display: flex; gap: 20px; align-items: center; font-size: 62px; font-weight: 500 }
  .name img { width: 76px; border-radius: 18px } .line { top: 258px; font-size: 52px; line-height: 1.14; font-weight: 500 }
  .more { top: 400px; font-size: 27px; line-height: 1.35; color: #cce7ce; width: 560px }
  .p { position: absolute; width: 252px; border: 7px solid #0b2e19; border-radius: 30px; box-shadow: 0 12px 32px #0006 }
</style><div class="name"><img src="${data('public/pwa-192x192.png', 'image/png')}">Pécule</div>
<div class="line">Faites pousser votre épargne.</div>
<div class="more">Une app personnelle, faite pour les règles françaises. Vos données restent dans un fichier, sur votre Google Drive.</div>
<img class="p" style="left:704px;top:96px" src="${data(`${dir}/accueil.jpg`, 'image/jpeg')}">
<img class="p" style="left:966px;top:36px" src="${data(`${dir}/ma-paie.jpg`, 'image/jpeg')}">`);
await card.evaluate('document.fonts.ready.then(() => true)');
await card.waitForTimeout(300);
await card.screenshot(shot('apercu'));
await browser.close();
