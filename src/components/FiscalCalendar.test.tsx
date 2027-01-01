// @vitest-environment jsdom
// Calendrier fiscal : « Bloqué » et le cadenas réservés à ce qui ne peut pas sortir (AUDIT-UX-12).
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { makeAccount, makeMovement } from '../test/factories';
import { AccountType, type SavingsAccount } from '../types';
import { FiscalCalendar } from './FiscalCalendar';

const flat = (e: HTMLElement) => (e.textContent ?? '').replace(/\s/g, ' ');
const show = (...accounts: SavingsAccount[]) =>
  render(<FiscalCalendar accounts={accounts} fiscalConfig={DEFAULT_FISCAL_CONFIG} />);
const cardOf = (name: string) => {
  const card = screen.getByRole('heading', { name }).closest('li');
  if (!card) throw new Error(`carte ${name} absente`);
  return card;
};

describe('Calendrier fiscal', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(2026, 9, 15, 12) });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  const av = makeAccount({
    id: 'av',
    name: 'Contrat Avenir',
    type: AccountType.ASSURANCE_VIE,
    openingDate: '2024-06-15',
    totalAmount: 1500,
    ownedAmount: 1500,
  });
  const pea = makeAccount({ id: 'pea', name: 'PEA', type: AccountType.PEA, openingDate: '2023-01-10' });
  const pee = makeAccount({
    id: 'pee',
    name: 'PEE',
    type: AccountType.PEE,
    openingDate: '2020-01-10',
    ownedAmount: 500,
    movements: [makeMovement({ id: 'm', date: '2023-04-20', amount: 500 })],
  });

  it('assurance vie et PEA récents : retirables avec impôt, jamais « Bloqué »', () => {
    show(av, pea);
    for (const name of ['Contrat Avenir', 'PEA']) {
      const card = cardOf(name);
      expect(within(card).getByText('Retirable avec impôt')).toBeTruthy();
      expect(card.querySelector('.lucide-lock')).toBeNull();
    }
    expect(document.body.textContent).not.toMatch(/bloqué/i);
    // Le type n'est écrit que si le nom ne le dit pas.
    expect(flat(cardOf('Contrat Avenir'))).toContain('Assurance vie');
    expect(within(cardOf('PEA')).queryAllByText('PEA')).toHaveLength(1);
  });

  it('épargne salariale : bloquée, avec son cadenas, sa date et ce qui se libère', () => {
    show(av, pee);
    const card = cardOf('PEE');
    expect(within(card).getByText('Bloqué')).toBeTruthy();
    expect(card.querySelector('.lucide-lock')).not.toBeNull();
    expect(flat(card)).toMatch(/2028, dans 1 an et 7 mois$/);
    expect(flat(document.body)).toContain('500 € seront débloqués le 20 avril 2028 (PEE).');
  });

  it('échéance passée, puis aucun compte concerné', () => {
    const { unmount } = show({ ...pea, openingDate: '2015-01-10' });
    expect(within(cardOf('PEA')).getByText('Sans surcoût')).toBeTruthy();
    expect(screen.getByText('Tout peut être retiré sans surcoût.')).toBeTruthy();
    unmount();
    show();
    expect(screen.getByText("Aucune échéance pour l'instant")).toBeTruthy();
  });
});
