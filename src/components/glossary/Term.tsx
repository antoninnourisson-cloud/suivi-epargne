// Mot expliqué dans une phrase : souligné en pointillé. Toucher, clic ou Entrée ouvre sa feuille ; à la
// souris, la règle s'affiche au survol, sans rien ouvrir. Un mot n'est souligné qu'une fois par écran.
// Pas de zone de toucher élargie : elle couvrirait le mot voisin.
import React, { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { WordId } from '../../lib/glossary';
import { ignore } from '../../lib/ignore';
import { GlossaryContext } from './glossaryContext';

const HOVER_MS = 300;

export const Term: React.FC<{ id: WordId; children: React.ReactNode }> = ({ id, children }) => {
  const open = useContext(GlossaryContext);
  const tipId = useId();
  const [tip, setTip] = useState<{ rule: string; toLeft: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const hide = () => {
    clearTimeout(timer.current);
    setTip(null);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  // Échap ferme la bulle sans fermer la feuille où se trouve le mot. Écouté dès que la bulle est là
  // (`useLayoutEffect`) : un instant plus tard, Échap fermerait la feuille.
  const shown = tip !== null;
  useLayoutEffect(() => {
    if (!shown) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setTip(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [shown]);
  if (!open) return <>{children}</>;

  const show = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      // Chargé au premier survol : le lexique et ses calculs ne pèsent pas sur l'ouverture de l'app.
      import('../../lib/glossary')
        .then(({ findWord }) => {
          const word = findWord(id);
          const wrap = wrapRef.current;
          if (!word || !wrap?.matches(':hover')) return;
          setTip({ rule: word.rule, toLeft: wrap.getBoundingClientRect().left > window.innerWidth / 2 });
        })
        .catch(ignore('bulle au survol non chargée : toucher le mot ouvre toujours la feuille'));
    }, HOVER_MS);
  };
  return (
    <span ref={wrapRef} className="relative" onPointerEnter={show} onPointerLeave={hide}>
      <button
        type="button"
        data-word={id}
        aria-haspopup="dialog"
        aria-describedby={tip ? tipId : undefined}
        onClick={() => {
          hide();
          open(id);
        }}
        className="inline text-left font-[inherit] underline decoration-dotted decoration-from-font underline-offset-4 hover:decoration-solid"
      >
        {children}
      </button>
      {tip && (
        <span
          role="tooltip"
          id={tipId}
          className={`absolute top-full z-20 w-72 max-w-[80vw] pt-1 ${tip.toLeft ? 'right-0' : 'left-0'}`}
        >
          <span className="block rounded-xl bg-inverse-surface p-3 text-left text-xs font-normal text-inverse-on-surface">
            {tip.rule}
          </span>
        </span>
      )}
    </span>
  );
};
