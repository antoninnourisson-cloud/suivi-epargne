// @vitest-environment jsdom
// Carte « Avant la paie » : la phrase, l'alerte sous le plancher, le solde trop ancien.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { emptyData } from '../../lib/schema';
import { AccountType, type GlobalAppData, type Subscription } from '../../types';
import { LowPointCard } from './LowPointCard';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2027, 0, 4, 12));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const text = () => (screen.getByTestId('low-point').textContent ?? '').replace(/[\u00a0\u202f]/g, ' ');
const doc = (balance: number, checked = '2027-01-03', floor?: number): GlobalAppData => {
  const d = emptyData();
  return {
    ...d,
    config: { ...d.config, paydayDay: 27, lowPointFloor: floor },
    accounts: [
      {
        id: 'cc',
        name: 'Compte courant',
        type: AccountType.COMPTE_COURANT,
        institution: 'B',
        totalAmount: balance,
        ownedAmount: balance,
        parentalCapital: 0,
        movements: [],
        balanceCheckedAt: checked,
      },
    ],
    subscriptions: [
      {
        id: 's',
        name: 'Assurance',
        amount: 120,
        frequency: 'monthly',
        anchorDate: '2026-11-24',
        active: true,
      } as Subscription,
    ],
  };
};
const show = (d: GlobalAppData) => {
  const p = { onFloor: vi.fn(), onUpdateBalance: vi.fn(), onConfirmBalance: vi.fn() };
  render(<LowPointCard doc={d} {...p} />);
  return p;
};

describe('LowPointCard', () => {
  it('annonce le plus bas, sa date et ce qui n’est pas connu', () => {
    show(doc(232));
    expect(text()).toContain('Le plus bas sera 112 € le 24 janvier, 3 jours avant la paie.');
    expect(text()).toContain('Vos achats par carte ne sont pas connus');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('sous le plancher choisi, ou en découvert : prévient', () => {
    show(doc(232, '2027-01-03', 150));
    expect(screen.getByRole('status').textContent?.replace(/[\u00a0\u202f]/g, ' ')).toBe(
      'Sous votre plancher de 150 €.',
    );
    cleanup();
    show(doc(100));
    expect(screen.getByRole('status').textContent).toBe('Ce serait un découvert.');
  });

  it('le plancher se règle dans « Ce qui est compté »', () => {
    const p = show(doc(232));
    fireEvent.click(screen.getByRole('button', { name: /Ce qui est compté/ }));
    fireEvent.change(screen.getByLabelText('Me prévenir sous'), { target: { value: '200' } });
    expect(p.onFloor).toHaveBeenLastCalledWith(200);
  });

  it('virement fait après le solde noté : encore retiré, et la ligne dit pourquoi (AUDIT-FIN-18)', () => {
    const d = doc(1000, '2027-01-02');
    show({
      ...d,
      pays: [
        {
          id: 'p',
          receivedOn: '2026-12-24',
          savingsMonth: '2027-01',
          amount: 2000,
          lines: [{ key: 't:loyer', label: 'Loyer', amount: 800, kind: 'transfer' }],
          done: { 't:loyer': { amount: 800, on: '2027-01-03' } },
        },
      ],
    });
    expect(text()).toContain('Le plus bas sera 80 € le 24 janvier');
    fireEvent.click(screen.getByRole('button', { name: /Ce qui est compté/ }));
    expect(text()).toMatch(/Loyer · fait le 3 janvier, pas encore dans ce solde/);
  });

  it('coché le même jour que le solde : le doute est dit, et un bouton le lève (AUDIT-FIN-18)', () => {
    const d = doc(1000, '2027-01-04');
    const accounts = [{ ...d.accounts[0], balanceNotedAt: '2027-01-04T08:00:00.000Z' }];
    const done = { 't:loyer': { amount: 800, on: '2027-01-04', at: '2027-01-04T10:00:00.000Z' } };
    const p = show({
      ...d,
      accounts,
      pays: [
        {
          id: 'p',
          receivedOn: '2026-12-24',
          savingsMonth: '2027-01',
          amount: 2000,
          lines: [{ key: 't:loyer', label: 'Loyer', amount: 800, kind: 'transfer' }],
          done,
        },
      ],
    });
    expect(text()).toContain('Le plus bas sera 80 €');
    expect(text()).toContain('Retiré en plus, car coché depuis ce solde : Loyer.');
    fireEvent.click(screen.getByRole('button', { name: 'Oui, déjà compté' }));
    expect(p.onConfirmBalance).toHaveBeenCalledWith(accounts[0]);
    fireEvent.click(screen.getByRole('button', { name: /Ce qui est compté/ }));
    expect(text()).toMatch(/Loyer · fait le 4 janvier, peut-être déjà dans ce solde/);
  });

  it('solde trop ancien : pas de chiffre, un bouton pour le noter', () => {
    const p = show(doc(232, '2026-12-01'));
    expect(text()).not.toContain('Le plus bas');
    fireEvent.click(screen.getByRole('button', { name: 'Noter le solde' }));
    expect(p.onUpdateBalance).toHaveBeenCalled();
  });
});
