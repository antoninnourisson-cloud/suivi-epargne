// @vitest-environment jsdom
// « Vérifier mes données » : résultat en une phrase, détail par compte, correction proposée.
import { afterEach, describe, expect, it, vi } from 'vitest';
import React, { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AccountType, type AccountMovement, type SavingsAccount } from '../../types';
import { emptyData } from '../../lib/schema';
import { repairGaps } from '../../lib/commands';
import { DataCheckPanel } from './DataCheckPanel';

const start = (id: string, amount: number): AccountMovement => ({
  id,
  date: '2026-01-05',
  amount,
  label: 'Solde initial',
  type: 'IN',
  tag: 'initial',
});
const account = (id: string, owned: number, noted: number, name = id): SavingsAccount => ({
  id,
  name,
  institution: 'Banque',
  type: AccountType.LIVRET_A,
  ownedAmount: owned,
  parentalCapital: 0,
  totalAmount: owned,
  movements: noted > 0 ? [start(`m-${id}`, noted)] : [],
});
type Doc = React.ComponentProps<typeof DataCheckPanel>['doc'];
const Host: React.FC<{ initial: Partial<Doc>; onOpen?: () => void; spy?: (keys: readonly string[]) => void }> = ({
  initial,
  onOpen = () => {},
  spy,
}) => {
  const [doc, setDoc] = useState<Doc>({ ...emptyData(), ...initial });
  return (
    <DataCheckPanel
      doc={doc}
      onOpen={onOpen}
      onRepair={keys => {
        spy?.(keys);
        const r = repairGaps(doc, { keys });
        if (r.ok) setDoc(d => ({ ...d, ...r.next }));
        return r.ok;
      }}
    />
  );
};
const check = () => fireEvent.click(screen.getByRole('button', { name: 'Vérifier mes données' }));

afterEach(cleanup);

describe('DataCheckPanel', () => {
  it('ne calcule rien avant la demande ; sans compte, dit quoi faire', () => {
    render(<Host initial={{}} />);
    expect(screen.getByRole('status').textContent).toBe('');
    check();
    expect(screen.getByRole('status').textContent).toMatch(/^Aucun compte à vérifier pour le moment\. Ajoutez/);
    expect(screen.queryByText('Détail par compte')).toBeNull();
  });

  it('tout concorde : une phrase, et le détail par compte', async () => {
    render(<Host initial={{ accounts: [account('Livret A', 500, 500), account('LEP', 7500, 0)] }} />);
    check();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('status')));
    expect(screen.getByRole('status').textContent).toBe(
      "Aucun écart : l'historique de vos 2 comptes explique leurs soldes.",
    );
    expect(screen.queryByRole('list', { name: 'Écarts trouvés' })).toBeNull();
    expect(screen.getByText('1 mouvement · aucun écart')).toBeTruthy();
    expect(
      screen.getByText(/^aucun mouvement · aucun écart · solde de départ jamais noté : 7\s500,00\s€/),
    ).toBeTruthy();
  });

  it('corrige un écart à la demande : la ligne part, la phrase suit, le focus reste dans l’écran', async () => {
    const spy = vi.fn();
    render(<Host initial={{ accounts: [account('Livret A', 500, 450), account('LDDS', 100, 130)] }} spy={spy} />);
    check();
    expect(screen.getByRole('status').textContent).toBe(
      "2 écarts trouvés. Rien n'est modifié tant que vous ne corrigez pas.",
    );
    expect(spy).not.toHaveBeenCalled();
    const [first, second] = within(screen.getByRole('list', { name: 'Écarts trouvés' })).getAllByRole('listitem');
    expect(first.textContent).toMatch(/Livret A.*Écart de 50,00\s€.*donne moins que le solde affiché/);
    expect(second.textContent).toMatch(/LDDS.*Écart de 30,00\s€.*donne plus que le solde affiché/);
    fireEvent.click(within(first).getByRole('button', { name: /^Corriger l'historique : Livret A/ }));
    expect(spy).toHaveBeenLastCalledWith(['balance:Livret A:own']);
    await waitFor(() =>
      expect(document.activeElement?.getAttribute('aria-label')).toMatch(/^Corriger l'historique : LDDS/),
    );
    fireEvent.click(screen.getByRole('button', { name: /^Corriger l'historique : LDDS/ }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('status')));
    expect(screen.getByRole('status').textContent).toMatch(/^Aucun écart/);
  });

  it('extrême : 35 écarts, dix montrés puis tous, corrigés d’un geste ; nom de 150 caractères', async () => {
    const long = 'Livret '.repeat(22).slice(0, 150);
    render(
      <Host
        initial={{
          accounts: Array.from({ length: 35 }, (_, i) =>
            account(`c${i}`, 1_234_567.89, 1, i === 0 ? long : `Compte ${i}`),
          ),
        }}
      />,
    );
    check();
    const list = () => within(screen.getByRole('list', { name: 'Écarts trouvés' })).getAllByRole('listitem');
    expect(list()).toHaveLength(10);
    fireEvent.click(screen.getByRole('button', { name: 'Voir les 25 autres' }));
    expect(list()).toHaveLength(35);
    await waitFor(() => expect(list()[10].contains(document.activeElement)).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Tout corriger (35)' }));
    expect(screen.getByRole('status').textContent).toMatch(/^Aucun écart/);
  });

  it('« Tout corriger » laisse les versements cumulés, qui ont pu être recopiés de la banque', () => {
    const spy = vi.fn();
    const pea: SavingsAccount = {
      ...account('PEA', 500, 100),
      type: AccountType.PEA,
      totalDeposits: 250,
      movements: [start('d', 100), { id: 'v', date: '2026-02-05', amount: 300, label: 'Versement', type: 'IN' }],
    };
    render(<Host initial={{ accounts: [account('Livret A', 500, 450), pea] }} spy={spy} />);
    check();
    expect(
      screen.getByText(/^Versements cumulés : 250,00\s€ sur la fiche, 300,00\s€ d'après vos mouvements$/),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tout corriger (2)' }));
    expect(spy).toHaveBeenLastCalledWith(['balance:Livret A:own', 'balance:PEA:own']);
    expect(screen.getByRole('button', { name: /^Passer la fiche à/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Tout corriger/ })).toBeNull();
  });

  it('entrée illisible : aucune correction inventée, l’écran où la corriger s’ouvre', () => {
    const onOpen = vi.fn();
    render(
      <Host
        onOpen={onOpen}
        initial={{
          subscriptions: [
            {
              id: 's',
              name: 'Salle',
              amount: 30,
              debitAccount: '',
              frequency: 'monthly',
              anchorDate: '',
              active: true,
            },
          ],
        }}
      />,
    );
    check();
    expect(screen.getByText('Abonnement « Salle » : date illisible')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Corriger/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir les abonnements' }));
    expect(onOpen).toHaveBeenCalledWith('subscriptions');
  });
});
