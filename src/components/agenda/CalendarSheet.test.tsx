// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { makeDoc } from '../../test/factories';
import { calendarDates } from '../../lib/calendarLinks';
import { CalendarSheet } from './CalendarSheet';

afterEach(cleanup);

describe('CalendarSheet', () => {
  it('n’est jamais vide : même sans compte, la déclaration de revenus est à venir, chaque jour de l’année', () => {
    const doc = makeDoc({ accounts: [] });
    for (let day = 0; day < 366; day++) {
      const today = new Date(2028, 0, 1 + day, 12);
      expect(calendarDates(doc, today).length, today.toDateString()).toBeGreaterThan(0);
    }
  });

  it('une date touchée s’ouvre chez Google et se dit « déjà ouvert »', () => {
    render(<CalendarSheet data={makeDoc({ accounts: [] })} today={new Date(2027, 1, 12, 12)} onClose={() => {}} />);
    const link = screen.getByRole('link', { name: /Déclaration des revenus 2026/ });
    expect(link.getAttribute('href')).toMatch(/^https:\/\/calendar\.google\.com\//);
    fireEvent.click(link);
    expect(link.textContent).toContain('déjà ouvert');
  });
});
