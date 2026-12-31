// Le chiffre qui monte : après une paie notée, le grand chiffre de l'Accueil compte de l'ancien
// total au nouveau en une seconde. Jamais à la première ouverture, ni à la baisse, ni quand les
// animations sont réduites ou les montants masqués.
import { useEffect, useRef, useState } from 'react';
import { isDiscreetAmounts } from '../lib/format';
import { prefersReducedMotion } from '../lib/reducedMotion';

const DURATION_MS = 1000;
/** Dernier total montré depuis l'ouverture de l'app (en mémoire seulement). */
let lastShown: number | undefined;
export const resetCountUp = () => {
  lastShown = undefined;
};

/** Valeur à afficher, et si elle est en train de monter. */
export const useCountUp = (target: number): { value: number; counting: boolean } => {
  const start = () =>
    lastShown !== undefined && target - lastShown >= 1 && !isDiscreetAmounts() && !prefersReducedMotion()
      ? lastShown
      : target;
  const [value, setValue] = useState(start);
  const frame = useRef(0);
  useEffect(() => {
    const from = start();
    lastShown = target;
    if (from === target) {
      setValue(target);
      return;
    }
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - t0) / DURATION_MS));
      setValue(p === 1 ? target : Math.round(from + (target - from) * (1 - (1 - p) ** 3)));
      if (p < 1) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- start se lit au changement de montant, pas à chaque rendu
  }, [target]);
  return { value, counting: value !== target };
};
