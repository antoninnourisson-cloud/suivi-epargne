// @vitest-environment jsdom
// « Cette épargne est entièrement la vôtre » : une fois, après la restitution, et jamais avant.
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AccountType, type ParentalRestitution, type SavingsAccount } from '../types';
import { SoloWelcomeHost } from './SoloWelcomeHost';

const livret = (parentalCapital = 0): SavingsAccount => ({
  id: 'la',
  name: 'Livret A',
  type: AccountType.LIVRET_A,
  institution: 'Banque',
  totalAmount: 8000 + parentalCapital,
  ownedAmount: 8000,
  parentalCapital,
  movements: [],
});
const restitution: ParentalRestitution = {
  plannedDate: '2027-01-01',
  done: {
    date: '2027-01-02',
    accounts: [{ accountId: 'la', name: 'Livret A', amount: 7000 }],
    interestsOffered: [{ year: 2026, amount: 121.5 }],
  },
};

describe('SoloWelcomeHost', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 0, 3, 10));
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('première ouverture après la restitution : ce qui est rendu, ce qui reste ; plus rien ensuite', async () => {
    const { unmount } = render(<SoloWelcomeHost restitution={restitution} accounts={[livret()]} />);
    const page = await screen.findByRole('dialog', { name: 'Cette épargne est entièrement la vôtre' });
    expect(page.textContent).toMatch(/8\s000\s€/);
    expect(page.textContent).toMatch(
      /Le 2 janvier, vous avez rendu 7\s000\s€ à vos parents\. Les intérêts de leur capital en 2026, 121,50\s€, vous restent\./,
    );
    fireEvent.click(screen.getByRole('button', { name: "C'est parti" }));
    expect(screen.queryByRole('dialog')).toBeNull();
    unmount();
    render(<SoloWelcomeHost restitution={restitution} accounts={[livret()]} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it("argent gardé : la même page, sans parler d'argent rendu ni de place libérée", async () => {
    const kept: ParentalRestitution = { done: { ...restitution.done!, kept: true } };
    render(<SoloWelcomeHost restitution={kept} accounts={[livret()]} />);
    const page = await screen.findByRole('dialog', { name: 'Cette épargne est entièrement la vôtre' });
    expect(page.textContent).toMatch(/Le 2 janvier, vos parents vous ont laissé 7\s000\s€\./);
    expect(page.textContent).not.toMatch(/rendu|place sur vos livrets/);
  });

  it("retrait en cours d'année : les intérêts de toutes les années du relevé", async () => {
    const both = {
      ...restitution,
      done: {
        ...restitution.done!,
        interestsOffered: [
          { year: 2026, amount: 121.5 },
          { year: 2027, amount: 5 },
        ],
      },
    };
    render(<SoloWelcomeHost restitution={both} accounts={[livret()]} />);
    expect((await screen.findByRole('dialog')).textContent).toMatch(
      /Les intérêts de leur capital en 2026 et 2027, 126,50\s€, vous restent\./,
    );
  });

  it('rien avant la restitution, ni avec un reste de capital, ni sur un appareil neuf des mois après', () => {
    const nothing = (r: ParentalRestitution | undefined, accounts: SavingsAccount[]) => {
      const { container, unmount } = render(<SoloWelcomeHost restitution={r} accounts={accounts} />);
      expect(container.innerHTML).toBe('');
      expect(screen.queryByRole('dialog')).toBeNull();
      unmount();
    };
    nothing(undefined, [livret()]);
    nothing({ plannedDate: '2027-01-01' }, [livret(7000)]);
    nothing(restitution, [livret(500)]);
    vi.setSystemTime(new Date(2027, 5, 1, 10));
    nothing(restitution, [livret()]);
  });
});
