// @vitest-environment jsdom
// Loupe : raccourcis avant de taper, puis écrans et réglages, comptes, mouvements.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { AccountType, type SavingsAccount } from '../../types';
import { SearchSheet } from './SearchSheet';

afterEach(cleanup);
const account: SavingsAccount = {
  id: 'la',
  name: 'Livret A',
  type: AccountType.LIVRET_A,
  institution: 'Banque Démo',
  totalAmount: 500,
  ownedAmount: 500,
  parentalCapital: 0,
  movements: Array.from({ length: 25 }, (_, i) => ({
    id: `m${i}`,
    date: `2026-09-${String(i + 1).padStart(2, '0')}`,
    amount: 10,
    label: `Course ${i + 1}`,
    type: 'OUT' as const,
  })),
};
const open = () => {
  const props = { onClose: vi.fn(), onGo: vi.fn(), onOpenAccount: vi.fn() };
  render(<SearchSheet accounts={[account]} hasParental={false} {...props} />);
  return {
    ...props,
    type: (q: string) => fireEvent.change(screen.getByLabelText('Rechercher dans Pécule'), { target: { value: q } }),
  };
};
const group = (name: string | RegExp) => within(screen.getByRole('region', { name }));

describe('SearchSheet', () => {
  it('avant de taper : des raccourcis, ni compte ni mouvement', () => {
    open();
    expect(group('Raccourcis').getAllByRole('button').length).toBeGreaterThan(3);
    expect(screen.queryByRole('region', { name: 'Comptes' })).toBeNull();
  });

  it('un réglage s’ouvre directement', () => {
    const { type, onGo } = open();
    type('verrou');
    fireEvent.click(group("Dans l'app").getByRole('button', { name: /Verrou de l'appareil/ }));
    expect(onGo).toHaveBeenCalledWith({ kind: 'section', section: 'lock' });
  });

  it('un compte, ses mouvements (20 au plus) et le nombre de résultats annoncé', () => {
    const { type, onOpenAccount } = open();
    type('livret a');
    expect(group(/^Mouvements \(20 plus récents sur 25\)$/).getAllByRole('button')).toHaveLength(20);
    fireEvent.click(group('Comptes').getByRole('button', { name: /Livret A/ }));
    expect(onOpenAccount).toHaveBeenCalledWith(account);
    expect(screen.getByRole('status').textContent).toMatch(/^\d+ résultats$/);
  });

  it('rien trouvé : une piste ; « Effacer » revient aux raccourcis', () => {
    const { type } = open();
    type('zzz');
    expect(screen.getByText(/Rien ne correspond/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Effacer' }));
    expect(group('Raccourcis')).toBeTruthy();
  });
});
