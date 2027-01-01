// Couleur, contraste et animations : choix relus sans risque, un fichier par combinaison, et
// accord avec public/theme-boot.js (qui applique le choix avant le premier affichage).
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APP_COLORS, CONTRASTS, readAppearance, themeHref, type AppColor, type Contrast } from './appearance';
import { STORAGE_KEYS } from './storageKeys';

const colors = Object.keys(APP_COLORS) as AppColor[];
const contrasts = Object.keys(CONTRASTS) as Contrast[];
/** Rapport de contraste WCAG entre deux couleurs. */
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5]
    .map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (hi + 0.05) / (lo + 0.05);
};
const varsOf = (block: string) =>
  Object.fromEntries([...block.matchAll(/--md-([a-z-]+): (#[0-9a-f]{6})/g)].map(m => [m[1], m[2]]));

describe('apparence', () => {
  it('valeur inconnue ou absente : réglage de départ', () => {
    expect(readAppearance(null, null, null)).toEqual({ color: 'sapin', contrast: 'normal', calm: false });
    expect(readAppearance('toString', '../x', 'oui')).toEqual({ color: 'sapin', contrast: 'normal', calm: false });
    expect(readAppearance('bleu', 'high', 'calm')).toEqual({ color: 'bleu', contrast: 'high', calm: true });
  });

  it('chaque combinaison a son fichier généré, et les textes y restent lisibles', () => {
    expect(themeHref({ color: 'sapin', contrast: 'normal' })).toBeNull();
    for (const color of colors)
      for (const contrast of contrasts) {
        const href = themeHref({ color, contrast });
        if (!href) continue;
        const file = `public${href}`;
        expect(existsSync(file), file).toBe(true);
        const [light, dark] = readFileSync(file, 'utf8').split('html.dark.dark');
        for (const v of [varsOf(light), varsOf(dark)]) {
          for (const [text, ground] of [
            ['on-surface', 'surface'],
            ['on-surface-variant', 'surface-container-high'],
            ['on-primary', 'primary'],
            ['primary', 'surface'],
            ['on-secondary-container', 'secondary-container'],
            ['gain', 'surface-container-lowest'],
            ['loss', 'surface-container-lowest'],
            ['on-gain-container', 'gain-container'],
            ['on-loss-container', 'loss-container'],
            ['on-parents-container', 'parents-container'],
            ['attention', 'surface-container-high'],
            ['on-attention-container', 'attention-container'],
            ['projects', 'surface-container-high'],
            ['on-projects-container', 'projects-container'],
          ])
            expect(ratio(v[text], v[ground]), `${file} : ${text} sur ${ground}`).toBeGreaterThanOrEqual(4.5);
        }
        for (const [name, v] of [['clair', varsOf(light)] as const, ['sombre', varsOf(dark)] as const]) {
          for (const box of ['primary-container', 'secondary-container'])
            expect(ratio(v[`on-${box}`], v[box]), `${file}, ${name} : ${box}`).toBeGreaterThanOrEqual(7);
          // Barre de la paie : la part grise (virements fixes) et la verte se distinguent sans la couleur.
          expect(ratio(v.transfers, v.primary), `${file}, ${name} : parts voisines`).toBeGreaterThanOrEqual(1.5);
          expect(
            ratio(v.transfers, v['surface-container-lowest']),
            `${file}, ${name} : part grise`,
          ).toBeGreaterThanOrEqual(3);
        }
        // Le contraste monte vraiment avec le niveau.
        if (contrast === 'high')
          expect(ratio(varsOf(light)['on-surface-variant'], varsOf(light).surface)).toBeGreaterThan(7);
      }
  });

  it('graphiques : la série principale se voit (3:1) sur la carte, en clair et en sombre', () => {
    for (const c of colors) {
      expect(ratio(APP_COLORS[c].chart[0], '#ffffff'), c).toBeGreaterThanOrEqual(3);
      expect(ratio(APP_COLORS[c].chart[1], '#191c19'), c).toBeGreaterThanOrEqual(3);
      expect(ratio('#ffffff', APP_COLORS[c].seed), c).toBeGreaterThanOrEqual(4.5); // coche blanche de la pastille
    }
  });

  it('theme-boot.js lit les mêmes clés et construit la même adresse', () => {
    const boot = readFileSync('public/theme-boot.js', 'utf8');
    for (const k of ['appColor', 'appContrast', 'appMotion'] as const)
      expect(boot).toContain(`'${STORAGE_KEYS[k].key}'`);
    expect(boot).toContain("'/themes/' + color + '-' + contrast + '.css'");
    expect(boot).toContain("link.id = 'theme-couleurs'");
  });
});
