// « Votre année » en plein écran : une page à la fois, un grand chiffre, une phrase. On avance d'un
// appui (à gauche pour revenir), avec les boutons ou les flèches du clavier. Rien ne défile tout
// seul. Le même contenu se lit d'un trait dans la feuille (YearInReviewSheet).
import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Share2, X } from 'lucide-react';
import type { YearInReview } from '../../lib/yearReview';
import { Modal } from '../Modal';
import { Button, IconButton } from '../ui';
import { must } from '../../lib/must';

const TONES = [
  'bg-primary-container text-on-primary-container',
  'bg-tertiary-container text-on-tertiary-container',
  'bg-secondary-container text-on-secondary-container',
];

interface Props {
  story: YearInReview;
  onClose: () => void;
  onShare?: () => void;
}

const Pages: React.FC<Props> = ({ story, onClose, onShare }) => {
  const [index, setIndex] = useState(0);
  const last = story.pages.length - 1;
  const page = must(story.pages[index], 'page du récit');
  const go = (delta: number) => setIndex(i => Math.min(last, Math.max(0, i + delta)));
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      setIndex(i => Math.min(last, Math.max(0, i + (e.key === 'ArrowRight' ? 1 : -1))));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [last]);
  const onTap = (e: React.MouseEvent) => {
    const box = rootRef.current?.getBoundingClientRect();
    if (box) go(e.clientX < box.left + box.width / 3 ? -1 : 1);
  };
  return (
    <div
      ref={rootRef}
      className={`h-dvh sm:h-160 flex flex-col p-5 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-[calc(1.25rem+env(safe-area-inset-bottom))] transition-colors ${TONES[index % TONES.length]}`}
    >
      <div className="flex gap-1" aria-hidden="true">
        {story.pages.map((p, i) => (
          <span key={p.id} className={`h-1 flex-1 rounded-full bg-current ${i <= index ? '' : 'opacity-25'}`} />
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between gap-3">
        <h2 className="text-base font-medium">Votre année {story.year}</h2>
        <IconButton icon={X} label="Fermer" onClick={onClose} className="-mr-3 text-current!" />
      </div>
      {/* L'appui sur la page double les boutons du bas, qui servent au clavier et aux lecteurs d'écran. */}
      <div
        onClick={onTap}
        data-testid="year-story-page"
        className="flex-1 min-h-0 overflow-y-auto flex flex-col cursor-pointer select-none"
      >
        <div role="status" className="my-auto py-4">
          <p className="text-lg">
            <span className="sr-only">{`Page ${index + 1} sur ${last + 1} : `}</span>
            {page.label}
          </p>
          <p className="mt-2 text-[clamp(2.5rem,13vw,4rem)] leading-tight font-normal tracking-tight tabular-nums wrap-break-word">
            {page.value}
          </p>
          <p className="mt-4 text-lg leading-7">{page.text}</p>
          {page.items && page.items.length > 0 && (
            <ul className="mt-4 space-y-1 text-base">
              {page.items.map(t => (
                <li key={t}>· {t}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="flex items-center justify-between gap-2">
        <Button variant="text" className="h-12! -ml-3 text-current!" disabled={index === 0} onClick={() => go(-1)}>
          <ChevronLeft className="w-4 h-4" aria-hidden="true" /> Précédent
        </Button>
        {index < last ? (
          <Button variant="filled" className="h-12!" onClick={() => go(1)}>
            Suivant <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </Button>
        ) : onShare ? (
          <Button variant="filled" className="h-12!" onClick={onShare}>
            <Share2 className="w-4 h-4" aria-hidden="true" /> Partager sans montant
          </Button>
        ) : (
          <Button variant="filled" className="h-12!" onClick={onClose}>
            Terminer
          </Button>
        )}
      </div>
    </div>
  );
};

export const YearStory: React.FC<Props & { open: boolean }> = ({ open, ...props }) => (
  <Modal
    open={open && props.story.pages.length > 0}
    onClose={props.onClose}
    label={`Votre année ${props.story.year}, page par page`}
    variant="page"
    className="max-w-md p-0 overflow-hidden"
  >
    <Pages {...props} />
  </Modal>
);
