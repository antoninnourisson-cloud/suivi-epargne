// @vitest-environment jsdom
// Répartition de l'épargne : ce que chaque geste transmet à l'app, et ce que l'exemple en euros annonce.
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { SavingsSplitEditor } from './SavingsSplitEditor';
import { ToastContext, type ToastItem } from './Toast';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { formatEUR } from '../lib/format';
import { legalCeiling, type SavingsSplit } from '../lib/finance';
import { must } from '../lib/must';
import { makeAccount } from '../test/factories';
import { AccountType, type SavingsAccount } from '../types';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 10, 10) });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const la = makeAccount({ id: 'la', name: 'Livret A', ownedAmount: 1000, interestRate: 1.5 });
const av = makeAccount({ id: 'av', name: 'Assurance Vie', type: AccountType.ASSURANCE_VIE, ownedAmount: 2000 });
const ldds = makeAccount({ id: 'ldds', name: 'LDDS', type: AccountType.LDDS, ownedAmount: 500 });
const courant = makeAccount({ id: 'cc', name: 'Compte courant', type: AccountType.COMPTE_COURANT, ownedAmount: 50 });

type Change = (split: SavingsSplit | undefined, from: string | undefined) => void;

const mount = (options: { accounts?: SavingsAccount[]; split?: SavingsSplit; from?: string; sample?: number } = {}) => {
  const onChange = vi.fn<Change>();
  const accounts = options.accounts ?? [courant, ldds, la, av];
  const Harness = () => {
    const [split, setSplit] = useState(options.split);
    const [from, setFrom] = useState(options.from);
    return (
      <SavingsSplitEditor
        accounts={accounts}
        split={split}
        from={from}
        sampleAmount={options.sample ?? 500}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        onChange={(s, f) => {
          onChange(s, f);
          setSplit(s);
          setFrom(f);
        }}
      />
    );
  };
  const toast = vi.fn<(t: Omit<ToastItem, 'id'>) => string>(() => 't');
  render(
    <ToastContext.Provider value={toast}>
      <Harness />
    </ToastContext.Provider>,
  );
  return { onChange, undo: () => must(toast.mock.lastCall?.[0].action, 'Annuler').onClick() };
};

const percents = () => screen.getAllByLabelText<HTMLInputElement>(/^Pourcentage pour /);
const percent = (i: number) => must(percents()[i], `pourcentage ${i}`);
const lines = () => screen.queryAllByRole('listitem').map(li => (li.textContent ?? '').replace(/\s/g, ' '));
const euros = (n: number) => formatEUR(n).replace(/\s/g, ' ');
/** Frappe complète dans un champ, du premier au dernier caractère, puis sortie. */
const fill = (i: number, value: string) => {
  fireEvent.focus(percent(i));
  for (let n = 1; n <= value.length; n++) fireEvent.change(percent(i), { target: { value: value.slice(0, n) } });
  if (value === '') fireEvent.change(percent(i), { target: { value } });
  fireEvent.blur(percent(i));
};
const page = () => (document.body.textContent ?? '').replace(/\s/g, ' ');
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('Répartition : mode automatique et passage en personnalisé', () => {
  it('automatique : la règle est dite, aucune saisie ni exemple', () => {
    mount();
    expect(screen.getByRole('button', { name: 'Automatique' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText(/Meilleur taux d'abord/)).toBeTruthy();
    expect(screen.queryByLabelText(/^Pourcentage/)).toBeNull();
    expect(page()).not.toContain('Exemple sur');
  });

  it('personnalisée avec Livret A et assurance vie : 50 % chacun est transmis', () => {
    const { onChange } = mount();
    press('Personnalisée');
    expect(onChange).toHaveBeenLastCalledWith(
      [
        { accountId: 'la', pct: 50 },
        { accountId: 'av', pct: 50 },
      ],
      undefined,
    );
    expect(lines()).toEqual([`Livret A${euros(250)}`, `Assurance Vie${euros(250)}`]);
  });

  it('sans ce duo : 100 % sur le premier compte d’épargne, jamais sur le compte courant', () => {
    const { onChange } = mount({ accounts: [courant, ldds] });
    press('Personnalisée');
    expect(onChange).toHaveBeenLastCalledWith([{ accountId: 'ldds', pct: 100 }], undefined);
    expect(screen.queryByRole('option', { name: 'Compte courant' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ajouter un compte' })).toBeNull();
  });

  it('aucun compte d’épargne : rien n’est inventé, on reste en automatique', () => {
    const { onChange } = mount({ accounts: [courant] });
    press('Personnalisée');
    expect(onChange).toHaveBeenLastCalledWith([], undefined);
    expect(screen.queryByLabelText(/^Pourcentage/)).toBeNull();
  });

  const mine: SavingsSplit = [
    { accountId: 'la', pct: 35 },
    { accountId: 'av', pct: 65 },
  ];

  it('passer en automatique pour comparer, puis revenir : 35 %, 65 % et la date sont retrouvés (AUDIT-UX-15)', () => {
    const { onChange } = mount({ split: mine, from: '2027-03-01' });
    press('Personnalisée');
    expect(onChange).not.toHaveBeenCalled();
    press('Automatique');
    expect(onChange).toHaveBeenLastCalledWith(undefined, undefined);
    press('Personnalisée');
    expect(onChange).toHaveBeenLastCalledWith(mine, '2027-03-01');
  });

  it('« Annuler » rend l’état exact ; une répartition refaite entre-temps n’est pas écrasée', () => {
    const { onChange, undo } = mount({ split: mine, from: '2027-03-01' });
    press('Automatique');
    act(undo);
    expect(onChange).toHaveBeenLastCalledWith(mine, '2027-03-01');
    press('Automatique');
    press('Personnalisée');
    fill(0, '40');
    onChange.mockClear();
    act(undo);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('Répartition : saisie des parts', () => {
  const half: SavingsSplit = [
    { accountId: 'la', pct: 50 },
    { accountId: 'av', pct: 50 },
  ];

  it('la virgule est acceptée et le nombre transmis ; le texte en cours de frappe n’est pas réécrit', () => {
    const { onChange } = mount({ split: half });
    fireEvent.focus(percent(0));
    fireEvent.change(percent(0), { target: { value: '33,' } });
    expect(percent(0).value).toBe('33,');
    fireEvent.change(percent(0), { target: { value: '33,5' } });
    expect(onChange).toHaveBeenLastCalledWith(
      [
        { accountId: 'la', pct: 33.5 },
        { accountId: 'av', pct: 50 },
      ],
      undefined,
    );
  });

  it.each([
    ['abc', 'Part non reconnue, la précédente est conservée. Écrivez par exemple 25 ou 12,5.'],
    ['12..5', 'Part non reconnue, la précédente est conservée. Écrivez par exemple 25 ou 12,5.'],
    ['-10', 'Une part ne peut pas être négative : la précédente est conservée.'],
  ])('« %s » est refusé avec une phrase, et la part d’avant reste', (value, sentence) => {
    const { onChange } = mount({ split: half });
    fill(0, value);
    expect(screen.getByRole('alert').textContent).toBe(sentence);
    expect(percent(0).getAttribute('aria-invalid')).toBe('true');
    expect(percent(0).value).toBe(value);
    expect(onChange.mock.lastCall?.[0] ?? half).toEqual(half);
    expect(page()).toContain('Total : 100 %');
    fill(0, '40');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(onChange.mock.lastCall?.[0]).toEqual([{ accountId: 'la', pct: 40 }, half[1]]);
  });

  it('champ vidé puis quitté : la part d’avant revient', () => {
    const { onChange } = mount({ split: half });
    fill(0, '');
    expect(percent(0).value).toBe('50');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('toutes les parts à 0 : le plan automatique est annoncé, pas un total « ramené à 100 % »', () => {
    mount({
      split: [
        { accountId: 'la', pct: 0 },
        { accountId: 'av', pct: 0 },
      ],
    });
    expect(page()).toContain('Total : 0 % (plan automatique tant que toutes les parts sont à 0)');
    expect(page()).not.toContain('ramené à 100 %');
    expect(lines()).toEqual([`Livret A${euros(500)}`]);
  });

  it('total à 99 % : il est dit, avec « ramené à 100 % », et l’exemple totalise quand même la somme entière', () => {
    mount({
      split: [
        { accountId: 'la', pct: 49 },
        { accountId: 'av', pct: 50 },
      ],
    });
    expect(page()).toContain('Total : 99 % (ramené à 100 % dans le calcul)');
    expect(lines()).toEqual([`Livret A${euros(247.47)}`, `Assurance Vie${euros(252.53)}`]);
  });

  it('total à 120 % : ramené à 100 % ; à 100 % tout juste, pas d’avertissement', () => {
    mount({
      split: [
        { accountId: 'la', pct: 70 },
        { accountId: 'av', pct: 50 },
      ],
    });
    expect(page()).toContain('Total : 120 % (ramené à 100 % dans le calcul)');
    fill(0, '50');
    expect(page()).toContain('Total : 100 %');
    expect(page()).not.toContain('ramené à 100 %');
  });

  it('trois tiers de 100 € : le centime restant est attribué, l’exemple affiché totalise 100 €', () => {
    mount({
      sample: 100,
      split: [
        { accountId: 'la', pct: 33.33 },
        { accountId: 'av', pct: 33.33 },
        { accountId: 'ldds', pct: 33.34 },
      ],
    });
    expect(lines()).toEqual([`Livret A${euros(33.33)}`, `Assurance Vie${euros(33.33)}`, `LDDS${euros(33.34)}`]);
    expect(page()).toContain('Total : 100 %');
  });

  it('sans montant à épargner, l’exemple porte sur 1 000 €', () => {
    mount({ sample: 0, split: half });
    expect(page()).toContain(`Exemple sur ${formatEUR(1000).replace(/\s/g, ' ')}`);
    expect(lines()).toEqual([`Livret A${euros(500)}`, `Assurance Vie${euros(500)}`]);
  });
});

describe('Répartition : comptes de la liste', () => {
  const only: SavingsSplit = [{ accountId: 'la', pct: 100 }];

  it('« Ajouter un compte » prend le premier compte libre à 0 %, puis disparaît quand tous y sont', () => {
    const { onChange } = mount({ split: only });
    press('Ajouter un compte');
    expect(onChange).toHaveBeenLastCalledWith([...only, { accountId: 'ldds', pct: 0 }], undefined);
    press('Ajouter un compte');
    expect(percents()).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'Ajouter un compte' })).toBeNull();
  });

  it('un compte déjà pris n’est pas proposé sur une autre ligne ; changer de compte garde la part', () => {
    const { onChange } = mount({
      split: [
        { accountId: 'la', pct: 60 },
        { accountId: 'av', pct: 40 },
      ],
    });
    const second = screen.getByRole('combobox', { name: 'Compte 2' });
    expect(
      within(second)
        .getAllByRole('option')
        .map(o => o.textContent),
    ).toEqual(['LDDS', 'Assurance Vie']);
    fireEvent.change(second, { target: { value: 'ldds' } });
    expect(onChange).toHaveBeenLastCalledWith(
      [
        { accountId: 'la', pct: 60 },
        { accountId: 'ldds', pct: 40 },
      ],
      undefined,
    );
  });

  it('retirer une ligne ne laisse pas sa frappe en cours sur la suivante ; retirer la dernière repasse en automatique', () => {
    const { onChange } = mount({
      from: '2027-03-01',
      split: [
        { accountId: 'la', pct: 60 },
        { accountId: 'av', pct: 40 },
      ],
    });
    fill(0, '7x');
    removeRow(0);
    expect(percent(0).value).toBe('40');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(onChange).toHaveBeenLastCalledWith([{ accountId: 'av', pct: 40 }], '2027-03-01');
    removeRow(0);
    expect(onChange).toHaveBeenLastCalledWith(undefined, undefined);
  });

  it('compte supprimé : c’est dit, et « Le retirer » transmet la répartition sans lui', () => {
    const { onChange } = mount({
      split: [
        { accountId: 'la', pct: 50 },
        { accountId: 'disparu', pct: 50 },
      ],
    });
    expect(page()).toContain('Un compte de votre répartition a été supprimé');
    // Sa ligne le dit : elle n'affiche pas le nom d'un autre compte à sa place.
    const gone = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Compte 2' });
    expect(gone.selectedOptions[0]?.textContent).toBe('Compte supprimé');
    expect(screen.getByLabelText('Pourcentage pour Compte supprimé')).toBeTruthy();
    expect(lines()).toEqual([`Livret A${euros(500)}`]);
    press('Le retirer');
    expect(onChange).toHaveBeenLastCalledWith([{ accountId: 'la', pct: 50 }], undefined);
    expect(page()).not.toContain('a été supprimé');
  });
});

describe('Répartition : date de début', () => {
  const only: SavingsSplit = [{ accountId: 'la', pct: 100 }];

  it('vide : dès maintenant ; choisie : transmise et le plan automatique est annoncé jusque-là ; effacée : retirée', () => {
    const { onChange } = mount({ split: only });
    expect(page()).toContain('(vide = dès maintenant)');
    const date = screen.getByLabelText(/À partir du/);
    fireEvent.change(date, { target: { value: '2028-02-29' } });
    expect(onChange).toHaveBeenLastCalledWith(only, '2028-02-29');
    expect(page()).toContain("(plan automatique jusqu'au 29/02/2028)");
    fireEvent.change(date, { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith(only, undefined);
  });
});

describe('Répartition : extrêmes', () => {
  it('nom de 150 caractères et montant à sept chiffres : affichés en entier, plafond et reste dits', () => {
    const name = `Livret ${'très '.repeat(28)}long`;
    mount({
      accounts: [{ ...la, name }, av],
      sample: 1234567,
      split: [{ accountId: 'la', pct: 100 }],
    });
    expect(screen.getByRole('option', { name })).toBeTruthy();
    const room = legalCeiling(AccountType.LIVRET_A, DEFAULT_FISCAL_CONFIG) - 1000;
    expect(lines()).toContain(`${name}${euros(room)}`);
    expect(page()).toContain(`${name} est plein : ${euros(1234567 - room)} de votre répartition`);
  });
});

function removeRow(i: number) {
  fireEvent.click(
    must(screen.getAllByRole('button', { name: 'Retirer ce compte de la répartition' })[i], `ligne ${i}`),
  );
}
