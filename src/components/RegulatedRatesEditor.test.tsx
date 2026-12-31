// @vitest-environment jsdom
// Taux des livrets réglementés (Accueil, Mes comptes) : champs Material 3 libellés, un taux
// illisible est signalé, et le nouveau taux s'applique à tous les livrets du groupe.
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { AccountType, type SavingsAccount } from '../types';
import { applyRateChanges, type RateChangesInput } from '../lib/commands/rates';
import { RegulatedRatesEditor } from './RegulatedRatesEditor';

afterEach(() => cleanup());

const acc = (id: string, type: AccountType, interestRate: number): SavingsAccount => ({
  id,
  name: id,
  institution: 'Banque',
  type,
  totalAmount: 1000,
  ownedAmount: 1000,
  parentalCapital: 0,
  movements: [],
  interestRate,
});

describe('RegulatedRatesEditor', () => {
  const accounts = [
    acc('Livret A', AccountType.LIVRET_A, 2.4),
    acc('LDDS', AccountType.LDDS, 2.4),
    acc('LEP', AccountType.LEP, 3.5),
  ];

  it('donne un nom distinct à chaque champ et applique le taux au groupe entier', () => {
    const onApplyRates = vi.fn(() => null);
    render(<RegulatedRatesEditor accounts={accounts} onApplyRates={onApplyRates} />);
    const rate = screen.getByLabelText('Nouveau taux, Livret A et LDDS') as HTMLInputElement;
    expect(rate.value).toBe('2,4');
    expect(screen.getByLabelText('Nouveau taux, LEP')).toBeTruthy();
    expect(screen.getByLabelText('À partir du, LEP')).toBeTruthy();

    fireEvent.change(rate, { target: { value: '1,7' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Appliquer' })[0]);
    expect(onApplyRates).toHaveBeenCalledTimes(1);
    expect(onApplyRates).toHaveBeenCalledWith(
      {
        groups: [{ key: expect.any(String), rate: 1.7, date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) }],
        accounts: [],
      },
      expect.any(Function),
    );
    expect(screen.getByRole('button', { name: 'Appliqué' })).toBeTruthy();
  });

  it('taux déjà annoncé : le champ et la confirmation partent du taux du jour (AUDIT-TIME-03)', () => {
    const soon = { ...acc('Livret A', AccountType.LIVRET_A, 1.5), rateHistory: [{ date: '2199-02-01', rate: 1.7 }] };
    const onApplyRates = vi.fn(() => null);
    render(<RegulatedRatesEditor accounts={[soon]} onApplyRates={onApplyRates} />);
    const rate = screen.getByLabelText('Nouveau taux, Livret A et LDDS') as HTMLInputElement;
    expect(rate.value).toBe('1,7');
    fireEvent.change(rate, { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Appliquer' }));
    expect(screen.getByRole('dialog').textContent).toMatch(/de 1,7\s%/);
    expect(onApplyRates).not.toHaveBeenCalled();
  });

  it("taux différents dans le groupe : chacun est écrit, et la confirmation d'un taux inhabituel les cite", () => {
    const onApplyRates = vi.fn(() => null);
    render(
      <RegulatedRatesEditor
        accounts={[acc('Livret A', AccountType.LIVRET_A, 3.9), acc('LDDS', AccountType.LDDS, 1.7)]}
        onApplyRates={onApplyRates}
      />,
    );
    expect(screen.getByText(/^Actuel : Livret A 3,9\s%, LDDS 1,7\s%$/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Nouveau taux, Livret A et LDDS'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Appliquer' }));
    // 4 % est banal pour le premier livret, pas pour le second.
    expect(onApplyRates).not.toHaveBeenCalled();
    expect(screen.getByText(/Passer à 4\s% \? Taux actuels : Livret A 3,9\s%, LDDS 1,7\s%\./)).toBeTruthy();
  });

  it('signale un taux illisible et bloque « Appliquer »', () => {
    render(<RegulatedRatesEditor accounts={accounts} onApplyRates={vi.fn(() => null)} />);
    const button = () => screen.getAllByRole('button', { name: 'Appliquer' })[1] as HTMLButtonElement;
    for (const [typed, reason] of [
      ['abc', 'Taux illisible'],
      ['25', 'Entre 0 et 20 %'],
      ['', 'Indiquez le nouveau taux'],
    ]) {
      fireEvent.change(screen.getByLabelText('Nouveau taux, LEP'), { target: { value: typed } });
      expect(screen.getByRole('alert').textContent).toBe(reason);
      expect(button().disabled).toBe(true);
    }
  });

  it('refus de la commande : la phrase est affichée, le bouton ne dit pas « Appliqué »', () => {
    render(<RegulatedRatesEditor accounts={accounts} onApplyRates={() => "Date d'effet illisible."} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Appliquer' })[0]);
    expect(screen.getByRole('alert').textContent).toBe("Date d'effet illisible.");
    expect(screen.queryByRole('button', { name: 'Appliqué' })).toBeNull();
  });

  it("n'affiche rien sans livret réglementé", () => {
    const { container } = render(
      <RegulatedRatesEditor accounts={[acc('PEA', AccountType.PEA, 0)]} onApplyRates={vi.fn(() => null)} />,
    );
    expect(container.innerHTML).toBe('');
  });

  it('demande confirmation pour 17 %, permet d’annuler taux et historique, et ne plante pas si un livret arrive ensuite (AUDIT-BUG-17)', () => {
    // Même chemin que dans l’app : la commande applique, son annulation relit les comptes du moment.
    let live: SavingsAccount[] = [];
    let undoLast = () => {};
    const Host = () => {
      const [list, setList] = useState([
        acc('Livret A', AccountType.LIVRET_A, 2.4),
        acc('LDDS', AccountType.LDDS, 2.4),
      ]);
      live = list;
      const applyRates = (input: RateChangesInput, onUndo?: () => void) => {
        const r = applyRateChanges({ accounts: live }, input);
        if (!r.ok) return r.error;
        setList(r.next.accounts!);
        undoLast = () => {
          // Le document est relu entre-temps (Drive, autre onglet) : mêmes valeurs, nouveaux objets.
          const patch = r.undo({ accounts: JSON.parse(JSON.stringify(live)) as SavingsAccount[] });
          if (!('accounts' in patch) || !patch.accounts) throw new Error('annulation refusée');
          setList(patch.accounts);
          onUndo?.();
        };
        return null;
      };
      return (
        <>
          <button type="button" onClick={() => setList(l => [...l, acc('LEP', AccountType.LEP, 3.5)])}>
            Synchroniser
          </button>
          <RegulatedRatesEditor accounts={list} onApplyRates={applyRates} />
        </>
      );
    };
    render(<Host />);
    // Un LEP arrive après l’affichage (synchronisation Drive) : aucun plantage.
    fireEvent.click(screen.getByRole('button', { name: 'Synchroniser' }));
    expect((screen.getByLabelText('Nouveau taux, LEP') as HTMLInputElement).value).toBe('3,5');

    // Taux « 17 » au lieu de « 1,7 » : confirmation demandée avant d’appliquer.
    fireEvent.change(screen.getByLabelText('Nouveau taux, Livret A et LDDS'), { target: { value: '17' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Appliquer' })[0]);
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Confirmer ce taux inhabituel' })).getByRole('button', {
        name: 'Corriger',
      }),
    );
    expect(live.map(a => a.interestRate)).toEqual([2.4, 2.4, 3.5]);

    // Confirmé, puis « Annuler » : taux et historique rétablis.
    fireEvent.click(screen.getAllByRole('button', { name: 'Appliquer' })[0]);
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Confirmer ce taux inhabituel' })).getByRole('button', {
        name: /Appliquer 17/,
      }),
    );
    expect(live.map(a => a.interestRate)).toEqual([17, 17, 3.5]);
    expect(live[0].rateHistory?.length).toBe(1);
    act(() => undoLast());
    expect(live.map(a => a.interestRate)).toEqual([2.4, 2.4, 3.5]);
    expect(live[0].rateHistory).toBeUndefined();
    expect(screen.queryByRole('button', { name: 'Appliqué' })).toBeNull();
  });
});
