// Génère src/theme/m3.css (vert sapin, contraste normal : le thème de départ) et, pour chaque
// autre couleur ou contraste de src/lib/appearance.ts, un petit fichier public/themes/*.css,
// chargé seulement sur l'appareil qui l'a choisi. C'est la palette Material 3 (outil officiel de Google,
// material-color-utilities, spécification 2025) à partir de la couleur de Pécule.
//   npm run theme
// Variante « fidélité » : le vert sapin #14532d reste exactement la couleur des conteneurs
// principaux. Seuls les RÔLES sont exposés (bg-surface-container, text-on-surface-variant,
// text-gain…), en clair et en sombre : aucune échelle Tailwind numérotée (slate-800,
// indigo-600…) n'est rebranchée, elles ne s'adapteraient pas au thème sombre. Le lint
// (eslint.config.js) et src/components/paletteGuard.test.ts les refusent dans le code.
import { writeFileSync, mkdirSync } from 'node:fs';
import { APP_COLORS, CONTRASTS, DEFAULT_COLOR } from '../src/lib/appearance.ts';
import {
  argbFromHex,
  hexFromArgb,
  Blend,
  Hct,
  SchemeFidelity,
  MaterialDynamicColors,
  TonalPalette,
} from '@material/material-color-utilities';

const SEED = APP_COLORS[DEFAULT_COLOR].seed; // vert sapin Pécule
const GOLD = '#fbbf24'; // or Pécule (part des parents, accents)
// Couleurs de sens (« couleurs personnalisées » de Material 3), rapprochées du vert sapin
// (Blend.harmonize) pour rester dans la même famille : gain (vert), perte (rouge).
const GAIN = '#059669';
const LOSS = '#e11d48';

const mdc = new MaterialDynamicColors();
const gold = TonalPalette.fromHct(Hct.fromInt(argbFromHex(GOLD)));
const harmonized = color => TonalPalette.fromHct(Hct.fromInt(Blend.harmonize(argbFromHex(color), argbFromHex(SEED))));
const gain = harmonized(GAIN);
const loss = harmonized(LOSS);
// Version adoucie d'une palette (conteneurs) : à pleine saturation, le vert vire au menthe fluo.
const soft = palette => TonalPalette.fromHueAndChroma(palette.hue, Math.min(palette.chroma, 28));
const hex = (palette, tone) => hexFromArgb(palette.tone(tone));

const ROLES = [
  'primary',
  'onPrimary',
  'primaryContainer',
  'onPrimaryContainer',
  'inversePrimary',
  'secondary',
  'onSecondary',
  'secondaryContainer',
  'onSecondaryContainer',
  'error',
  'onError',
  'errorContainer',
  'onErrorContainer',
  'surface',
  'surfaceDim',
  'surfaceBright',
  'onSurface',
  'onSurfaceVariant',
  'surfaceContainerLowest',
  'surfaceContainerLow',
  'surfaceContainer',
  'surfaceContainerHigh',
  'surfaceContainerHighest',
  'outline',
  'outlineVariant',
  'inverseSurface',
  'inverseOnSurface',
  'scrim',
  'shadow',
];
const kebab = s => s.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`);
const roleVars = scheme => ROLES.map(r => `  --md-${kebab(r)}: ${hexFromArgb(mdc[r]().getArgb(scheme))};`).join('\n');
// Tons des couleurs de sens (gain, perte, parents) selon le contraste choisi :
// [couleur, texte posé dessus, conteneur, texte du conteneur]. « normal » : contraste AA garanti.
const TONES = {
  normal: { light: [40, 100, 90, 10], dark: [80, 20, 30, 90] },
  medium: { light: [30, 100, 90, 0], dark: [88, 10, 30, 98] },
  high: { light: [20, 100, 90, 0], dark: [95, 0, 20, 100] },
};
// Rôles de sens, déclarés une fois ici et employés partout (MoneyText, DeltaBadge, barres) :
// - gain / loss : montant en hausse ou en baisse ;
// - parents : la part des parents (même or que le rôle « tertiaire » de Pécule).
const SEMANTIC = { gain, loss, parents: gold };
const toneVars = (name, p, box, [c, on, container, onContainer]) =>
  [
    `  --md-${name}: ${hex(p, c)};`,
    `  --md-on-${name}: ${hex(p, on)};`,
    `  --md-${name}-container: ${hex(box, container)};`,
    `  --md-on-${name}-container: ${hex(box, onContainer)};`,
  ].join('\n');

/** Toutes les variables d'un thème (clair ou sombre) pour une couleur et un contraste. */
const themeVars = (seedHex, contrast, isDark) => {
  const seed = Hct.fromInt(argbFromHex(seedHex));
  const scheme = dark => new SchemeFidelity(seed, dark, CONTRASTS[contrast].level, '2025');
  const tones = TONES[contrast][isDark ? 'dark' : 'light'];
  return [
    roleVars(scheme(isDark)),
    // Erreur sur la surface inversée (icône d'une notification d'erreur) : Material n'a pas de
    // rôle « inverse-error » ; comme inverse-primary, on prend l'erreur du thème opposé.
    `  --md-inverse-error: ${hexFromArgb(mdc.error().getArgb(scheme(!isDark)))};`,
    // Or : rôle « tertiaire » de Pécule (conteneur clair, texte foncé lisible).
    toneVars('tertiary', gold, gold, tones),
    // Parents : exactement l'or du rôle tertiaire (conteneur compris).
    ...Object.entries(SEMANTIC).map(([name, p]) => toneVars(name, p, name === 'parents' ? p : soft(p), tones)),
  ].join('\n');
};
const semanticTheme = Object.keys(SEMANTIC)
  .map(name =>
    [
      `  --color-${name}: var(--md-${name});`,
      `  --color-on-${name}: var(--md-on-${name});`,
      `  --color-${name}-container: var(--md-${name}-container);`,
      `  --color-on-${name}-container: var(--md-on-${name}-container);`,
    ].join('\n'),
  )
  .join('\n');

const css = `/* Généré par scripts/m3-theme.mjs (npm run theme) : ne pas modifier à la main. */

@theme {
  /* Vert sapin de la marque, identique en clair et en sombre (écrans de connexion et de verrou). */
  --color-sapin: ${SEED};

  /* Rôles Material 3 (clair/sombre), utilisables en classes : bg-surface-container, text-on-surface… */
${ROLES.map(r => `  --color-${kebab(r)}: var(--md-${kebab(r)});`).join('\n')}
  --color-inverse-error: var(--md-inverse-error);
  --color-tertiary: var(--md-tertiary);
  --color-on-tertiary: var(--md-on-tertiary);
  --color-tertiary-container: var(--md-tertiary-container);
  --color-on-tertiary-container: var(--md-on-tertiary-container);
  /* Rôles de sens : text-gain, bg-loss-container, text-on-parents-container… */
${semanticTheme}
}

:root {
${themeVars(SEED, 'normal', false)}
}

html.dark {
${themeVars(SEED, 'normal', true)}
}
`;

mkdirSync('src/theme', { recursive: true });
writeFileSync('src/theme/m3.css', css);
console.log('src/theme/m3.css écrit');

// Autres couleurs et contrastes : un fichier chacun. Sélecteurs doublés : ils l'emportent sur
// ceux de m3.css quel que soit l'ordre de chargement (public/theme-boot.js pose le lien tôt).
mkdirSync('public/themes', { recursive: true });
let count = 0;
for (const [color, { seed }] of Object.entries(APP_COLORS)) {
  for (const contrast of Object.keys(CONTRASTS)) {
    if (color === DEFAULT_COLOR && contrast === 'normal') continue;
    writeFileSync(
      `public/themes/${color}-${contrast}.css`,
      `/* Généré par scripts/m3-theme.mjs (npm run theme). */
:root:root {
${themeVars(seed, contrast, false)}
}
html.dark.dark {
${themeVars(seed, contrast, true)}
}
`,
    );
    count += 1;
  }
}
console.log(`public/themes : ${count} fichiers écrits`);
