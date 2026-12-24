// Écrans à onglets : un glissement franc vers la gauche ou la droite ouvre l'onglet voisin.
import { useRef, type TouchEvent } from 'react';
import { hasOwnGesture, swipeStep, type TouchPoint } from '../lib/swipe';

export const useSwipeTabs = <T extends string>(tabs: readonly T[], current: T | undefined, onSelect: (tab: T) => void) => {
  const from = useRef<TouchPoint | null>(null);
  return {
    onTouchStart: (e: TouchEvent<HTMLElement>) => {
      const p = e.touches[0];
      from.current = e.touches.length === 1 && !hasOwnGesture(e.target, e.currentTarget) ? { x: p.clientX, y: p.clientY, t: e.timeStamp } : null;
    },
    // Second doigt (zoom) ou défilement pris par le navigateur : abandon.
    onTouchMove: (e: TouchEvent<HTMLElement>) => { if (e.touches.length > 1) from.current = null; },
    onTouchCancel: () => { from.current = null; },
    onTouchEnd: (e: TouchEvent<HTMLElement>) => {
      const start = from.current, p = e.changedTouches[0];
      from.current = null;
      if (!start || !p || current === undefined) return;
      const step = swipeStep(start, { x: p.clientX, y: p.clientY, t: e.timeStamp }, window.innerWidth);
      const next = step === 0 ? undefined : tabs[tabs.indexOf(current) + step];
      if (next !== undefined) onSelect(next);
    },
  };
};
