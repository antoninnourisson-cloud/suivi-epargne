// Glissements du doigt : passer d'un onglet au voisin, tirer l'Accueil vers le bas. Règles
// pures, réglées pour ne pas gêner le geste Retour d'Android (il part du bord de l'écran), le
// défilement vertical, ni ce qui se glisse déjà (tableaux, curseurs, courbes, fenêtres).

export interface TouchPoint {
  x: number;
  y: number;
  t: number;
}

/** Bande laissée au geste Retour du téléphone, à gauche et à droite. */
const EDGE = 40;
const MIN_DISTANCE = 70;
const MAX_MS = 600;

/** 1 : onglet suivant (doigt vers la gauche) ; -1 : précédent ; 0 : ce n'est pas un glissement. */
export const swipeStep = (from: TouchPoint, to: TouchPoint, width: number): -1 | 0 | 1 => {
  const dx = to.x - from.x,
    dy = to.y - from.y;
  if (from.x < EDGE || from.x > width - EDGE || to.t - from.t > MAX_MS) return 0;
  if (Math.abs(dx) < MIN_DISTANCE || Math.abs(dx) < 2 * Math.abs(dy)) return 0;
  return dx < 0 ? 1 : -1;
};

/** Le doigt est posé sur quelque chose qui a son propre geste : on ne s'en mêle pas. */
export const hasOwnGesture = (target: EventTarget | null, root: Element): boolean => {
  if (!(target instanceof Element)) return false;
  if (target.closest('[role="dialog"], input, textarea, select, .recharts-wrapper, [role="slider"], [data-no-swipe]'))
    return true;
  for (let el: Element | null = target; el && el !== root; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
  }
  return false;
};

/**
 * Suit un doigt jusqu'à ce qu'il se lève (ou que le navigateur prenne le geste). Un toucher reste
 * attaché à l'élément où il a commencé, même retiré de l'écran entre-temps (onglet qui finit de
 * charger) : écoutée plus haut dans la page, sa fin serait perdue. Rend de quoi arrêter.
 */
export const followTouch = (
  target: EventTarget,
  on: { move?: (e: TouchEvent) => void; end: (e: TouchEvent) => void; cancel?: () => void },
): (() => void) => {
  const life = new AbortController(),
    { signal } = life;
  const listen = (type: 'touchmove' | 'touchend' | 'touchcancel', fn: (e: TouchEvent) => void) =>
    target.addEventListener(type, e => fn(e as TouchEvent), { signal, passive: true });
  listen('touchmove', e => on.move?.(e));
  listen('touchend', e => {
    life.abort();
    on.end(e);
  });
  listen('touchcancel', () => {
    life.abort();
    on.cancel?.();
  });
  return () => life.abort();
};

/** Distance à tirer avant de relâcher pour synchroniser. */
export const PULL_TRIGGER = 96;
