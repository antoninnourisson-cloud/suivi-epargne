// @vitest-environment jsdom
// Part parentale : chiffres clés (votre capital, celui des parents), tableau compte par compte
// avec le total banque, état vide qui dit quoi faire.
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { ParentalShare } from './ParentalShare';
import { AccountType, type SavingsAccount } from '../types';

afterEach(cleanup);

const account = (id: string, name: string, owned: number, parental: number): SavingsAccount => ({
  id,
  name,
  type: AccountType.LIVRET_A,
  institution: 'Banque',
  ownedAmount: owned,
  parentalCapital: parental,
  totalAmount: owned + parental,
  movements: [],
});

const renderShare = (accounts: SavingsAccount[]) =>
  render(
    <ParentalShare
      fiscalConfig={DEFAULT_FISCAL_CONFIG}
      accounts={accounts}
      onPlanRestitution={vi.fn()}
      onRestitute={vi.fn()}
      onUndoRestitution={vi.fn()}
    />,
  );

describe('Part parentale', () => {
  it('sans capital des parents : état vide qui renvoie vers Mes comptes', () => {
    renderShare([account('a', 'Livret A', 5000, 0)]);
    expect(screen.getByRole('heading', { name: 'Part parentale' })).toBeTruthy();
    expect(screen.getByText('Aucun capital de vos parents sur vos comptes')).toBeTruthy();
    expect(screen.queryByRole('table', { name: /compte par compte/ })).toBeNull();
  });

  it("l'état vide propose d'ouvrir Mes comptes", () => {
    const onOpenAccounts = vi.fn();
    render(
      <ParentalShare
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        accounts={[account('a', 'Livret A', 5000, 0)]}
        onPlanRestitution={vi.fn()}
        onRestitute={vi.fn()}
        onUndoRestitution={vi.fn()}
        onOpenAccounts={onOpenAccounts}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir Mes comptes' }));
    expect(onOpenAccounts).toHaveBeenCalled();
  });

  it("la réponse d'abord : totaux, comptes, puis restitution et plan solo", () => {
    render(
      <ParentalShare
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        accounts={[account('a', 'Livret A', 3000, 7000), account('b', 'LEP', 1000, 2500)]}
        soloPlanSlot={<h3>Votre plan solo</h3>}
        onPlanRestitution={vi.fn()}
        onRestitute={vi.fn(() => true)}
        onUndoRestitution={vi.fn()}
      />,
    );
    expect(screen.getByText(/^9\s500\s€ sont à vos parents, sur 2 comptes\.$/)).toBeTruthy();
    expect(screen.getAllByRole('heading').map(h => h.textContent)).toEqual([
      'Part parentale',
      'Compte par compte',
      'Restitution du capital',
      'Votre plan solo',
    ]);
    const before = (a: HTMLElement, b: HTMLElement) =>
      !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(
      before(screen.getByText('Capital de vos parents'), screen.getByRole('heading', { name: 'Compte par compte' })),
    ).toBe(true);
  });

  it('avec capital des parents : totaux, répartition écrite et tableau par compte', () => {
    renderShare([account('a', 'Livret A', 3000, 7000), account('b', 'LDDS', 2000, 0)]);
    expect(screen.getAllByText('Votre part').length).toBeGreaterThan(0);
    expect(screen.getByText('Capital de vos parents')).toBeTruthy();
    expect(screen.getByText('42 % du total géré')).toBeTruthy();
    expect(screen.getByText('58 % du total géré')).toBeTruthy();
    const table = screen.getByRole('table', { name: 'Votre part et celle de vos parents, compte par compte' });
    const rows = within(table).getAllByRole('row');
    // En-tête, puis le compte qui porte le plus de capital parental en premier.
    expect(within(rows[1]).getByRole('rowheader').textContent).toContain('Livret A');
    expect(rows[1].textContent).toMatch(/Total banque : 10\s000\s€/);
    expect(rows[1].textContent).toContain('30 % à vous');
    // Aucune ancienne palette de couleurs dans l'écran.
    expect(document.body.innerHTML).not.toMatch(/(amber|slate|indigo|emerald)-\d/);
  });
});
