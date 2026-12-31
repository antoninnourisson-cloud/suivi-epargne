// @vitest-environment jsdom
// « Ce que Pécule a remarqué » : chaque ligne s'applique d'un toucher et se défait du même bouton.
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { BankFee, Subscription } from '../../types';
import type { StatementData } from '../../lib/statementImport';
import type { FoundPay } from '../../lib/statementInsights';
import { StatementInsights } from './StatementInsights';

afterEach(cleanup);
const netflix: Subscription = {
  id: 'n',
  name: 'Netflix',
  amount: 10.99,
  debitAccount: '',
  frequency: 'monthly',
  anchorDate: '2026-01-05',
  active: true,
};
const data: StatementData = {
  accounts: [
    {
      name: 'Compte courant',
      ignored: 0,
      movements: [
        { date: '2026-11-05', label: 'PRLV NETFLIX', amount: 13.49, type: 'OUT' },
        { date: '2026-11-06', label: 'PRLV SALLE DE SPORT', amount: 29.9, type: 'OUT' },
        { date: '2026-11-07', label: 'COTISATION CARTE VISA', amount: 45, type: 'OUT' },
        { date: '2026-11-27', label: 'VIR SALAIRE', amount: 3900, type: 'IN' },
      ],
    },
  ],
};
const applied = vi.fn();
const seen: { subs: Subscription[]; fees: BankFee[]; pay: FoundPay | null } = { subs: [], fees: [], pay: null };
const Host = ({ read = data }: { read?: StatementData }) => {
  const [subs, setSubs] = useState([netflix]);
  const [fees, setFees] = useState<BankFee[]>([{ id: 'old', date: '2026-02-01', label: 'AGIOS', amount: 16 }]);
  const [pay, setPay] = useState<FoundPay | null>(null);
  Object.assign(seen, { subs, fees, pay });
  return (
    <StatementInsights
      data={read}
      subscriptions={subs}
      expenses={[]}
      pays={[]}
      bankFees={fees}
      expectedPay={2400}
      today="2026-11-30"
      onUpdateSubscriptions={setSubs}
      onUpdateBankFees={setFees}
      payChosen={pay}
      onChoosePay={setPay}
      onApplied={applied}
    />
  );
};

describe('Ce que Pécule a remarqué', () => {
  it('prix, abonnement oublié, frais et paie : appliqués puis annulés', () => {
    render(<Host />);
    fireEvent.click(screen.getByRole('button', { name: 'Mettre à jour le prix : Netflix' }));
    expect(seen.subs[0]).toMatchObject({ amount: 13.49, priceHistory: [{ date: '2026-11-05', amount: 10.99 }] });
    expect(applied).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByRole('button', { name: 'Prix à jour, annuler : Netflix' }));
    expect(applied).toHaveBeenLastCalledWith(false);
    expect(seen.subs[0]).toMatchObject({ amount: 10.99, priceHistory: undefined });

    fireEvent.click(screen.getByRole('button', { name: 'Suivre cet abonnement : Salle de sport' }));
    expect(seen.subs[1]).toMatchObject({
      name: 'Salle de sport',
      amount: 29.9,
      frequency: 'monthly',
      anchorDate: '2026-11-06',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Suivi, annuler : Salle de sport' }));
    expect(seen.subs).toHaveLength(1);

    expect(screen.getByText(/Total noté en 2026 : 16/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Ajouter au total de 2026/ }));
    expect(seen.fees).toHaveLength(2);
    expect(screen.getByText(/Total noté en 2026 : 61/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Ajoutés, annuler/ }));
    expect(seen.fees.map(f => f.id)).toEqual(['old']);

    expect(screen.getByText(/prime, 13e mois ou remboursement/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Noter ma paie ensuite/ }));
    expect(seen.pay).toMatchObject({ amount: 3900, date: '2026-11-27' });
  });
  it('rien à signaler : rien à l écran', () => {
    const { container } = render(<Host read={{ accounts: [{ name: 'Livret A', ignored: 0, movements: [] }] }} />);
    expect(container.innerHTML).toBe('');
  });

  it('relevé à cheval sur deux années : groupe les frais et affiche le total de chaque année (AUDIT-BUG-21)', () => {
    const crossYear: StatementData = {
      accounts: [
        {
          name: 'Compte courant',
          ignored: 0,
          movements: [
            { date: '2026-12-20', label: 'COTISATION CARTE VISA', amount: 7.5, type: 'OUT' },
            { date: '2027-01-05', label: 'FRAIS TENUE DE COMPTE', amount: 2, type: 'OUT' },
          ],
        },
      ],
    };
    render(<Host read={crossYear} />);
    expect(screen.getByText(/7,50\s€ en 2026 et 2\s€ en 2027/)).toBeTruthy();
    expect(screen.getByText(/Total noté : 16\s€ en 2026 et 0\s€ en 2027/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Ajouter ces frais/ }));
    expect(seen.fees).toHaveLength(3);
    expect(screen.getByText(/Total noté : 23,50\s€ en 2026 et 2\s€ en 2027/)).toBeTruthy();
  });
});
