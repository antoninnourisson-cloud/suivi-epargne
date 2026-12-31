// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountType, type SavingsAccount, type Subscription } from '../../types';
import { downloadBlob } from '../../services/fileDownload';
import { TrustedPagePanel } from './TrustedPageSheet';

vi.mock('../../services/fileDownload', () => ({ downloadBlob: vi.fn() }));
beforeEach(() => vi.mocked(downloadBlob).mockClear());
afterEach(cleanup);
const accounts = [
  {
    id: 'a',
    name: 'Livret A',
    institution: 'Banque B',
    type: AccountType.LIVRET_A,
    totalAmount: 1500,
    ownedAmount: 1500,
    parentalCapital: 0,
    interestRate: 1,
    movements: [],
  },
] as unknown as SavingsAccount[];
const subs = [
  {
    id: 's',
    name: 'Musique',
    amount: 10,
    debitAccount: '',
    frequency: 'monthly',
    anchorDate: '2026-01-01',
    active: true,
  },
] as unknown as Subscription[];
const open = (list = accounts) => {
  render(<TrustedPagePanel accounts={list} subscriptions={subs} />);
  fireEvent.click(screen.getByRole('button', { name: 'Préparer la page' }));
};
const saved = async () => (await vi.mocked(downloadBlob).mock.calls.at(-1)![1].text()).replace(/\s/g, ' ');

describe('préparer la page pour un proche', () => {
  it('sans montant au départ ; avec, seulement si on les demande', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la page' }));
    expect(vi.mocked(downloadBlob).mock.calls[0][0]).toBe('mes-comptes-pour-un-proche.html');
    expect(await saved()).not.toContain('1 500 €');
    expect(screen.getByText(/Fichier enregistré/)).toBeTruthy();
    fireEvent.click(screen.getByRole('switch', { name: 'Écrire les montants' }));
    expect(screen.queryByText(/Fichier enregistré/)).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: 'Lister les abonnements' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la page' }));
    expect(await saved()).toContain('1 500 €');
    expect(await saved()).not.toContain('Musique');
  });

  it('un code dans la note : prévenu, et rien ne s’enregistre', () => {
    open();
    fireEvent.change(screen.getByLabelText('À savoir (facultatif)'), { target: { value: 'Mot de passe : soleil' } });
    expect(screen.getByRole('alert').textContent).toMatch(/retirez-le/);
    expect((screen.getByRole('button', { name: 'Enregistrer la page' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('aucun compte : rien à enregistrer', () => {
    open([]);
    expect((screen.getByRole('button', { name: 'Enregistrer la page' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
