// @vitest-environment jsdom
// Carte « Avant la paie » : la phrase, l'alerte sous le plancher, le solde trop ancien.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { emptyData } from '../../lib/schema';
import { AccountType, type GlobalAppData, type Subscription } from '../../types';
import { LowPointCard } from './LowPointCard';

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2027, 0, 4, 12)); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
const text = () => (screen.getByTestId('low-point').textContent ?? '').replace(/[\u00a0\u202f]/g, ' ');
const doc = (balance: number, checked = '2027-01-03', floor?: number): GlobalAppData => {
  const d = emptyData();
  return {
    ...d, config: { ...d.config, paydayDay: 27, lowPointFloor: floor },
    accounts: [{ id: 'cc', name: 'Compte courant', type: AccountType.COMPTE_COURANT, institution: 'B', totalAmount: balance, ownedAmount: balance, parentalCapital: 0, movements: [], balanceCheckedAt: checked }],
    subscriptions: [{ id: 's', name: 'Assurance', amount: 120, frequency: 'monthly', anchorDate: '2026-11-24', active: true } as Subscription],
  };
};
const show = (d: GlobalAppData) => { const p = { onFloor: vi.fn(), onUpdateBalance: vi.fn() }; render(<LowPointCard doc={d} {...p} />); return p; };

describe('LowPointCard', () => {
  it('annonce le plus bas, sa date et ce qui n’est pas connu', () => {
    show(doc(232));
    expect(text()).toContain('Le plus bas sera 112 € le 24 janvier, 3 jours avant la paie.');
    expect(text()).toContain('Vos achats par carte ne sont pas connus');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('sous le plancher choisi, ou en découvert : prévient', () => {
    show(doc(232, '2027-01-03', 150));
    expect(screen.getByRole('status').textContent?.replace(/[\u00a0\u202f]/g, ' ')).toBe('Sous votre plancher de 150 €.');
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

  it('solde trop ancien : pas de chiffre, un bouton pour le noter', () => {
    const p = show(doc(232, '2026-12-01'));
    expect(text()).not.toContain('Le plus bas');
    fireEvent.click(screen.getByRole('button', { name: 'Noter le solde' }));
    expect(p.onUpdateBalance).toHaveBeenCalled();
  });
});
