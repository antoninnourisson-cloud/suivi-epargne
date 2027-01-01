// @vitest-environment jsdom
// Attente d'un écran : trois formes, muettes, et une pour chaque écran (AUDIT-UX-31).
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { skeletonOf } from '../app/skeletons';
import { ScreenSkeleton } from './ScreenSkeleton';

afterEach(cleanup);

it.each(['figure', 'list', 'form'] as const)('%s : un dessin sans texte ni action', kind => {
  const { container } = render(<ScreenSkeleton kind={kind} />);
  expect(container.firstElementChild?.getAttribute('aria-hidden')).toBe('true');
  expect(container.textContent).toBe('');
  expect(container.querySelector('button, a, input')).toBeNull();
});

it('un chiffre, une liste ou un formulaire, selon l’écran qui arrive', () => {
  expect(skeletonOf({ screen: 'dashboard' })).toBe('figure');
  expect(skeletonOf({ screen: 'accounts', tab: 'movements' })).toBe('list');
  expect(skeletonOf({ screen: 'settings' })).toBe('form');
});
