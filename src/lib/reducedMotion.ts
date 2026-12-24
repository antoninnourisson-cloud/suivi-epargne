/** Animations réduites : demandées par l'appareil, ou dans Paramètres › Affichage (`data-calme`). */
export const prefersReducedMotion = (): boolean => {
  try { return document.documentElement.hasAttribute('data-calme') || window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};
