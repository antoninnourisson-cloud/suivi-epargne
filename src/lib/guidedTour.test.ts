// @vitest-environment node
// Parcours guidé : proposé une fois, repris, jamais chez qui utilise déjà Pécule (AUDIT-PROD-07).
import { describe, expect, it } from 'vitest';
import { isView } from '../navigation';
import { nextTourState, readGuidedTour, tourAfterFirstAccount, TOUR_STEPS, type GuidedTourState } from './guidedTour';
import { emptyData, migrate } from './schema';

describe('parcours guidé', () => {
  it('six étapes au plus, chacune sur un vrai écran, une phrase chacune', () => {
    expect(TOUR_STEPS.length).toBeLessThanOrEqual(6);
    for (const s of TOUR_STEPS) {
      expect(isView(s.view), s.title).toBe(true);
      expect(s.text.match(/\.(\s|$)/g), s.title).toHaveLength(1);
    }
  });

  it('proposé au premier compte seulement, et une seule fois', () => {
    expect(tourAfterFirstAccount(undefined, 0)).toEqual({ step: 0 });
    // App déjà installée : rien ne s'ouvre.
    expect(tourAfterFirstAccount(undefined, 3)).toBeUndefined();
    // Passé sur un autre appareil, puis tous les comptes supprimés et un nouveau créé.
    expect(tourAfterFirstAccount({ step: 1, done: true }, 0)).toBeUndefined();
  });

  it('étape après étape, puis terminé', () => {
    let state: GuidedTourState = { step: 0 };
    for (let i = 1; i < TOUR_STEPS.length; i++) expect((state = nextTourState(state))).toEqual({ step: i });
    expect(nextTourState(state)).toEqual({ step: TOUR_STEPS.length - 1, done: true });
  });

  it('gardé dans le fichier, donc suivi d’un appareil à l’autre ; illisible : jamais proposé', () => {
    const saved = (guidedTour: unknown) =>
      migrate({ ...emptyData(), config: { ...emptyData().config, guidedTour } }).config.guidedTour;
    expect(saved({ step: 2 })).toEqual({ step: 2 });
    expect(saved({ step: 2, done: true })).toEqual({ step: 2, done: true });
    for (const bad of [{ step: 99 }, { step: 1.5 }, { step: -1 }, 'x', null, {}]) expect(saved(bad)).toBeUndefined();
    expect(readGuidedTour({ step: 0, done: 'oui' })).toEqual({ step: 0 });
  });
});
