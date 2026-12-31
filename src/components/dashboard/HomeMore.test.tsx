// @vitest-environment jsdom
// « Plus de détails » : la courbe et son export gardent un compte supprimé, là où il comptait.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AccountType, type SavingsAccount } from '../../types';
import { HomeMore } from './HomeMore';

const downloadCsv = vi.hoisted(() => vi.fn());
vi.mock('../../services/fileDownload', () => ({ downloadCsv }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 30, 10) });
  localStorage.clear();
  downloadCsv.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const base = { institution: 'B', parentalCapital: 0, interestRate: 0 };
const moved = { date: '2026-12-28', amount: 1000, label: 'Regroupement', linkId: 'v' };
const gone: SavingsAccount = {
  ...base,
  id: 'la',
  name: 'Ancien livret',
  type: AccountType.LIVRET_A,
  ownedAmount: 0,
  totalAmount: 0,
  movements: [
    { id: 'i', date: '2026-02-01', amount: 1000, label: 'Solde initial', type: 'IN', tag: 'initial' },
    { ...moved, id: 'out', type: 'OUT' },
  ],
};
const ldds: SavingsAccount = {
  ...base,
  id: 'b',
  name: 'LDDS',
  type: AccountType.LDDS,
  ownedAmount: 1000,
  totalAmount: 1000,
  movements: [{ ...moved, id: 'in', type: 'IN' }],
};
const exported = (): string[][] => {
  fireEvent.click(screen.getByRole('button', { name: /Exporter la période/ }));
  return downloadCsv.mock.calls.at(-1)![1];
};

describe('HomeMore', () => {
  it('compte supprimé : dans la courbe sous son nom, sans trou dans le total ; absent des établissements', () => {
    render(<HomeMore accounts={[ldds]} closedAccounts={[gone]} projection={null} />);
    const rows = exported();
    expect(rows[0]).toEqual(['Date', 'LDDS (€)', 'Ancien livret (supprimé) (€)', 'Total, votre part (€)']);
    expect(rows.find(r => r[0] === '2026-12-27')).toEqual(['2026-12-27', '0,00', '1000,00', '1000,00']);
    expect(rows.find(r => r[0] === '2026-12-28')).toEqual(['2026-12-28', '1000,00', '0,00', '1000,00']);
  });

  it('période où il ne contenait plus rien : il n’apparaît pas', () => {
    render(<HomeMore accounts={[ldds]} closedAccounts={[gone]} projection={null} />);
    fireEvent.change(screen.getByLabelText('Début de la période'), { target: { value: '2026-12-29' } });
    expect(exported()[0]).toEqual(['Date', 'LDDS (€)', 'Total, votre part (€)']);
  });
});
