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
  Contrast,
  Hct,
  SchemeFidelity,
  MaterialDynamicColors,
  TonalPalette,
} from '@material/material-color-utilities';

const SEED = APP_COLORS[DEFAULT_COLOR].seed; // vert sapin Pécule
const GOLD = '#fbbf24'; // or de la marque (logo), et teinte de l'argent des parents
// Couleurs de sens (« couleurs personnalisées » de Material 3), rapprochées du vert sapin
// (Blend.harmonize) pour rester dans la même famille : gain (vert), perte (rouge).
const GAIN = '#059669';
const LOSS = '#e11d48';
// Deux sens qui ne suivent pas la couleur de l'app, pour rester loin de l'or et du rouge :
const ATTENTION = '#9a4600'; // orange : échéance proche, chose à vérifier
const PROJECTS = '#31608f'; // bleu : épargne projets et envies

const mdc = new MaterialDynamicColors();
const paletteOf = color => TonalPalette.fromHct(Hct.fromInt(argbFromHex(color)));
const gold = paletteOf(GOLD);
const attention = paletteOf(ATTENTION);
const projects = paletteOf(PROJECTS);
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
/**
 * Boutons secondaires, bouton flottant, option choisie : Material s'arrête à 4,5 pour ces textes,
 * qui paraissent alors éteints. Au moins 7 : d'abord en éloignant le texte de son fond, puis,
 * quand le noir ou le blanc n'y suffisent pas, en éloignant le fond du texte. En clair, le texte
 * d'une option choisie vise 9,5 : il doit être aussi net que celui des options voisines.
 */
const READABLE = 7.05;
const readable = (scheme, container, goal = READABLE) => {
  const on = `on${container[0].toUpperCase()}${container.slice(1)}`;
  const palette = container.startsWith('primary') ? scheme.primaryPalette : scheme.secondaryPalette;
  const toneOf = role => mdc[role]().getTone(scheme);
  let [text, ground] = [toneOf(on), toneOf(container)];
  const away = text > ground ? 1 : -1;
  while (Contrast.ratioOfTones(text, ground) < goal && text > 0 && text < 100)
    text = Math.min(100, Math.max(0, text + away));
  while (Contrast.ratioOfTones(text, ground) < READABLE) ground -= away;
  return { [on]: palette.tone(text), [container]: palette.tone(ground) };
};
const roleVars = scheme => {
  const colors = {
    ...Object.fromEntries(ROLES.map(r => [r, mdc[r]().getArgb(scheme)])),
    ...readable(scheme, 'primaryContainer'),
    ...readable(scheme, 'secondaryContainer', scheme.isDark ? READABLE : 9.5),
  };
  return ROLES.map(r => `  --md-${kebab(r)}: ${hexFromArgb(colors[r])};`).join('\n');
};
// Tons des couleurs de sens (gain, perte, parents, attention, projets) selon le contraste choisi :
// [couleur, texte posé dessus, conteneur, texte du conteneur]. « normal » : contraste AA garanti.
const TONES = {
  normal: { light: [40, 100, 90, 10], dark: [80, 20, 30, 90] },
  medium: { light: [30, 100, 90, 0], dark: [88, 10, 30, 98] },
  high: { light: [20, 100, 90, 0], dark: [95, 0, 20, 100] },
};
// Rôles de sens : un rôle, un sens, et rien d'autre. Déclarés une fois ici, employés partout.
// - gain : argent gagné ou arrivé ; loss : perte réelle ou solde négatif ;
// - parents : l'argent des parents, seulement (or) ;
// - attention : échéance proche, chose à vérifier (orange) ;
// - projects : épargne projets et envies (bleu).
// Pas de rôle « tertiaire » : une couleur d'accent sans sens finit par en avoir six.
const SEMANTIC = { gain, loss, parents: gold, attention, projects };
// Or et orange gardent leur pleine teinte dans leur conteneur ; les autres sont adoucies.
const VIVID = new Set(['parents', 'attention']);
// Gris d'une part qui n'est pas de l'épargne (virements fixes) : loin du vert en clair comme en
// sombre, pour que deux parts voisines d'une barre se distinguent sans la couleur.
const TRANSFERS_TONE = { light: 50, dark: 62 };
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
    `  --md-transfers: ${hexFromArgb(scheme(isDark).neutralPalette.tone(TRANSFERS_TONE[isDark ? 'dark' : 'light']))};`,
    ...Object.entries(SEMANTIC).map(([name, p]) => toneVars(name, p, VIVID.has(name) ? p : soft(p), tones)),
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
  /* Or de la marque : le logo et les deux petits dessins (saison, pousse), jamais un montant ni un texte. */
  --color-or: ${GOLD};

  /* Rôles Material 3 (clair/sombre), utilisables en classes : bg-surface-container, text-on-surface… */
${ROLES.map(r => `  --color-${kebab(r)}: var(--md-${kebab(r)});`).join('\n')}
  --color-inverse-error: var(--md-inverse-error);
  --color-transfers: var(--md-transfers);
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
