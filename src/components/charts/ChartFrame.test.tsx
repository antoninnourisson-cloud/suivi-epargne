// @vitest-environment jsdom
// La page s'affiche avant le tracé d'un graphique (lot 5.4).
import { render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { ChartFrame } from './ChartFrame';

const frame = (
  <ChartFrame summary="Votre part monte." table={<p>Tableau</p>}>
    <p>Tracé</p>
  </ChartFrame>
);

it('écrit la synthèse au premier affichage, puis dessine le graphique dans sa place réservée', () => {
  const first = renderToStaticMarkup(frame);
  expect(first).toContain('Votre part monte.');
  expect(first).toContain('h-72');
  expect(first).not.toContain('Tracé');
  render(frame);
  screen.getByText('Tracé');
});
