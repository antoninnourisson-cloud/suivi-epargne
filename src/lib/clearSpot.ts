// Où poser un bouton flottant sans rien cacher : de combien le remonter pour qu'aucun des rectangles
// donnés ne se trouve dessous. Fonction pure ; la mesure de la page est faite par l'écran.

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Le plus petit décalage vers le haut qui libère la place, 0 si elle est libre ou si rien ne convient avant `max`. */
export const clearRise = (button: Box, obstacles: readonly Box[], max: number): number => {
  const inColumn = obstacles.filter(o => o.left < button.right && o.right > button.left);
  const covers = (rise: number) => inColumn.filter(o => o.top < button.bottom - rise && o.bottom > button.top - rise);
  let rise = 0;
  for (;;) {
    const hit = covers(rise);
    if (hit.length === 0) return rise;
    // Juste au-dessus du plus haut des obstacles rencontrés.
    rise = button.bottom - Math.min(...hit.map(o => o.top));
    if (rise > max) return 0;
  }
};
