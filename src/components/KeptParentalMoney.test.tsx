// @vitest-environment jsdom
// « Garder cet argent » : proposé tant qu'une part des parents existe, confirmé avec le montant et ce
// qui ne change pas ; ensuite, le relevé dit ce qui est devenu à vous, et s'annule.
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { ParentalShare } from './ParentalShare';
import { AccountType, type ParentalRestitution, type SavingsAccount } from '../types';

afterEach(cleanup);

const LONG = 'Livret A ouvert chez une banque au nom vraiment très long '.repeat(3).trim();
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
const kept: ParentalRestitution = {
  plannedDate: '2027-01-01',
  done: {
    kept: true,
    date: '2026-12-30',
    accounts: [
      { accountId: 'a', name: LONG, amount: 1234567.89 },
      { accountId: 'b', name: 'LEP', amount: 0.01 },
    ],
    interestsOffered: [{ year: 2026, amount: 121.5 }],
  },
};
const show = (accounts: SavingsAccount[], restitution?: ParentalRestitution) => {
  const onKeepMoney = vi.fn();
  const onUndo = vi.fn();
  render(
    <ParentalShare
      fiscalConfig={DEFAULT_FISCAL_CONFIG}
      accounts={accounts}
      restitution={restitution}
      onPlanRestitution={vi.fn()}
      onRestitute={vi.fn(() => true)}
      onUndoRestitution={onUndo}
      onKeepMoney={onKeepMoney}
    />,
  );
  return { onKeepMoney, onUndo };
};

describe("garder l'argent des parents", () => {
  it('rien sans confirmation : la boîte dit le montant exact et ce qui ne change pas', () => {
    const { onKeepMoney } = show([account('a', 'Livret A', 3000, 700.1), account('b', 'LEP', 1000, 250.2)]);
    fireEvent.click(screen.getByRole('button', { name: 'Garder cet argent' }));
    const dialog = screen.getByRole('dialog', { name: /^Garder les 950,30\s€ de vos parents \?$/ });
    expect(dialog.textContent).toMatch(/le total de chaque compte et ses intérêts ne changent pas/);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Pas maintenant' }));
    expect(onKeepMoney).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Garder cet argent' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Garder cet argent' }));
    expect(onKeepMoney).toHaveBeenCalledTimes(1);
  });

  it('sans part des parents : rien à garder', () => {
    show([account('a', 'Livret A', 3000, 0)]);
    expect(screen.queryByRole('button', { name: 'Garder cet argent' })).toBeNull();
  });

  it("relevé : total, comptes, intérêts ; aucune trace d'une restitution ni de rappels", () => {
    show([account('a', 'Livret A', 3000, 0)], kept);
    expect(
      screen.getByText('Vos parents vous ont laissé leur capital : tout ce qui est sur vos comptes est à vous.'),
    ).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'À vous depuis le 30 décembre 2026' })).toBeTruthy();
    expect(screen.getByText(/qu'ils vous laissent/).textContent).toMatch(/^1\s234\s567,90\s€ de vos parents/);
    expect(screen.getAllByRole('listitem').map(li => li.textContent)).toEqual([
      expect.stringMatching(/1\s234\s567,89\s€$/),
      expect.stringMatching(/^LEP0,01\s€$/),
    ]);
    expect(screen.getByText(/Intérêts déjà produits/).textContent).toMatch(/2026 : 121,50\s€\.$/);
    expect(document.body.textContent).not.toMatch(/restitution|rendu|Planifier/i);
  });

  it('remettre leur part : confirmé, et la sortie sans effet dit « Garder cet argent »', () => {
    const { onUndo } = show([account('a', 'Livret A', 3000, 0)], kept);
    fireEvent.click(screen.getByRole('button', { name: 'Remettre la part de vos parents' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Garder cet argent' }));
    expect(onUndo).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Remettre la part de vos parents' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remettre leur part' }));
    expect(onUndo).toHaveBeenCalledTimes(1);
  });
});
