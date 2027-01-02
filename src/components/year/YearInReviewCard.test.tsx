// @vitest-environment jsdom
// Une seule entrée pour l'année : plein écran sur téléphone, feuille sur ordinateur.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { makeAccount, makeDoc, makeMovement } from '../../test/factories';
import { YearInReviewCard } from './YearInReviewCard';
import { peekRequestedYear, requestYearReview } from './yearRequest';

const data = makeDoc({
  accounts: [
    makeAccount({
      totalAmount: 1500,
      ownedAmount: 1500,
      movements: [makeMovement({ id: 'm1', date: '2026-03-10', amount: 500, type: 'IN' })],
    }),
  ],
});
const screenIs = (phone: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: phone && query.includes('max-width'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2027, 0, 12, 12));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('YearInReviewCard', () => {
  it.each([
    { phone: true, pages: true },
    { phone: false, pages: false },
  ])('téléphone : $phone, pages plein écran : $pages', ({ phone, pages }) => {
    screenIs(phone);
    render(<YearInReviewCard data={data} />);
    fireEvent.click(screen.getByRole('button', { name: /Voir votre année 2026/ }));
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Page suivante|Suivant/ }) !== null).toBe(pages);
  });

  it('année demandée avant que l’écran soit chargé : ouverte à son arrivée, une seule fois', () => {
    screenIs(false);
    requestYearReview(2026);
    const first = render(<YearInReviewCard data={data} />);
    expect(screen.getByRole('dialog', { name: 'Votre année 2026' })).toBeTruthy();
    expect(peekRequestedYear()).toBeNull();
    first.unmount();
    render(<YearInReviewCard data={data} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
