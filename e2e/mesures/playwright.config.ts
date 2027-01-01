// Mesures à la demande : le nom du fichier (.mesure.ts) les tient hors des parcours ordinaires.
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import base from '../../playwright.config';

const cwd = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig({
  ...base,
  // L'enregistreur de Playwright photographie chaque écran : il fausserait les durées et la mémoire.
  use: { ...base.use, trace: 'off', screenshot: 'off', video: 'off' },
  testDir: '.',
  testMatch: /\.mesure\.ts$/,
  workers: 1,
  retries: 0,
  reporter: 'line',
  projects: base.projects?.filter(p => p.name === 'mobile'),
  webServer: [base.webServer ?? []].flat().map(server => ({ ...server, cwd })),
});
