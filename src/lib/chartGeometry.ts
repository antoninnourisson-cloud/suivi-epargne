// Géométrie des graphiques : barres autour d'une ligne de zéro, étiquettes au bout des courbes. Tout est en
// pourcentage de la hauteur du tracé, depuis le haut.

/** Un objectif en euros, en pourcentage de la paie : la même échelle que les barres. */
export const shareOfPay = (amount: number, pay: number): number => (amount / pay) * 100;

interface SignedBar {
  top: number;
  height: number;
  down: boolean;
}

/** Une barre de 1 % à côté d'une de 60 % reste visible. */
const MIN_BAR = 3;

/**
 * Barres d'un taux : au-dessus de la ligne de zéro, ou en dessous pour un retrait. `target` : ligne
 * d'objectif ou de moyenne, comprise dans l'échelle. Série vide : la ligne de zéro est en bas.
 */
export const signedBars = (
  rates: readonly number[],
  target: number | null,
): { zero: number; target: number | null; bars: SignedBar[] } => {
  const above = Math.max(0, target ?? 0, ...rates);
  const below = Math.max(0, ...rates.map(r => -r));
  const span = above + below;
  if (span === 0) return { zero: 100, target: null, bars: rates.map(() => ({ top: 100, height: 0, down: false })) };
  const zero = (above / span) * 100;
  return {
    zero,
    target: target === null ? null : zero - (target / span) * 100,
    bars: rates.map(r => {
      const down = r < 0;
      const room = down ? 100 - zero : zero;
      const height = r === 0 ? 0 : Math.min(room, Math.max(MIN_BAR, (Math.abs(r) / span) * 100));
      return { top: down ? zero : zero - height, height, down };
    }),
  };
};

/**
 * Hauteurs des étiquettes posées au bout des courbes, écartées d'au moins `gap` l'une de l'autre, dans
 * l'ordre des valeurs reçues. Plus haut que le tracé : ramenées dedans.
 */
export const endLabelTops = (values: readonly number[], max: number, gap: number): number[] => {
  if (!(max > 0)) return values.map(() => 100);
  const order = values
    .map((v, i) => ({ i, top: Math.min(100, Math.max(gap, (1 - v / max) * 100)) }))
    .sort((a, b) => a.top - b.top);
  // De bas en haut : celle du dessus monte, puis, si elle sort du cadre, tout redescend.
  order.reduceRight((floor, l) => (l.top = Math.min(l.top, floor)) - gap, 100);
  order.reduce((ceiling, l) => (l.top = Math.max(l.top, ceiling)) + gap, gap);
  return order.sort((a, b) => a.i - b.i).map(l => l.top);
};
