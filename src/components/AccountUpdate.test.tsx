// @vitest-environment jsdom
// « Actualiser les soldes » : un solde qui n'a pas bougé se confirme tel quel (« Inchangé »),
// ce qui éteint le rappel « Solde à vérifier » sans créer de mouvement.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { AccountUpdate } from './AccountUpdate';
import { AccountType, type SavingsAccount } from '../types';
import { localTodayISO } from '../lib/dates';
import { type CommandPatch } from '../lib/commands';
import { applyPatch } from '../lib/commands/testHelpers';

afterEach(() => { cleanup(); try { sessionStorage.clear(); } catch { /* ignoré */ } });

const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const lep: SavingsAccount = {
  id: 'lep', name: 'LEP', institution: 'Banque', type: AccountType.LEP, totalAmount: 5000, ownedAmount: 5000, parentalCapital: 0,
  movements: [], balanceCheckedAt: daysAgo(122),
};
const ldds: SavingsAccount = {
  id: 'ldds', name: 'LDDS', institution: 'Banque', type: AccountType.LDDS, totalAmount: 3000, ownedAmount: 3000, parentalCapital: 0,
  movements: [], balanceCheckedAt: daysAgo(10),
};

const setup = (accounts: SavingsAccount[]) => {
  const onCommit = vi.fn<(p: CommandPatch) => void>();
  render(<AccountUpdate accounts={accounts} onCommit={onCommit} />);
  return { onCommit };
};
const row = (name: RegExp) => screen.getByRole('button', { name }).closest('li')!;

describe('Actualiser : « Inchangé »', () => {
  it('chaque ligne dit depuis quand le solde est vérifié ; « Inchangé » d’office pour un solde à revérifier', () => {
    setup([lep, ldds]);
    expect(within(row(/^LEP/)).getByText('Solde vérifié il y a 4 mois').className).toMatch(/text-tertiary/);
    expect(within(row(/^LDDS/)).getByText('Solde vérifié il y a 10 jours')).toBeTruthy();
    expect(screen.getByLabelText('Solde de LEP inchangé')).toBeTruthy();
    // Solde récent : proposé seulement sur la ligne dépliée.
    expect(screen.queryByLabelText('Solde de LDDS inchangé')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^LDDS/ }));
    expect(screen.getByLabelText('Solde de LDDS inchangé')).toBeTruthy();
  });

  it('« Tout enregistrer » marche avec seulement des soldes confirmés : constat daté du jour, aucun mouvement', () => {
    const { onCommit } = setup([lep, ldds]);
    const save = screen.getByRole('button', { name: /Tout enregistrer/ }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    const chip = screen.getByRole('button', { name: 'Solde de LEP inchangé' });
    fireEvent.click(chip);
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('1 solde confirmé')).toBeTruthy();
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    expect(onCommit).toHaveBeenCalledTimes(1);
    const next = applyPatch({ accounts: [lep, ldds] }, onCommit.mock.calls[0][0]);
    expect(next.accounts[0]).toMatchObject({ balanceCheckedAt: localTodayISO(), ownedAmount: 5000, movements: [] });
    expect(next.accounts[1]).toEqual(ldds);
  });

  it('« Inchangé » retiré ou saisie d’un nouveau solde : plus de confirmation seule', () => {
    setup([lep]);
    const chip = screen.getByRole('button', { name: 'Solde de LEP inchangé' });
    fireEvent.click(chip);
    fireEvent.click(chip);
    expect(screen.queryByText('1 solde confirmé')).toBeNull();
    fireEvent.click(chip);
    // Un seul compte : la ligne est déjà dépliée.
    fireEvent.change(screen.getByLabelText('Ma part sur LEP'), { target: { value: '5100' } });
    expect(screen.queryByRole('button', { name: 'Solde de LEP inchangé' })).toBeNull();
    expect(screen.getByText('1 compte modifié')).toBeTruthy();
  });
});

describe('Actualiser : ordre, « Tout est inchangé » et fautes de frappe', () => {
  const pea: SavingsAccount = { id: 'pea', name: 'PEA', institution: 'Banque', type: AccountType.PEA, totalAmount: 900, ownedAmount: 900, parentalCapital: 0, movements: [], balanceCheckedAt: daysAgo(40) };
  const empty: SavingsAccount = { ...ldds, id: 'vide', name: 'Livret A', totalAmount: 0, ownedAmount: 0, balanceCheckedAt: undefined };

  it('le solde vérifié il y a le plus longtemps en premier, un compte vide en dernier ; l’ordre ne bouge pas ensuite', () => {
    setup([empty, ldds, pea, lep]);
    const names = () => screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent!.match(/^(LEP|PEA|LDDS|Livret A)/)![0]);
    expect(names()).toEqual(['LEP', 'PEA', 'LDDS', 'Livret A']);
    fireEvent.click(screen.getByRole('button', { name: 'Solde de LEP inchangé' }));
    expect(names()).toEqual(['LEP', 'PEA', 'LDDS', 'Livret A']);
  });

  it('un seul bouton confirme les livrets ; un placement, qui bouge tout seul, reste à regarder', () => {
    const { onCommit } = setup([empty, ldds, pea, lep]);
    fireEvent.click(screen.getByRole('button', { name: 'Tout est inchangé' }));
    expect(screen.getByText('2 soldes confirmés')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /est inchangé$/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Tout enregistrer/ }));
    const next = applyPatch({ accounts: [empty, ldds, pea, lep] }, onCommit.mock.calls[0][0]);
    expect(next.accounts.map(a => a.balanceCheckedAt)).toEqual([undefined, localTodayISO(), daysAgo(40), localTodayISO()]);
  });

  it('après une saisie : « Le reste est inchangé » ne touche pas au compte modifié', () => {
    setup([ldds, lep, { ...ldds, id: 'la', name: 'Livret A' }]);
    fireEvent.click(screen.getByRole('button', { name: /^LDDS/ }));
    fireEvent.change(screen.getByLabelText('Ma part sur LDDS'), { target: { value: '3200' } });
    fireEvent.click(screen.getByRole('button', { name: 'Le reste est inchangé' }));
    expect(screen.getByText('1 compte modifié · 2 soldes confirmés')).toBeTruthy();
  });

  it('un zéro de trop : « Vraiment 30 000 € ? », « Corriger » n’enregistre rien, « Oui » enregistre', () => {
    const { onCommit } = setup([ldds, lep]);
    fireEvent.click(screen.getByRole('button', { name: /^LDDS/ }));
    fireEvent.change(screen.getByLabelText('Ma part sur LDDS'), { target: { value: '30000' } });
    const save = () => fireEvent.click(screen.getByRole('button', { name: /Tout enregistrer/ }));
    save();
    const dialog = screen.getByRole('dialog', { name: /^Vraiment 30\s000\s€ \?$/ });
    expect(dialog.textContent).toMatch(/LDDS : 30\s000\s€\. Il y avait 3\s000\s€ \(vérifié il y a 10 jours\)\./);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Corriger' }));
    expect(onCommit).not.toHaveBeenCalled();
    save();
    fireEvent.click(screen.getByRole('button', { name: "Oui, c'est juste" }));
    expect(onCommit).toHaveBeenCalledTimes(1);
  });
});
