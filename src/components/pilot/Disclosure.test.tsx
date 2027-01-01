// @vitest-environment jsdom
// La valeur d'un réglage replié se lit aussi au téléphone, sans être coupée (AUDIT-UX-06).
import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Disclosure } from './Disclosure';

afterEach(cleanup);

it('écrit le résumé quelle que soit la largeur, dans le nom du bouton', () => {
  render(
    <Disclosure title="Virements fixes" summary="821 € par mois">
      Détail
    </Disclosure>,
  );
  const button = screen.getByRole('button', { name: /^Virements fixes ?, ?821 € par mois$/ });
  expect(button.getAttribute('aria-expanded')).toBe('false');
  const summary = screen.getByText('821 € par mois');
  for (let e: HTMLElement | null = summary; e && e !== button; e = e.parentElement)
    expect(e.className).not.toMatch(/\bhidden\b|truncate/);
});
