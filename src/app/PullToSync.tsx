// Accueil sur téléphone : tirer vers le bas depuis le haut de l'écran relit Drive (remplace le
// rechargement complet que Chrome ferait, voir overscroll-behavior dans AppShell). Le détail de
// la synchronisation (point de l'en-tête) garde son bouton : le geste n'est qu'un raccourci.
import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { haptic } from '../lib/haptics';
import { PULL_TRIGGER, hasOwnGesture } from '../lib/swipe';

interface PullToSyncProps {
  scrollRef: React.RefObject<HTMLElement | null>;
  onSync: () => Promise<void>;
}
/** Le temps de voir que quelque chose s'est passé, même si Drive répond tout de suite. */
const MIN_SPIN_MS = 600;

export const PullToSync: React.FC<PullToSyncProps> = ({ scrollRef, onSync }) => {
  const [pull, setPull] = useState(0);
  const [phase, setPhase] = useState<'idle' | 'busy' | 'done'>('idle');
  const syncRef = useRef(onSync);
  useEffect(() => { syncRef.current = onSync; });

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let start: { x: number; y: number } | null = null;
    let distance = 0;
    let busy = false;
    let gone = false;
    const drop = () => { start = null; distance = 0; setPull(0); };
    const atTop = () => el.scrollTop <= 0 && window.scrollY <= 0;
    const onStart = (e: TouchEvent) => {
      const p = e.touches[0];
      distance = 0;
      start = !busy && e.touches.length === 1 && atTop() && !hasOwnGesture(e.target, el) ? { x: p.clientX, y: p.clientY } : null;
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const dy = e.touches[0].clientY - start.y, dx = Math.abs(e.touches[0].clientX - start.x);
      if (e.touches.length > 1 || !atTop() || dy < -4 || dx > Math.max(12, dy)) { drop(); return; }
      distance = Math.max(0, dy);
      setPull(distance);
    };
    const onEnd = async () => {
      const go = start !== null && distance >= PULL_TRIGGER;
      drop();
      if (!go) return;
      busy = true;
      setPhase('busy');
      haptic('saved');
      await Promise.all([syncRef.current().catch(() => { /* l'en-tête dit l'état de la synchronisation */ }), new Promise(r => setTimeout(r, MIN_SPIN_MS))]);
      busy = false;
      if (!gone) setPhase('done');
    };
    const end = () => { void onEnd(); };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: true });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', drop);
    return () => {
      gone = true;
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', drop);
    };
  }, [scrollRef]);

  const busy = phase === 'busy';
  const ready = pull >= PULL_TRIGGER;
  return (
    <>
      <p role="status" className="sr-only">{busy ? 'Synchronisation…' : phase === 'done' ? 'Synchronisation vérifiée' : ''}</p>
      {(busy || pull > 8) && (
        <div aria-hidden="true" data-testid="pull-to-sync" className="md:hidden fixed inset-x-0 top-16 z-20 flex justify-center pointer-events-none"
          style={{ transform: `translateY(${busy ? 16 : Math.min(pull / 2, 56) - 32}px)`, opacity: busy ? 1 : Math.min(1, pull / PULL_TRIGGER) }}>
          <span className={`flex items-center gap-2 rounded-full px-3 h-10 text-sm font-medium shadow-md ${ready || busy ? 'bg-primary-container text-on-primary-container' : 'bg-surface-container-high text-on-surface'}`}>
            <RefreshCw className={`w-5 h-5 ${busy ? 'animate-spin' : ''}`} style={busy ? undefined : { transform: `rotate(${pull * 2}deg)` }} />
            {busy ? 'Synchronisation…' : ready ? 'Relâchez' : 'Tirez pour synchroniser'}
          </span>
        </div>
      )}
    </>
  );
};
