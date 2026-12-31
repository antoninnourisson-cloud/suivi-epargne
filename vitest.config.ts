// Tests unitaires (app + serveur) et couverture. Reprend la configuration Vite de l'app.
import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

// Cœur métier : calculs purs (src/lib), serveur (worker/src) et en-têtes (edge/src).
const CORE = '{src/lib,worker/src,edge/src}/**/*.ts';
// Ce qui protège les données : synchronisation Drive (façade usePortfolioData et ses morceaux
// dans src/hooks/portfolio), copies locales, sauvegarde de secours, session serveur, verrou
// de l'appareil, et autour d'eux dans src/app : les actions qui écrivent les comptes et les
// mouvements (useAccountActions), la session Google de l'appareil (useAuthSession), les tâches de fond, le
// verrou et la hausse de salaire (ce qui relie les calculs à l'app).
const DATA_SAFETY =
  '{src/hooks/usePortfolioData,src/hooks/portfolio/*,src/services/{googleDriveService,drive/*,localVault,cloudBackup,backendService,setAsideVersions,appLockService},src/app/{useAccountActions,actions/*,useAuthSession,useBackgroundTasks,useLockFlow,usePayRaise}}.ts';

// Les tests de bout en bout (Playwright) ont leur propre lanceur.
const EXCLUDE = [
  'node_modules/**',
  'dist/**',
  'dist-e2e/**',
  'e2e/**',
  'worker/node_modules/**',
  'edge/node_modules/**',
];
// Calculs purs et serveur : chacun son groupe (voir `projects`).
const CALC_TESTS = ['src/lib/**/*.test.ts', 'src/*.test.ts'];
const SERVER_TESTS = ['worker/test/**/*.test.ts', 'edge/test/**/*.test.ts'];

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      exclude: EXCLUDE,
      // Nombre fixe de processus : évite d'en lancer un par cœur au démarrage quand la machine est
      // chargée (« Failed to start forks worker », fichiers sautés ou attentes affamées).
      maxWorkers: 4,
      // Date du jour décalée par TEST_NOW (voir scripts/test-clock.ts) ; sans elle, aucun effet.
      setupFiles: ['./scripts/test-clock.ts'],
      // Marge pour une machine lente (couverture, sortie de veille) : les tests les plus longs
      // (séquences aléatoires, rendu jsdom) prennent 1 à 2 s en temps normal.
      testTimeout: 20_000,
      // Trois groupes, réglés différemment. Sur une machine lente ou chargée, lancer un
      // environnement jsdom par fichier sur TOUS les cœurs à la fois faisait dépasser le délai de
      // démarrage d'un processus (« Failed to start forks worker ») : des fichiers étaient sautés
      // (dont la synchronisation Drive) alors que le résumé affichait « passed ».
      // - calculs (src/lib) : fonctions pures, sans navigateur simulé ; un processus sert
      //   plusieurs fichiers (isolate: false), bien plus rapide au démarrage ;
      // - serveur (worker, edge) : isolés (ils remplacent fetch, l'horloge, le stockage) ;
      // - écrans (composants, hooks, services) : isolés, sur la moitié des cœurs au plus, lancés
      //   APRÈS les deux autres groupes (sequence.groupOrder) pour ne pas se disputer les cœurs.
      //   Ce groupe prend TOUT test qui n'est pas dans les deux autres : un nouveau dossier de
      //   tests ne peut pas être oublié en silence (réglage le plus prudent : isolé).
      projects: [
        { extends: true, test: { name: 'calculs', include: CALC_TESTS, isolate: false } },
        { extends: true, test: { name: 'serveur', include: SERVER_TESTS } },
        {
          extends: true,
          test: {
            name: 'écrans',
            include: ['**/*.test.{ts,tsx}'],
            exclude: [...EXCLUDE, ...CALC_TESTS, ...SERVER_TESTS],
            maxWorkers: 4,
            sequence: { groupOrder: 1 },
          },
        },
      ],
      coverage: {
        provider: 'v8',
        reporter: ['text-summary', 'html', 'json-summary'],
        // TOUT le code de l'app est mesuré (hooks, services, écrans, App.tsx), pas seulement le
        // cœur métier : les tests de bout en bout tournent en mode démo ou sur un faux Drive et ne
        // comptent pas dans ce chiffre. Hors mesure : les tests, le thème généré, les déclarations
        // de types, le point d'entrée (src/index.tsx), les données fictives du mode démo
        // (src/dev), les fabriques des tests (src/test) et les couleurs des graphiques
        // (src/lib/chartTheme.ts, des constantes).
        include: ['src/**/*.{ts,tsx}', 'worker/src/**/*.ts', 'edge/src/**/*.ts'],
        exclude: [
          '**/*.test.{ts,tsx}',
          '**/*.d.ts',
          'src/theme/**',
          'src/dev/**',
          'src/test/**',
          'src/index.tsx',
          'src/lib/chartTheme.ts',
        ],
        // Seuils plancher : la couverture ne doit pas reculer. À relever au fil des tests.
        // Règle (lot 1.3, AUDIT-TEST-04) : mesure du jour moins 0,3 point (arrondie au dixième
        // inférieur, pour absorber la légère variance des tirages aléatoires).
        // - Mesure globale du 31 décembre 2026 : 93,05 / 88,95 / 89,99 / 94,13 %
        //   (le 27 décembre : 88,35 / 83,71 / 82,27 / 91,35 ; le 23 octobre : 81,7 / 75,0 / 73,1 / 85,0).
        // - Cœur métier (CORE) mesuré le 31 décembre 2026 : 98,08 / 93,86 / 98,73 / 98,79 %.
        // - Filets anti-perte (DATA_SAFETY) mesurés le 31 décembre 2026 : 94,51 / 87,77 / 95,47 / 96,98 %.
        // La remise en forme du lot 2.1 a coupé les longues lignes : une branche sans test y était invisible,
        // elle compte maintenant pour une ligne. Les seuils ont tenu grâce à des tests de plus, sans baisser.
        thresholds: {
          statements: 92.7,
          branches: 88.6,
          functions: 89.6,
          lines: 93.8,
          [CORE]: { statements: 97.7, branches: 93.5, functions: 98.4, lines: 98.5 },
          [DATA_SAFETY]: { statements: 94.2, branches: 87.4, functions: 95.1, lines: 96.6 },
        },
      },
    },
  }),
);
