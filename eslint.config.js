// Règles de qualité du code (lancées en CI) : erreurs TypeScript courantes, règles des
// hooks React (dépendances oubliées = données périmées) et accessibilité de base.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import globals from 'globals';

/**
 * Palettes numérotées livrées par Tailwind 4.3 (node_modules/tailwindcss/theme.css), et
 * utilitaires qui acceptent une couleur. Partagés avec src/components/paletteGuard.test.ts,
 * qui vérifie qu'ils couvrent tout ce que la version installée de Tailwind sait produire.
 */
export const PALETTE_COLORS =
  'slate|gray|zinc|neutral|stone|mauve|mist|olive|taupe|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
const PALETTE_UTILITIES =
  'bg|text|text-shadow|border(-([trblxyse]|b[se]))?|divide|ring|ring-offset|inset-ring|shadow|inset-shadow|drop-shadow|outline|accent|fill|stroke|from|via|to|decoration|placeholder|caret|scrollbar-(thumb|track)|mask-([trblxy]|linear|radial|conic)-(from|to)';
/** Classe de palette brute (bg-slate-800, drop-shadow-indigo-500…), sans ses bornes. */
export const PALETTE_CLASS = `(${PALETTE_UTILITIES})-(${PALETTE_COLORS})-(50|[1-9]00|950)`;
/**
 * En sélecteur esquery (motif sans barre oblique), bornée par un caractère hors classe : la
 * variante (dark:, hover:…) et les suffixes (/30, !) sont donc pris aussi.
 */
const LEGACY_PALETTE = `/(^|[^a-zA-Z0-9_-])${PALETTE_CLASS}([^a-zA-Z0-9_-]|$)/`;

/** L'heure se lit dans src/lib/clock.ts : un calcul qui oublie sa date se voit, et se teste. */
const CLOCK_RULES = [
  'NewExpression[callee.name="Date"][arguments.length=0]',
  'CallExpression[callee.object.name="Date"][callee.property.name="now"]',
].map(selector => ({ selector, message: "Lire l'heure avec clockDate() ou clockMs() (src/lib/clock.ts)." }));
/** toISOString() donne le jour universel : la veille à Paris entre minuit et 1 h, 2 h l'été. */
const UTC_DAY_RULES = [
  {
    selector:
      'CallExpression[callee.property.name=/^(slice|split|substring|substr)$/][callee.object.callee.property.name="toISOString"]',
    message:
      'Jour coupé dans un instant universel : formatISODay ou localTodayISO (jour local), parisDayOf (jour à Paris), utcDayKey (clé technique) dans src/lib/dates.ts.',
  },
];

/** L'arrondi au centime a une seule écriture : 1,005 € donne 1,01, ce que `Math.round(x * 100) / 100` manque. */
const ROUNDING_RULES = [
  'BinaryExpression[operator="/"][right.value=100] > CallExpression.left[callee.object.name="Math"][callee.property.name=/^(round|floor|ceil|trunc)$/]',
  'CallExpression[callee.name=/^(Number|parseFloat)$/] > CallExpression[callee.property.name="toFixed"]',
].map(selector => ({
  selector,
  message:
    'Arrondi écrit à la main : round2 ou roundTo (src/lib/money.ts), ou un calcul en centimes (src/lib/cents.ts).',
}));
/** Une date ou un nombre devient du texte dans src/lib/format.ts, et nulle part ailleurs. */
const TEXT_FORMAT_RULES = [
  'CallExpression[callee.property.name=/^toLocale(Date|Time)?String$/]',
  'MemberExpression[object.name="Intl"][property.name=/^(DateTimeFormat|NumberFormat)$/]',
  'CallExpression[callee.property.name="reverse"][callee.object.callee.property.name="split"][callee.object.arguments.0.value="-"]',
].map(selector => ({
  selector,
  message:
    'Mise en forme à la main : slashDay, frenchDay, longDay, shortDay, monthYear, formatNumber, formatEUR… (src/lib/format.ts).',
}));

/** Une erreur ignorée exprès passe par ignore('raison') (src/lib/ignore.ts) ; les autres se traitent ou se disent à l'écran. */
const DROPPED = "Erreur ignorée sans raison : ignore('pourquoi', repli) (src/lib/ignore.ts), ou la traiter.";
const FIXED_VALUES = [
  'Literal',
  'Identifier',
  'MemberExpression',
  'UnaryExpression',
  'ArrayExpression[elements.length=0]',
  'ObjectExpression[properties.length=0]',
];
const ZERO_ARG_CATCH = 'CallExpression[callee.property.name="catch"] > ArrowFunctionExpression[params.length=0]';
const IGNORED_ERROR_RULES = [
  ...[
    'CatchClause > BlockStatement[body.length=0]',
    `${ZERO_ARG_CATCH} > BlockStatement[body.length=0]`,
    ...FIXED_VALUES.flatMap(value => [
      `CatchClause > BlockStatement[body.length=1] > ReturnStatement > ${value}`,
      `${ZERO_ARG_CATCH} > ${value}`,
    ]),
    'CatchClause > BlockStatement[body.length=1] > ReturnStatement[argument=null]',
  ].map(selector => ({ selector, message: DROPPED })),
  {
    selector: `${ZERO_ARG_CATCH} > CallExpression[callee.name=/^set[A-Z]/][arguments.0.type="ArrayExpression"][arguments.0.elements.length=0]`,
    message: "Une liste qui n'a pas pu être lue est une erreur à montrer, pas une liste vide.",
  },
  {
    selector: 'CallExpression[callee.name="ignore"]:not([arguments.0.type="Literal"][arguments.0.value=/\\S{3}/])',
    message: 'ignore() demande une raison écrite en toutes lettres.',
  },
];

const PALETTE_RULES = [
  ['Literal', 'value'],
  ['TemplateElement', 'value.raw'],
].map(([node, attr]) => ({
  selector: `${node}[${attr}=${LEGACY_PALETTE}]`,
  message:
    'Classe de palette brute : utiliser un rôle de couleur du thème (bg-surface-container, text-on-surface-variant, text-primary, text-gain, bg-error-container…) ou un composant de src/components/ui.',
}));

/** Une dérogation nomme sa règle et dit pourquoi, après « -- ». */
const reasonedDisable = {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: {
      reason: 'Dérogation sans règle nommée ou sans raison : « eslint-disable-next-line nom-de-la-règle -- pourquoi ».',
    },
  },
  create: context => ({
    Program() {
      for (const c of context.sourceCode.getAllComments()) {
        if (
          /^\s*eslint-disable/.test(c.value) &&
          !/^\s*eslint-disable(-next-line|-line)\s+[\w@/-]+(,\s*[\w@/-]+)*\s+--\s+\S.{8,}/.test(c.value)
        )
          context.report({ loc: c.loc, messageId: 'reason' });
      }
    },
  }),
};

// Échelle (AUDIT-UI-03, UI-15) : une taille de texte ou un interligne vient du thème (`text-sheet`, `text-hero`…,
// src/index.css), et la hauteur d'un bouton ou d'une puce vient du kit (`size`), jamais de l'écran.
const SIZE_MESSAGE =
  'Taille hors échelle : text-hero, text-figure, text-screen, text-sheet, ou une taille de Tailwind (src/index.css).';
const HEIGHT_MESSAGE =
  'La hauteur de Button et de Chip vient du kit : `size` (sm, md, lg) ; elle grandit seule avec le texte.';
const ARBITRARY_SIZE = '\\b(text|leading)-\\[[0-9.]+(px|rem|em)\\]';
const OWN_HEIGHT = '(^|[\\s:])(min-)?h-[0-9]';
const KIT_BUTTON = 'JSXOpeningElement[name.name=/^(Button|Chip)$/] > JSXAttribute[name.name="className"]';
const SCALE_RULES = [
  { selector: `Literal[value=/${ARBITRARY_SIZE}/]`, message: SIZE_MESSAGE },
  { selector: `TemplateElement[value.raw=/${ARBITRARY_SIZE}/]`, message: SIZE_MESSAGE },
  { selector: `${KIT_BUTTON} Literal[value=/${OWN_HEIGHT}/]`, message: HEIGHT_MESSAGE },
  { selector: `${KIT_BUTTON} TemplateElement[value.raw=/${OWN_HEIGHT}/]`, message: HEIGHT_MESSAGE },
];

export default tseslint.config(
  {
    ignores: [
      'dist',
      'dist-e2e',
      'node_modules',
      'worker/node_modules',
      'worker/.wrangler',
      'edge/node_modules',
      'edge/.wrangler',
      'public/push-sw.js',
      'public/share-sw.js',
      'dev-dist',
    ],
  },
  {
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    plugins: { pecule: { rules: { 'reasoned-disable': reasonedDisable } } },
    rules: { 'pecule/reasoned-disable': 'error' },
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  // Ajouts de eslint:recommended en ESLint 10 (et nouveau défaut de no-shadow-restricted-names),
  // activés dès ESLint 9 : la montée de version ne fera surgir aucune alerte nouvelle.
  {
    rules: {
      'no-unassigned-vars': 'error',
      'no-useless-assignment': 'error',
      'preserve-caught-error': 'error',
      'no-shadow-restricted-names': ['error', { reportGlobalThis: true }],
    },
  },
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { ecmaVersion: 2022, globals: { ...globals.browser, ...globals.node } },
    plugins: { 'react-hooks': reactHooks, 'jsx-a11y': jsxA11y },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      // Dans les tests aussi : données complètes et typées par src/test/factories.ts.
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' },
      ],
      'no-irregular-whitespace': [
        'error',
        { skipStrings: true, skipTemplates: true, skipRegExps: true, skipComments: true },
      ],
      'jsx-a11y/alt-text': 'error',
      'jsx-a11y/anchor-is-valid': 'error',
      'jsx-a11y/no-autofocus': 'off',
      'jsx-a11y/label-has-associated-control': 'off',
    },
  },
  // Règles qui lisent les types : une promesse oubliée (ni attendue ni rattrapée) est le
  // bug typique d'une synchronisation, une erreur réseau passerait alors en silence.
  {
    files: ['src/**/*.{ts,tsx}', 'worker/src/**/*.ts', 'edge/src/**/*.ts'],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: { attributes: false } }],
      '@typescript-eslint/await-thenable': 'error',
    },
  },
  { files: ['**/*.{js,mjs,cjs}'], languageOptions: { globals: { ...globals.node } } },
  // Tests de bout en bout : `test` vient de e2e/fixtures.ts (serveur coupé et date figée par défaut).
  {
    files: ['e2e/**/*.spec.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@playwright/test',
              importNames: ['test'],
              message: "Importer test depuis './fixtures' (garde-fou : serveur coupé et date figée par défaut).",
            },
          ],
        },
      ],
    },
  },
  // Material 3 : couleurs par rôles du thème seulement (src/theme/m3.css, généré). Une classe
  // de palette brute (bg-slate-800, dark:text-indigo-300, border-l-rose-200…) ne suit ni le
  // thème sombre ni les rôles ; elle est refusée dans l'interface (chaînes et gabarits).
  // Aucun fichier exempté. Le même motif est vérifié dans tout src par
  // src/components/paletteGuard.test.ts. En plus, src/index.css retire ces palettes du thème :
  // une classe brute qui passerait ici ne produirait de toute façon aucun style.
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['**/*.test.ts', '**/*.test.tsx'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...CLOCK_RULES,
        ...UTC_DAY_RULES,
        ...IGNORED_ERROR_RULES,
        ...PALETTE_RULES,
        ...SCALE_RULES,
        ...ROUNDING_RULES,
        ...TEXT_FORMAT_RULES,
      ],
    },
  },
  {
    files: ['worker/src/**/*.ts', 'edge/src/**/*.ts'],
    rules: {
      'no-restricted-syntax': ['error', ...CLOCK_RULES, ...UTC_DAY_RULES, ...IGNORED_ERROR_RULES, ...ROUNDING_RULES],
    },
  },
  // Écrans découpés au lot 2.5 (AUDIT-ARCH-03) : un écran met en page, un modèle calcule, une action agit.
  // Un fichier qui dépasse se découpe ; la limite ne se relève pas.
  {
    files: [
      'src/app/**/*.{ts,tsx}',
      'src/components/{AccountForm,AppLockScreen,AssistantPilot,Dashboard,SettingsPanels,Yield}.tsx',
      'src/components/{accounts/form,dashboard,lock,pilot,settings/cloud,yield,year/closing}/**/*.{ts,tsx}',
      'src/components/year/YearClosingSheet.tsx',
      'src/lib/{accountDraft,payDraft*}.ts',
    ],
    ignores: ['**/*.test.ts', '**/*.test.tsx'],
    rules: { 'max-lines': ['error', { max: 300 }] },
  },
  // Les fichiers où une règle prend fin gardent toutes les autres.
  ...[
    { files: ['src/lib/money.ts', 'src/lib/cents.ts'], rest: TEXT_FORMAT_RULES },
    { files: ['src/lib/format.ts', 'src/lib/dates.ts'], rest: ROUNDING_RULES },
  ].map(({ files, rest }) => ({
    files,
    rules: {
      'no-restricted-syntax': [
        'error',
        ...CLOCK_RULES,
        ...UTC_DAY_RULES,
        ...IGNORED_ERROR_RULES,
        ...PALETTE_RULES,
        ...SCALE_RULES,
        ...rest,
      ],
    },
  })),
  { files: ['src/lib/clock.ts'], rules: { 'no-restricted-syntax': 'off' } },
);
