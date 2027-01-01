// ================================================
// FILE: vite.config.ts
// ================================================
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';
import { readFileSync } from 'fs';
import { latestVersionFromChangelog } from './src/lib/changelogVersion.ts';
import { sitemapXml } from './scripts/sitemap.ts';

// Version de l'app servie par `virtual:app-version` (voir src/appVersion.ts). Au build : la
// chaîne seule, lue en tête de src/changelog.ts, pour que l'historique complet ne soit chargé
// qu'avec « Quoi de neuf » et « À propos ». En développement et dans les tests : un simple
// renvoi vers LATEST_VERSION (une nouvelle entrée compte sans redémarrer le serveur). Le build écrit aussi
// le plan du site (sitemap.xml), daté de cette version.
const appVersionPlugin = (): Plugin => {
  const id = 'virtual:app-version';
  const resolvedId = `\0${id}`;
  const changelog = path.resolve(import.meta.dirname, 'src/changelog.ts');
  let isBuild = false;
  return {
    name: 'app-version',
    configResolved(config) {
      isBuild = config.command === 'build';
    },
    resolveId: source => (source === id ? resolvedId : undefined),
    load(source) {
      if (source !== resolvedId) return undefined;
      if (!isBuild) return "export { LATEST_VERSION as APP_VERSION } from '/src/changelog.ts';";
      const version = latestVersionFromChangelog(readFileSync(changelog, 'utf8'));
      if (!version) this.error('Version introuvable en tête de src/changelog.ts');
      return `export const APP_VERSION = ${JSON.stringify(version)};`;
    },
    generateBundle() {
      const version = latestVersionFromChangelog(readFileSync(changelog, 'utf8'));
      if (!version) this.error('Version introuvable en tête de src/changelog.ts');
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemapXml(version) });
    },
  };
};

// Origine du Worker, injectée dans la CSP d'index.html (connect-src). Seule l'origine
// EXACTE est autorisée : ouvrir tout *.workers.dev laisserait un script injecté exfiltrer
// vers n'importe quel Worker tiers. Elle reçoit aussi un `preconnect` : au démarrage, le
// premier appel réseau est souvent la demande de jeton au Worker.
const backendOriginPlugin = (): Plugin => {
  let origin = '';
  let isBuild = false;
  return {
    name: 'backend-origin-csp',
    // config.env = variables VITE_* déjà résolues pour le mode courant (.env.production au
    // build, .env/.env.local en dev), comme les voit le code de l'app.
    configResolved(config) {
      const raw = config.env.VITE_BACKEND_URL || '';
      try {
        origin = raw ? new URL(raw).origin : '';
      } catch {
        origin = '';
      }
      isBuild = config.command === 'build';
    },
    // En production, les connexions au serveur de développement local (ws://localhost)
    // n'ont rien à faire dans la CSP.
    transformIndexHtml: html => {
      const out = html
        .replace('__BACKEND_ORIGIN__', origin)
        .replace(
          '<!--__BACKEND_PRECONNECT__-->',
          origin ? `<link rel="preconnect" href="${origin}" crossorigin />` : '',
        );
      return isBuild ? out.replace(/ ws:\/\/localhost:5173 ws:\/\/127\.0\.0\.1:5173/, '') : out;
    },
  };
};

const ICONS = /[\\/]node_modules[\\/]lucide-react[\\/]/;
const UI_KIT = /[\\/]src[\\/]components[\\/]ui[\\/]/;

export default defineConfig({
  // Base relative : fonctionne à la racine du domaine (pecule-app.com) comme sous un chemin
  // (ancienne adresse github.io/suivi-epargne/), sans configuration
  // supplémentaire ni connaissance du nom du repo au moment du build.
  base: './',
  // Commit du build (7 caractères), fourni par GitHub Actions ; « dev » en local.
  // Déclaration de type : `declare const __BUILD_SHA__: string;` dans src/vite-env.d.ts.
  define: {
    __BUILD_SHA__: JSON.stringify((process.env.GITHUB_SHA || 'dev').slice(0, 7)),
    // Build de production destiné aux tests de bout en bout (playwright.config.ts, dossier
    // dist-e2e, jamais publié) : seul écart avec le build publié, le mode démo (`?demo=1`)
    // y reste disponible. Le build publié vaut `false` : les import() de src/dev/ (données
    // fictives) sont repliés et n'y produisent aucun fichier (src/lib/demoMode.ts). Déclaration : src/vite-env.d.ts.
    __E2E_DEMO__: JSON.stringify(process.env.PECULE_E2E_BUILD === '1'),
  },
  plugins: [
    // Les textes de la page reçoivent leurs espaces insécables en passant par src/jsx. Les tests unitaires
    // gardent le JSX de React : ils comparent des phrases tapées au clavier. src/jsx a ses propres tests, et
    // e2e/typography.spec.ts contrôle l'app construite.
    react({ jsxImportSource: process.env.VITEST ? 'react' : '#pecule' }),
    backendOriginPlugin(),
    appVersionPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      // Réception des notifications push (public/push-sw.js) et des fichiers partagés vers
      // l'app (public/share-sw.js), greffées sur le service worker généré plutôt que de
      // réécrire toute la stratégie de cache à la main.
      workbox: {
        importScripts: ['push-sw.js', 'share-sw.js'],
        // La police est servie avec l'app : précachée pour l'affichage hors ligne. Les icônes
        // de public/ (pwa-*.png, apple-touch-icon.png) sont prises par ce motif : plus de
        // liste includeAssets, qui les faisait figurer deux fois dans le précache.
        globPatterns: ['**/*.{js,css,html,png,woff2}'],
        // Pas précachés (75 Kio de moins à l'installation) :
        // - public/fonts : copie de la police pour les pages statiques (présentation,
        //   confidentialité), identique octet pour octet à celle de l'app ; elles la chargent
        //   en ligne, et se rabattent sur une police système hors ligne ;
        // - le sous-ensemble latin-ext : son unicode-range (index.css) ne le charge que pour
        //   des caractères hors du français ; hors ligne, une police système les affiche.
        globIgnores: ['fonts/**', '**/*latin-ext*', '404.html'],
      },
      // Icônes du manifeste déjà prises par globPatterns : ne pas les ajouter une seconde fois.
      includeManifestIcons: false,
      manifest: {
        name: 'Pécule',
        short_name: 'Pécule',
        description:
          'Faites pousser votre épargne : comptes, paie, intérêts et fiscalité, données sur votre Google Drive',
        // Surfaces Material 3 (src/theme/m3.css) : barre de titre et écran de lancement.
        theme_color: '#ecefe9',
        background_color: '#f8faf4',
        display: 'standalone',
        orientation: 'portrait',
        // vite-plugin-pwa annonce « en » par défaut : l'app est en français.
        lang: 'fr',
        dir: 'ltr',
        // Relatifs, comme le `base` ci-dessus. Pas d'`id` : Chrome prend alors `start_url`
        // résolu, l'identité de l'app installée. Un `id` relatif se résout sur l'origine (pas
        // sur le dossier du manifeste) : mal choisi, Chrome y verrait une autre app.
        scope: './',
        start_url: './',
        // « Partager vers Pécule » (app installée, Android) : un PDF ou une image partagé
        // depuis une autre app arrive en POST sur `partager`, reçu par public/share-sw.js.
        // Types MIME seulement : le filtre d'intention Android, fabriqué depuis cette liste
        // avec le WebAPK, ne connaît pas les extensions (« .pdf » pouvait le faire écarter).
        // Le type annoncé vide ou générique est rattrapé par l'extension dans share-sw.js.
        share_target: {
          action: './partager',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            // Types MIME seulement (le filtre d'intention Android n'en connaît pas d'autres).
            // Relevés OFX et CSV : souvent sans type précis sur Android (octet-stream) ; le
            // service worker les reconnaît à leur extension et refuse le reste (public/share-sw.js).
            files: [
              {
                name: 'fichiers',
                accept: [
                  'application/pdf',
                  'image/png',
                  'image/jpeg',
                  'image/webp',
                  'text/csv',
                  'text/comma-separated-values',
                  'application/x-ofx',
                  'application/vnd.intu.qfx',
                  'application/octet-stream',
                ],
              },
            ],
          },
        },
        // Appui long sur l'icône de l'app -> action directe, sans repasser par la nav.
        // `url` relative au `scope` ci-dessus : `?action=quickadd` ouvre l'ajout rapide
        // (useDeepLinks, src/app/useAppNavigation.ts).
        shortcuts: [
          {
            name: 'Ajouter un mouvement ou une envie',
            short_name: 'Ajouter',
            description: "Enregistrer rapidement un dépôt, un retrait, un virement ou une envie d'achat",
            url: './?action=quickadd',
            icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Actualiser les soldes',
            short_name: 'Actualiser',
            description: 'Saisir les nouveaux soldes des comptes',
            url: './?view=update',
            icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: "J'ai reçu ma paie",
            short_name: 'Paie',
            description: 'Déclarer la paie reçue et la répartir sur vos comptes',
            url: './?view=pilot&action=pay',
            icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
          },
        ],
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
    }),
  ],
  build: {
    rolldownOptions: {
      output: {
        // Moins de requêtes à la première visite (avant que le service worker serve tout) :
        // les icônes (lucide-react) et le kit d'interface (src/components/ui) forment chacun
        // UN fichier partagé (`codeSplitting.groups` de Rolldown, ex-`manualChunks` de Rollup).
        // Jusqu'à Vite 6 (Rollup), `experimentalMinChunkSize: 8000` fusionnait aussi les fichiers
        // de moins de 8 Ko avec un voisin. Rolldown (Vite 8, 30 octobre 2026) n'a pas
        // d'équivalent : un groupe « partagé » pour les petits modules communs faisait planter
        // l'app au démarrage (ordre d'exécution des modules), et `strictExecutionOrder` qui le
        // corrige réduit le fichier principal à une coquille (scripts/check-bundle-size.mjs ne
        // mesurerait plus rien). Plus de fichiers, mais un démarrage plus léger. À revoir quand
        // Rolldown saura fusionner les petits fichiers. Les tailles du jour : le journal du build,
        // et le résumé de la CI (scripts/check-bundle-size.mjs).
        // Les groupes `react` et `charts` évitent de retélécharger ces deux gros fichiers à chaque
        // mise à jour. Le reste change de nom avec le fichier principal, dès qu'un écran change (il
        // liste les fichiers à précharger) et que beaucoup de fichiers l'importent.
        // Un `codeSplitting` par écran ne convient pas : il aspire aussi les dépendances
        // partagées (recharts…).
        codeSplitting: {
          groups: [
            // React et son planificateur : un fichier à part, qui ne change qu'à une montée de version
            // de React. Sans cela, React vivait dans le fichier principal (dont l'empreinte change à
            // chaque mise à jour) et la quarantaine de fichiers qui l'importent par son nom changeaient
            // d'empreinte avec lui : le téléphone retéléchargeait presque tout à chaque mise à jour.
            { name: 'react', test: /[\\/]node_modules[\\/](?:react|react-dom|scheduler)[\\/]/ },
            // Les graphiques (recharts) et leurs seules dépendances, un fichier à part pour la même
            // raison. Il reste CHARGÉ À LA DEMANDE : l'app n'utilise aucune de ces dépendances en
            // dehors de recharts, et le démarrage ne l'importe pas (scripts/check-bundle-size.mjs le
            // vérifie).
            {
              name: 'charts',
              test: /[\\/]node_modules[\\/](?:recharts|victory-vendor|d3-[^\\/]+|internmap|@reduxjs|redux|redux-thunk|reselect|immer|react-redux|use-sync-external-store|decimal\.js-light|eventemitter3|es-toolkit|tiny-invariant|clsx)[\\/]/,
            },
            // Icônes et kit en deux fichiers : ce que l'ouverture de l'app affiche (`$initial`, trente icônes
            // sur cent cinquante), et le reste, qui arrive avec le premier écran.
            { name: 'icons', test: ICONS, tags: ['$initial'], priority: 2 },
            { name: 'icons-ecrans', test: ICONS, priority: 1 },
            { name: 'ui', test: UI_KIT, tags: ['$initial'], priority: 2 },
            { name: 'ui-ecrans', test: UI_KIT, priority: 1 },
          ],
        },
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
});
