// @vitest-environment jsdom
// Parcours guidé : passé, repris, terminé ; la lecture suit l'étape (AUDIT-PROD-07).
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TOUR_STEPS, type GuidedTourState } from '../lib/guidedTour';
import { must } from '../lib/must';
import { placeOf, type Place } from '../navigation';
import { GuidedTour } from './GuidedTour';

const Host = ({ at, from = { step: 0 } }: { at: Place; from?: GuidedTourState }) => {
  const [place, setPlace] = useState(at);
  const [state, setState] = useState(from);
  return (
    <>
      <output>{JSON.stringify({ state, screen: place.screen })}</output>
      {!state.done && (
        <GuidedTour state={state} place={place} setView={v => setPlace(placeOf(v))} onChange={setState} />
      )}
    </>
  );
};
const button = (name: string) => screen.getByRole('button', { name });
const now = () => JSON.parse(screen.getByRole('status').textContent) as { state: GuidedTourState; screen: string };

afterEach(cleanup);

describe('parcours guidé', () => {
  it('de la première à la dernière étape : chaque étape sur son écran, titre lu, « Passer » toujours là', () => {
    render(<Host at={placeOf('accounts')} />);
    for (const [i, step] of TOUR_STEPS.entries()) {
      const title = screen.getByRole('heading', { name: step.title });
      expect(document.activeElement, step.title).toBe(title);
      expect(screen.getByText(`Parcours guidé · étape ${i + 1} sur ${TOUR_STEPS.length}`)).toBeTruthy();
      expect(screen.getByText(step.text)).toBeTruthy();
      expect(now().screen).toBe(placeOf(step.view).screen);
      const last = i === TOUR_STEPS.length - 1;
      if (!last) expect(button('Passer')).toBeTruthy();
      fireEvent.click(button(last ? 'Terminer' : 'Suivant'));
    }
    expect(now()).toEqual({ state: { step: TOUR_STEPS.length - 1, done: true }, screen: 'dashboard' });
  });

  it('interrompu : l’Accueil propose de reprendre à la même étape ; ailleurs, rien ne s’affiche', () => {
    render(<Host at={placeOf('dashboard')} from={{ step: 2 }} />);
    const step = must(TOUR_STEPS[2], 'étape 3');
    expect(screen.queryByText(step.text)).toBeNull();
    fireEvent.click(button('Reprendre'));
    expect(screen.getByText(step.text)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: step.title }));
    cleanup();
    render(<Host at={placeOf('donations')} from={{ step: 2 }} />);
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('« Passer » : plus rien', () => {
    render(<Host at={placeOf('accounts')} />);
    fireEvent.click(button('Passer'));
    expect(now().state).toEqual({ step: 0, done: true });
  });
});
