// Apparence choisie sur cet appareil (Paramètres › Affichage), en plus du thème clair ou sombre :
// la couleur de l'app, le contraste et les animations. Fonctions pures et listes ; le hook
// useAppearance applique, et public/theme-boot.js le fait avant le premier affichage.
// scripts/m3-theme.mjs lit ces listes pour générer public/themes/<couleur>-<contraste>.css.

/** `seed` : couleur de départ de la palette ; `chart` : série principale des graphiques (clair, sombre). */
export const APP_COLORS = {
  sapin: { label: 'Vert sapin', seed: '#14532d', chart: ['#21804a', '#2d8f62'] },
  bleu: { label: 'Bleu', seed: '#1d4e89', chart: ['#2f6fb5', '#4a86cc'] },
  canard: { label: 'Bleu canard', seed: '#0f5563', chart: ['#00809c', '#1e98b2'] },
  violet: { label: 'Violet', seed: '#5b3f94', chart: ['#6b55b8', '#8b78d8'] },
  framboise: { label: 'Framboise', seed: '#8c1f4b', chart: ['#b03a63', '#d05c86'] },
  ardoise: { label: 'Ardoise', seed: '#3d4a5c', chart: ['#5a6b82', '#7e90a8'] },
} as const;
export type AppColor = keyof typeof APP_COLORS;
export const DEFAULT_COLOR: AppColor = 'sapin';

/** `level` : niveau de contraste Material (0 normal, 0,5 moyen, 1 élevé). */
export const CONTRASTS = {
  normal: { label: 'Normal', level: 0 },
  medium: { label: 'Renforcé', level: 0.5 },
  high: { label: 'Maximal', level: 1 },
} as const;
export type Contrast = keyof typeof CONTRASTS;

export interface Appearance {
  color: AppColor;
  contrast: Contrast;
  calm: boolean;
}

const own = <T extends object>(list: T, v: string | null): v is Extract<keyof T, string> =>
  v !== null && Object.prototype.hasOwnProperty.call(list, v);

/** Choix enregistrés, relus au démarrage : toute valeur inconnue revient au réglage de départ. */
export const readAppearance = (color: string | null, contrast: string | null, motion: string | null): Appearance => ({
  color: own(APP_COLORS, color) ? color : DEFAULT_COLOR,
  contrast: own(CONTRASTS, contrast) ? contrast : 'normal',
  calm: motion === 'calm',
});

/** Fichier de couleurs à charger, ou `null` pour le thème de départ (déjà dans l'app). */
export const themeHref = ({ color, contrast }: Pick<Appearance, 'color' | 'contrast'>): string | null =>
  color === DEFAULT_COLOR && contrast === 'normal' ? null : `/themes/${color}-${contrast}.css`;
