// Accueil sur téléphone : tirer vers le bas depuis le haut de l'écran relit Drive (remplace le
// rechargement complet que Chrome ferait, voir overscroll-behavior dans index.css). Le détail de
// la synchronisation (point de l'en-tête) garde son bouton : le geste n'est qu'un raccourci.
import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { haptic } from '../lib/haptics';
import { ignore } from '../lib/ignore';
import { PULL_TRIGGER, followTouch, hasOwnGesture } from '../lib/swipe';
import type { RemoteCheck } from '../hooks/portfolio/syncContext';

interface PullToSyncProps {
  scrollRef: React.RefObject<HTMLElement | null>;
  onSync: () => Promise<RemoteCheck>;
}
/** Ce que le geste a donné, mot pour mot : « à jour » seulement quand Drive a répondu (AUDIT-A11Y-04). */
const RESULT: Record<RemoteCheck, string> = {
  same: 'Vérifié : rien de nouveau sur Drive',
  updated: 'Données mises à jour depuis Drive',
  offline: 'Pas de réseau : Drive n’a pas été relu',
  session: 'Reconnectez-vous à Google pour synchroniser',
  conflict: 'Deux versions à départager avant de synchroniser',
  failed: 'Drive n’a pas répondu. Réessayez dans un instant',
  busy: 'Synchronisation déjà en cours',
  none: 'Rien à synchroniser',
};
/** Le temps de lire le résultat quand il demande quelque chose ; « rien de nouveau » s'efface aussitôt. */
const RESULT_MS = 5000;
/** Le temps de voir que quelque chose s'est passé, même si Drive répond tout de suite. */
const MIN_SPIN_MS = 600;

export const PullToSync: React.FC<PullToSyncProps> = ({ scrollRef, onSync }) => {
  const [pull, setPull] = useState(0);
  const [phase, setPhase] = useState<'idle' | 'syncing' | RemoteCheck>('idle');
  const [told, setTold] = useState(false);
  const syncRef = useRef(onSync);
  useEffect(() => {
    syncRef.current = onSync;
  });

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let start: { x: number; y: number } | null = null;
    let distance = 0;
    let busy = false;
    let gone = false;
    let hide: ReturnType<typeof setTimeout> | undefined;
    let stop = () => {};
    const drop = () => {
      stop();
      start = null;
      distance = 0;
      setPull(0);
    };
    const atTop = () => el.scrollTop <= 0 && window.scrollY <= 0;
    const onStart = (e: TouchEvent) => {
      drop();
      const touch = e.touches[0];
      if (busy || !e.target || !touch || e.touches.length !== 1 || !atTop() || hasOwnGesture(e.target, el)) return;
      start = { x: touch.clientX, y: touch.clientY };
      stop = followTouch(e.target, {
        move: onMove,
        end: () => {
          void onEnd();
        },
        cancel: drop,
      });
    };
    const onMove = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (!start || !touch) return;
      const dy = touch.clientY - start.y,
        dx = Math.abs(touch.clientX - start.x);
      if (e.touches.length > 1 || !atTop() || dy < -4 || dx > Math.max(12, dy)) {
        drop();
        return;
      }
      distance = Math.max(0, dy);
      setPull(distance);
    };
    const onEnd = async () => {
      const go = start !== null && distance >= PULL_TRIGGER;
      drop();
      if (!go) return;
      busy = true;
      clearTimeout(hide);
      setTold(false);
      setPhase('syncing');
      haptic('saved');
      const [result] = await Promise.all([
        syncRef.current().catch(ignore<RemoteCheck>("dit par le geste : « Drive n'a pas répondu »", 'failed')),
        new Promise(r => setTimeout(r, MIN_SPIN_MS)),
      ]);
      busy = false;
      if (gone) return;
      setPhase(result);
      if (result === 'same') return;
      setTold(true);
      hide = setTimeout(() => setTold(false), RESULT_MS);
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    return () => {
      gone = true;
      clearTimeout(hide);
      stop();
      el.removeEventListener('touchstart', onStart);
    };
  }, [scrollRef]);

  const busy = phase === 'syncing';
  const ready = pull >= PULL_TRIGGER;
  const result = phase === 'idle' || phase === 'syncing' ? '' : RESULT[phase];
  const tell = told && pull <= 8;
  return (
    <>
      <p role="status" className="sr-only">
        {busy ? 'Synchronisation…' : result}
      </p>
      {(busy || tell || pull > 8) && (
        <div
          aria-hidden="true"
          data-testid="pull-to-sync"
          className="md:hidden fixed inset-x-0 top-16 z-20 flex justify-center pointer-events-none"
          style={{
            transform: `translateY(${busy || tell ? 16 : Math.min(pull / 2, 56) - 32}px)`,
            opacity: busy || tell ? 1 : Math.min(1, pull / PULL_TRIGGER),
          }}
        >
          <span
            className={`flex items-center gap-2 max-w-[calc(100vw-2rem)] rounded-full px-4 min-h-10 py-2 text-sm font-medium shadow-md ${ready || busy || tell ? 'bg-primary-container text-on-primary-container' : 'bg-surface-container-high text-on-surface'}`}
          >
            {!tell && (
              <RefreshCw
                className={`w-5 h-5 shrink-0 ${busy ? 'animate-spin' : ''}`}
                style={busy ? undefined : { transform: `rotate(${pull * 2}deg)` }}
              />
            )}
            {busy ? 'Synchronisation…' : tell ? result : ready ? 'Relâchez' : 'Tirez pour synchroniser'}
          </span>
        </div>
      )}
    </>
  );
};
