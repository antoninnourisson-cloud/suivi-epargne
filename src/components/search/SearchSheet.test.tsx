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
  const props = { onClose: vi.fn(), onGo: vi.fn(), onOpenAccount: vi.fn(), onOpenJournal: vi.fn() };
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
    const found = group(/^Mouvements \(20 plus récents sur 25\)$/);
    expect(found.getAllByRole('button', { name: /Course/ })).toHaveLength(20);
    fireEvent.click(group('Comptes').getByRole('button', { name: /Livret A/ }));
    expect(onOpenAccount).toHaveBeenCalledWith(account);
    expect(screen.getByRole('status').textContent).toMatch(/^\d+ résultats$/);
  });

  it('un mouvement touché s’ouvre dans le journal ; au-delà de vingt, tous y sont repris (AUDIT-UX-08)', () => {
    const { type, onOpenJournal, onOpenAccount } = open();
    type('course 7');
    fireEvent.click(group(/^Mouvements/).getByRole('button', { name: /Course 7/ }));
    expect(onOpenJournal).toHaveBeenCalledWith({ kind: 'movement', accountId: 'la', movementId: 'm6' });
    expect(onOpenAccount).not.toHaveBeenCalled();
    type(' course ');
    fireEvent.click(screen.getByRole('button', { name: 'Voir les 25 dans Mouvements' }));
    expect(onOpenJournal).toHaveBeenLastCalledWith({ kind: 'search', query: 'course' });
  });

  it('plus de huit écrans ou réglages : le reste est annoncé et s’affiche à la demande', () => {
    const { type } = open();
    type('a');
    const found = group("Dans l'app");
    expect(found.getAllByRole('button')).toHaveLength(9);
    const more = found.getByRole('button', { name: /^Afficher les \d+ autres$/ });
    const hidden = Number(/\d+/.exec(more.textContent)?.[0]);
    fireEvent.click(more);
    expect(group("Dans l'app").getAllByRole('button')).toHaveLength(8 + hidden);
  });

  it('rien trouvé : une piste ; « Effacer » revient aux raccourcis', () => {
    const { type } = open();
    type('zzz');
    expect(screen.getByText(/Rien ne correspond/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Effacer' }));
    expect(group('Raccourcis')).toBeTruthy();
  });
});
