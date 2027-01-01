// @vitest-environment jsdom
// Garde-fous des saisies de montants dans RecurringManager et SplitProjectionCard (AUDIT-BUG-02) :
// un seul composant NumberInput, refus explicite de « 1.250 », « -5 », « abc » et vide.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RecurringManager } from './RecurringManager';
import { SplitProjectionCard } from './SplitProjectionCard';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { AccountType, type SavingsAccount } from '../types';
import { ToastContext } from './Toast';

afterEach(cleanup);

const accounts: SavingsAccount[] = [
  {
    id: 'la',
    name: 'Livret A',
    institution: 'B',
    type: AccountType.LIVRET_A,
    totalAmount: 5000,
    ownedAmount: 5000,
    parentalCapital: 0,
    interestRate: 1.7,
    ceiling: 22950,
    movements: [],
  },
  {
    id: 'av',
    name: 'Assurance vie',
    institution: 'B',
    type: AccountType.ASSURANCE_VIE,
    totalAmount: 4000,
    ownedAmount: 4000,
    parentalCapital: 0,
    interestRate: 2.6,
    totalDeposits: 3800,
    movements: [],
  },
];

describe('RecurringManager : montants contrôlés (AUDIT-BUG-02)', () => {
  it('refuse « 1.250 », « -5 », « abc », « 0 » et vide, puis enregistre « 1 250,50 »', () => {
    const onUpdate = vi.fn();
    render(
      <ToastContext.Provider value={() => ''}>
        <RecurringManager accounts={accounts} recurringMovements={[]} onUpdate={onUpdate} />
      </ToastContext.Provider>,
    );
    fireEvent.change(screen.getByLabelText('Compte'), { target: { value: 'la' } });
    const amount = screen.getByLabelText('Montant');
    for (const bad of ['1.250', '-5', 'abc', '', '0']) {
      fireEvent.focus(amount);
      fireEvent.change(amount, { target: { value: bad } });
      fireEvent.blur(amount);
      fireEvent.click(screen.getByRole('button', { name: /Ajouter l'échéance/ }));
      expect(onUpdate).not.toHaveBeenCalled();
      expect(screen.getAllByRole('alert').length).toBeGreaterThan(0);
    }
    fireEvent.focus(amount);
    fireEvent.change(amount, { target: { value: '1 250,50' } });
    fireEvent.blur(amount);
    fireEvent.click(screen.getByRole('button', { name: /Ajouter l'échéance/ }));
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate.mock.calls[0][0][0]).toMatchObject({ accountId: 'la', amount: 1250.5, dayOfMonth: 5 });
  });
});

describe('SplitProjectionCard : montants contrôlés (AUDIT-BUG-02)', () => {
  it('signale « 1.200 », « -5 » ou « abc » ; vide ou à 0 €, les trois lignes restent sur le dernier montant (AUDIT-UX-25)', () => {
    render(<SplitProjectionCard accounts={accounts} fiscalConfig={DEFAULT_FISCAL_CONFIG} monthPlan={500} />);
    const input = screen.getByLabelText('Épargne par mois');
    const rows = () => within(screen.getByRole('list', { name: /Trois répartitions/ })).getAllByRole('listitem');
    const before = rows().map(r => r.textContent);
    expect(before).toHaveLength(3);
    expect(screen.getByRole('status').textContent).toBe('');

    for (const bad of ['1.200', '-5', 'abc']) {
      fireEvent.focus(input);
      fireEvent.change(input, { target: { value: bad } });
      fireEvent.blur(input);
      expect(screen.getByRole('alert')).toBeTruthy();
      expect(rows().map(r => r.textContent)).toEqual(before);
    }

    for (const emptyOrZero of ['', '0']) {
      fireEvent.focus(input);
      fireEvent.change(input, { target: { value: emptyOrZero } });
      fireEvent.blur(input);
      expect(screen.getByRole('status').textContent).toMatch(/supérieure à 0 €.*garde 500\s€ par mois/);
      expect(rows().map(r => r.textContent)).toEqual(before);
    }

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '1 250,50' } });
    fireEvent.blur(input);
    expect(rows().map(r => r.textContent)).not.toEqual(before);
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('deux répartitions au même montant : « à égalité », aucune n’est mise en avant', () => {
    render(
      <SplitProjectionCard
        accounts={accounts.map(a => (a.id === 'av' ? { ...a, interestRate: 0.1 } : a))}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        monthPlan={100}
        savingsSplit={[{ accountId: 'la', pct: 100 }]}
      />,
    );
    // « Votre répartition » vaut ici « 100 % Livret A ».
    expect(screen.getAllByText('(à égalité)')).toHaveLength(2);
    expect(screen.queryByText('(le plus élevé)')).toBeNull();
  });
});
