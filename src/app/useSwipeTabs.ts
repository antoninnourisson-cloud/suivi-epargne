// Écrans à onglets : un glissement franc vers la gauche ou la droite ouvre l'onglet voisin.
import { useRef, type TouchEvent as ReactTouchEvent } from 'react';
import { followTouch, hasOwnGesture, swipeStep } from '../lib/swipe';

export const useSwipeTabs = <T extends string>(
  tabs: readonly T[],
  current: T | undefined,
  onSelect: (tab: T) => void,
) => {
  const stop = useRef<(() => void) | null>(null);
  return {
    onTouchStart: (e: ReactTouchEvent<HTMLElement>) => {
      // Second doigt posé (zoom) : le geste en cours est abandonné, sans en commencer un autre.
      stop.current?.();
      stop.current = null;
      const p = e.touches[0];
      if (current === undefined || !p || e.touches.length !== 1 || hasOwnGesture(e.target, e.currentTarget)) return;
      const start = { x: p.clientX, y: p.clientY, t: e.nativeEvent.timeStamp };
      const cancel = followTouch(e.target, {
        move: m => {
          if (m.touches.length > 1) cancel();
        },
        end: up => {
          const q = up.changedTouches[0];
          const step = q ? swipeStep(start, { x: q.clientX, y: q.clientY, t: up.timeStamp }, window.innerWidth) : 0;
          const next = step === 0 ? undefined : tabs[tabs.indexOf(current) + step];
          if (next !== undefined) onSelect(next);
        },
      });
      stop.current = cancel;
    },
  };
};
