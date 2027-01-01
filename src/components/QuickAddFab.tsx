// Ajout rapide d'un mouvement, à deux endroits selon l'écran :
// - téléphone : bouton flottant au-dessus de la barre du bas (QuickAddFab), qui s'efface
//   quand on fait défiler vers le bas. Son état de défilement vit ici (et non dans App) :
//   faire défiler la page ne redessine donc pas tout l'écran courant ;
// - ordinateur : bouton en tête du menu latéral (QuickAddNavButton), comme le bouton
//   d'action d'un tiroir de navigation Material 3. Il ne recouvre ainsi aucun champ.
import React, { useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import type { Place } from '../navigation';
import { clearRise, type Box } from '../lib/clearSpot';
import { Button } from './Button';

/**
 * Endroits avec bouton flottant (téléphone). Ailleurs, l'action principale est déjà un ajout ou un
 * enregistrement (Actualiser, Pilotage, Dons), ou l'écran se lit seulement (Analyses, Calendrier,
 * Comptes › Parents, Paramètres) : le bouton y cacherait des chiffres pour rien.
 */
const SHOWN_ON: ReadonlySet<string> = new Set(['dashboard', 'balances', 'movements']);
/**
 * Listes pleine largeur : aucun coin libre à l'ouverture. Leur en-tête porte le bouton
 * (QuickAddPageButton) ; celui qui flotte n'apparaît qu'une fois l'en-tête sorti de l'écran.
 */
const IN_PAGE: ReadonlySet<string> = new Set(['balances', 'movements']);

const keyOf = (place: Place): string => place.tab ?? place.screen;
export const showQuickAddFab = (place: Place): boolean => SHOWN_ON.has(keyOf(place));
export const quickAddInPage = (place: Place): boolean => IN_PAGE.has(keyOf(place));

const LABEL = 'Ajouter un mouvement';
/** Hauteur défilée, en px, sous laquelle on est encore « en haut de page ». */
const TOP = 80;
/** Au plus, en px : au-delà, le bouton quitterait le bas de l'écran, où le pouce l'attend. */
const MAX_RISE = 200;

/** Ce qu'un bouton flottant ne doit pas cacher : les actions, et les textes où il y a un chiffre. */
const obstaclesOf = (root: HTMLElement): Box[] => {
  const out: Box[] = [...root.querySelectorAll('button, a[href], input')].map(e => e.getBoundingClientRect());
  const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = texts.nextNode(); n; n = texts.nextNode()) {
    if (!/\d/.test(n.textContent ?? '')) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    out.push(...range.getClientRects());
  }
  return out.filter(b => b.right > b.left && b.bottom > b.top);
};

/**
 * De combien remonter le bouton à l'ouverture d'un écran. Recalculé pendant que l'écran se remplit,
 * puis plus du tout dès le premier geste : rien ne se déplace sous le doigt.
 */
const useClearRise = (
  rootRef: React.RefObject<HTMLElement | null>,
  buttonRef: React.RefObject<HTMLElement | null>,
  resetKey: string,
  active: boolean,
): number => {
  const [rise, setRise] = useState(0);
  useEffect(() => {
    const root = rootRef.current;
    const button = buttonRef.current;
    const content = root?.firstElementChild;
    setRise(0);
    if (!active || !root || !button || !content || typeof ResizeObserver === 'undefined') return;
    const place = () => {
      // Place habituelle du bouton, sans le décalage en cours.
      const size = button.offsetHeight;
      const top = button.offsetTop;
      const left = button.offsetLeft;
      if (size > 0)
        setRise(clearRise({ left, right: left + size, top, bottom: top + size }, obstaclesOf(root), MAX_RISE));
    };
    const observer = new ResizeObserver(place);
    observer.observe(content);
    const gestures = ['pointerdown', 'keydown', 'wheel', 'scroll'] as const;
    const stop = (e: Event) => {
      observer.disconnect();
      if (e.type === 'scroll') setRise(0);
    };
    for (const g of gestures) window.addEventListener(g, stop, { passive: true });
    return () => {
      observer.disconnect();
      for (const g of gestures) window.removeEventListener(g, stop);
    };
  }, [rootRef, buttonRef, resetKey, active]);
  return rise;
};

export const QuickAddFab: React.FC<{
  scrollRef: React.RefObject<HTMLElement | null>;
  resetKey: string;
  onClick: () => void;
  /** L'écran a déjà le bouton dans son en-tête : rien ne flotte tant qu'on est en haut. */
  inPage?: boolean;
}> = ({ scrollRef, resetKey, onClick, inPage = false }) => {
  // En haut de page, c'est l'écran qui décide ; plus bas, le sens du défilement.
  const [scroll, setScroll] = useState({ top: true, down: false });
  const hidden = scroll.top ? inPage : scroll.down;
  const last = useRef(0);
  const button = useRef<HTMLButtonElement>(null);
  const rise = useClearRise(scrollRef, button, resetKey, !inPage);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    // Sur téléphone, c'est la page (document) qui défile ; sur ordinateur, <main>. On suit les deux.
    const read = () => Math.max(el.scrollTop, document.scrollingElement?.scrollTop ?? 0);
    last.current = read();
    setScroll({ top: last.current <= TOP, down: false });
    const onScroll = () => {
      const y = read();
      const top = y <= TOP;
      const delta = y - last.current;
      setScroll(s => {
        const down = top ? false : Math.abs(delta) > 8 ? delta > 0 : s.down;
        return s.top === top && s.down === down ? s : { top, down };
      });
      last.current = y;
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      window.removeEventListener('scroll', onScroll);
    };
  }, [scrollRef, resetKey]);
  return (
    <button
      ref={button}
      type="button"
      onClick={onClick}
      style={rise > 0 && !hidden ? { translate: `0 ${-rise}px` } : undefined}
      // Replié : le bouton est invisible, il ne doit donc plus être atteignable (Tab, TalkBack).
      inert={hidden}
      aria-hidden={hidden || undefined}
      tabIndex={hidden ? -1 : undefined}
      // Toujours réduit à son icône : plus large, il cachait un chiffre à l'ouverture.
      aria-label={LABEL}
      className={`md:hidden fixed bottom-[calc(6rem+env(safe-area-inset-bottom))] right-4 z-40 h-14 w-14 justify-center rounded-2xl bg-primary-container text-on-primary-container shadow-lg hover:shadow-xl flex items-center transition-all duration-300 ${hidden ? 'translate-y-28 opacity-0 pointer-events-none' : ''}`}
    >
      <Plus className="w-6 h-6" aria-hidden="true" />
    </button>
  );
};

/** Bouton d'action du menu latéral (ordinateur) : toujours au même endroit, jamais sur un champ. */
export const QuickAddNavButton: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="h-14 pl-4 pr-5 rounded-2xl bg-primary-container text-on-primary-container shadow-sm hover:shadow-md inline-flex items-center gap-3 text-sm font-medium transition-shadow"
  >
    <Plus className="w-6 h-6" aria-hidden="true" /> {LABEL}
  </button>
);

/** Le même ajout dans l'en-tête d'une liste (téléphone) : sur ordinateur, le menu latéral l'a déjà. */
export const QuickAddPageButton: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  <Button variant="tonal" onClick={onClick} aria-label={LABEL} className="md:hidden">
    <Plus className="w-4 h-4" aria-hidden="true" /> Mouvement
  </Button>
);
