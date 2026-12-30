// @vitest-environment jsdom
// Accueil : deux endroits qui parlent du même livret donnent le même mois.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Dashboard } from './Dashboard';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { AccountType, type SavingsAccount } from '../types';

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 30, 10) }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

const plain = () => document.body.textContent!.replace(/\s/g, ' ');

describe('Accueil', () => {
  it('restitution pas encore datée : l\'alerte et « Vos jalons » prévoient le même mois pour le livret plein', () => {
    const accounts: SavingsAccount[] = [{
      id: 'la', name: 'Livret A', type: AccountType.LIVRET_A, institution: 'B', ownedAmount: 14000, parentalCapital: 8000, totalAmount: 22000, interestRate: 0, ceiling: 22950,
      movements: [{ id: 'm', date: '2026-12-02', amount: 600, label: 'Versement', type: 'IN' }],
    }];
    render(<Dashboard accounts={accounts} history={[]} fiscalConfig={DEFAULT_FISCAL_CONFIG} onDeleteAccount={() => undefined} monthPlan={1500} />);
    fireEvent.click(screen.getByRole('button', { name: /^Voir tout/ }));
    const month = /Votre Livret A sera plein vers ([a-zéû]+ \d{4})/.exec(plain())?.[1];
    expect(month).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Voir vos jalons' }));
    expect(screen.getByRole('dialog').textContent!.replace(/\s/g, ' ')).toContain(month);
  });
});
