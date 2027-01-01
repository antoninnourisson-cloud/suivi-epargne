// Une étape du parcours guidé, en tête du vrai écran : une idée, une phrase, « Passer » à chaque fois. Rien
// ne recouvre l'écran. Ailleurs qu'à l'étape en cours, l'Accueil propose de reprendre (lib/guidedTour).
import React, { useEffect, useRef } from 'react';
import { Compass } from 'lucide-react';
import { nextTourState, TOUR_STEPS, type GuidedTourState } from '../lib/guidedTour';
import { placeOf, samePlace, type Place, type View } from '../navigation';
import { Button } from './ui';

export const GuidedTour: React.FC<{
  state: GuidedTourState;
  place: Place;
  setView: (view: View) => void;
  onChange: (state: GuidedTourState) => void;
}> = ({ state, place, setView, onChange }) => {
  const title = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  // La lecture reprend sur l'étape : après « Suivant », ou à son arrivée, sans interrompre un geste en cours
  // (rien n'a encore la main, ou seulement le titre de l'écran qui vient de s'ouvrir).
  useEffect(() => {
    const busy = document.activeElement?.matches('body, h1, h2') === false;
    if (!moved.current && busy) return;
    moved.current = false;
    title.current?.focus({ preventScroll: true });
  }, [state.step, place]);
  const current = TOUR_STEPS[state.step];
  if (!current) return null;
  const here = samePlace(place, placeOf(current.view));
  if (!here && place.screen !== 'dashboard') return null;
  const last = state.step === TOUR_STEPS.length - 1;
  const advance = () => {
    const next = nextTourState(state);
    moved.current = true;
    onChange(next);
    setView(next.done ? 'dashboard' : (TOUR_STEPS[next.step]?.view ?? 'dashboard'));
  };
  const resume = () => {
    moved.current = true;
    setView(current.view);
  };
  return (
    <section
      aria-labelledby="guided-tour-title"
      className="mb-6 rounded-2xl border border-outline-variant bg-surface-container-low p-4"
    >
      <p className="flex items-start gap-2 text-xs text-on-surface-variant">
        <Compass className="w-4 h-4 shrink-0 text-primary" aria-hidden="true" />
        <span className="min-w-0">
          Parcours guidé · étape {state.step + 1} sur {TOUR_STEPS.length}
        </span>
      </p>
      <h2
        ref={title}
        id="guided-tour-title"
        tabIndex={-1}
        className="mt-2 text-base font-medium text-on-surface break-words outline-none"
      >
        {current.title}
      </h2>
      {here && <p className="mt-1 text-sm text-on-surface-variant break-words">{current.text}</p>}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        {!(here && last) && (
          <Button variant="text" onClick={() => onChange({ ...state, done: true })}>
            Passer
          </Button>
        )}
        <Button variant="tonal" onClick={here ? advance : resume}>
          {!here ? 'Reprendre' : last ? 'Terminer' : 'Suivant'}
        </Button>
      </div>
    </section>
  );
};
