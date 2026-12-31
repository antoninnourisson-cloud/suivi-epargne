// @vitest-environment jsdom
// Plan solo (écran Part parentale) : carte du kit, champ « Épargne par mois » relié à son
// libellé, tableau année par année qui suit la saisie, montant illisible signalé.
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { SoloPlanCard } from './SoloPlanCard';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { AccountType, type SavingsAccount } from '../types';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 1, 10) });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
/** Le plan est replié, et ses chiffres sont d'abord dessinés : on ouvre le tableau. */
const openData = () => fireEvent.click(screen.getByRole('button', { name: 'Voir les données' }));

const accounts: SavingsAccount[] = [
  {
    id: 'la',
    name: 'Livret A',
    type: AccountType.LIVRET_A,
    institution: 'B',
    ownedAmount: 10000,
    parentalCapital: 9000,
    totalAmount: 19000,
    interestRate: 0,
    movements: [],
  },
  {
    id: 'av',
    name: 'AV',
    type: AccountType.ASSURANCE_VIE,
    institution: 'B',
    ownedAmount: 0,
    parentalCapital: 0,
    totalAmount: 0,
    interestRate: 0,
    movements: [],
  },
];

describe('SoloPlanCard', () => {
  it('part de votre seule part, et le tableau suit l’épargne saisie', () => {
    render(
      <SoloPlanCard
        accounts={accounts}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        monthPlan={1000}
        restitutionISO="2027-01-01"
      />,
    );
    expect(screen.getByRole('heading', { name: 'Votre plan solo 2027-2030' })).toBeTruthy();
    const field = screen.getByLabelText('Épargne par mois') as HTMLInputElement;
    expect(field.value).toBe('1000');
    openData();
    const table = screen.getByRole('table', { name: 'Épargne au 31 décembre de chaque année' });
    const firstYear = within(table).getAllByRole('row')[1];
    expect(firstYear.textContent).toMatch(/2027/);
    expect(firstYear.textContent).toMatch(/22\s000\s€/);

    fireEvent.change(field, { target: { value: '0' } });
    expect(within(table).getAllByRole('row')[1].textContent).toMatch(/10\s000\s€/);
    expect(document.body.innerHTML).not.toMatch(/(slate|indigo|amber)-\d/);
  });

  it('placement sans taux saisi : même hypothèse de rendement qu’au Rendement, et elle est dite', () => {
    const pea: SavingsAccount = {
      id: 'pea',
      name: 'PEA',
      type: AccountType.PEA,
      institution: 'B',
      ownedAmount: 10000,
      parentalCapital: 0,
      totalAmount: 10000,
      interestRate: 0,
      movements: [],
    };
    const hypotheses = {
      rates: { pea: 5 },
      assumptions: [{ id: 'pea', name: 'PEA', rate: 5, source: 'observed' as const, since: '2023-01-01' }],
    };
    render(
      <SoloPlanCard
        accounts={[pea]}
        hypotheses={hypotheses}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        monthPlan={0}
        restitutionISO="2027-01-01"
      />,
    );
    openData();
    expect(screen.getByRole('note').textContent).toMatch(
      /PEA : \+5\s% par an, la performance observée depuis janvier 2023/,
    );
    const firstYear = within(screen.getByRole('table')).getAllByRole('row')[1];
    // 10 000 € à 5 % par an (versés chaque mois, nets des prélèvements sociaux d'un retrait) : plus de 10 000 € fin 2027.
    expect(firstYear.textContent).not.toMatch(/10\s000\s€/);
  });

  it('prêt étudiant : vos mensualités sont déduites, et la carte le dit', () => {
    render(
      <SoloPlanCard
        accounts={accounts}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        monthPlan={1000}
        restitutionISO="2027-01-01"
        loanOut={{ pay: [0, 310, 310], reserve: [], until: '2027-02-05' }}
      />,
    );
    openData();
    // Sans prêt : 22 000 € fin 2027.
    expect(within(screen.getByRole('table')).getAllByRole('row')[1].textContent).toMatch(/21\s380\s€/);
    expect(
      screen.getByText(/Dans ces chiffres, vos mensualités de prêt étudiant sont déduites jusqu'en février 2027\./),
    ).toBeTruthy();
  });

  it('montant illisible : signalé sous le champ', () => {
    render(<SoloPlanCard accounts={accounts} fiscalConfig={DEFAULT_FISCAL_CONFIG} restitutionISO="2027-01-01" />);
    const field = screen.getByLabelText('Épargne par mois');
    fireEvent.change(field, { target: { value: '12a' } });
    expect(screen.getByRole('alert').textContent).toMatch(/Montant non reconnu/);
    expect(field.getAttribute('aria-invalid')).toBe('true');
  });

  it('montant négatif : refusé avec une phrase, jamais calculé comme 0 € en silence', () => {
    render(<SoloPlanCard accounts={accounts} fiscalConfig={DEFAULT_FISCAL_CONFIG} restitutionISO="2027-01-01" />);
    fireEvent.change(screen.getByLabelText('Épargne par mois'), { target: { value: '-500' } });
    expect(screen.getByRole('alert').textContent).toBe(
      'Un versement ne peut pas être négatif : le plan est calculé avec 0 €.',
    );
  });

  it("le champ suit votre plan du mois, tant que vous n'y avez pas touché", () => {
    const card = (monthPlan: number) => (
      <SoloPlanCard
        accounts={accounts}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        monthPlan={monthPlan}
        restitutionISO="2027-01-01"
      />
    );
    const { rerender } = render(card(500));
    const field = () => screen.getByLabelText('Épargne par mois') as HTMLInputElement;
    rerender(card(900));
    expect(field().value).toBe('900');
    fireEvent.change(field(), { target: { value: '650' } });
    rerender(card(1200));
    expect(field().value).toBe('650');
  });

  it('une barre par année, une couleur par compte nommée en légende ; le détail au tableau, un compte par colonne', () => {
    render(
      <SoloPlanCard
        accounts={[
          ...accounts,
          {
            ...accounts[0],
            id: 'lep',
            name: 'LEP',
            type: AccountType.LEP,
            ownedAmount: 7000,
            parentalCapital: 0,
            totalAmount: 7000,
          },
        ]}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        restitutionISO="2027-01-01"
      />,
    );
    fireEvent.change(screen.getByLabelText('Épargne par mois'), { target: { value: '0' } });
    const legend = screen.getByRole('list', { name: 'Comptes' });
    expect(
      within(legend)
        .getAllByRole('listitem')
        .map(li => li.textContent),
    ).toEqual(['Livret A', 'LEP']);
    openData();
    expect(
      within(screen.getByRole('table'))
        .getAllByRole('columnheader')
        .map(h => h.textContent),
    ).toEqual(['Fin', 'Total', 'Livret A', 'LEP']);
  });
});
