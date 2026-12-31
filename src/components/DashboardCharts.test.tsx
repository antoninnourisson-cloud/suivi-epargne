// @vitest-environment jsdom
// Graphiques de l'Accueil : la phrase, la légende et le tableau disent les mêmes montants que les données reçues.
import { cloneElement, isValidElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { InstitutionChart, StackedSavingsChart, type StackedPoint } from './DashboardCharts';
import { formatEUR } from '../lib/format';
import { makeAccount } from '../test/factories';
import { AccountType } from '../types';

// jsdom ne mesure rien : on donne une taille au tracé pour qu'il soit réellement dessiné.
vi.mock('recharts', async importOriginal => ({
  ...(await importOriginal<typeof import('recharts')>()),
  ResponsiveContainer: ({ children }: { children: ReactNode }) =>
    isValidElement<{ width: number; height: number }>(children)
      ? cloneElement(children, { width: 800, height: 320 })
      : children,
}));

afterEach(cleanup);

const flat = (s: string | null) => (s ?? '').replace(/\s/g, ' ');
const euros = (n: number) => flat(formatEUR(n, 0));
const la = makeAccount({ id: 'la', name: 'Livret A' });
const pel = makeAccount({ id: 'pel', name: 'PEL', type: AccountType.PEL });
const point = (date: string, a: number, b: number): StackedPoint => ({
  date,
  displayDate: date.slice(5),
  la: a,
  pel: b,
  total: a + b,
});

const stacked = (stackedData: StackedPoint[], accounts = [la, pel]) =>
  render(
    <StackedSavingsChart
      stackedData={stackedData}
      accounts={accounts}
      getAccountColor={() => '#106b4d'}
      isConstrainedAccount={t => t === AccountType.PEL}
    />,
  );
const cells = () =>
  within(screen.getByRole('table'))
    .getAllByRole('row')
    .map(r => [...r.children].map(c => flat(c.textContent)));
const summary = () => flat(document.querySelector('p')?.textContent ?? '');

describe('Courbe d’évolution', () => {
  const data = [point('2026-11-05', 1000, 500), point('2026-11-30', 1200, 500), point('2027-01-15', 2000, 700)];

  it('la phrase compare le premier et le dernier point ; la légende donne le dernier solde de chaque compte', () => {
    stacked(data);
    expect(summary()).toContain(`est passée de ${euros(1500)} à ${euros(2700)}`);
    const items = within(screen.getByRole('list', { name: 'Comptes, solde à la fin de la période' })).getAllByRole(
      'listitem',
    );
    expect(items.map(i => flat(i.textContent))).toEqual([
      expect.stringMatching(new RegExp(`Livret A.*${euros(2000)}`)),
      expect.stringMatching(new RegExp(`PEL.*${euros(700)}`)),
    ]);
  });

  it('« Voir les données » : un relevé par mois, le dernier disponible, puis retour au graphique', () => {
    stacked(data);
    expect(screen.queryByRole('table')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Voir les données' }));
    expect(cells()).toEqual([
      ['Date', 'Livret A', 'PEL', 'Total'],
      ['30 novembre 2026', euros(1200), euros(500), euros(1700)],
      ['15 janvier 2027', euros(2000), euros(700), euros(2700)],
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Revenir au graphique' }));
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('vide : il est dit qu’il n’y a rien sur la période', () => {
    stacked([], []);
    expect(summary()).toBe('Aucune donnée sur cette période.');
  });

  it('sans total fourni, il est recalculé compte par compte, découvert compris', () => {
    stacked([
      { date: '2027-01-01', displayDate: 'a', la: 100, pel: 0 },
      { date: '2027-01-15', displayDate: 'b', la: -250, pel: 100 },
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Voir les données' }));
    expect(cells().at(-1)).toEqual(['15 janvier 2027', euros(-250), euros(100), euros(-150)]);
  });

  it('montants à sept chiffres : l’axe passe en milliers', () => {
    stacked([point('2027-01-01', 1_000_000, 0), point('2027-01-15', 1_234_567, 0)]);
    expect(flat(document.body.textContent)).toContain('k€');
    expect(summary()).toContain(euros(1_234_567));
  });
});

describe('Répartition par établissement', () => {
  const data = [
    { name: 'Banque B', value: 1000 },
    { name: 'Banque A', value: 3000 },
  ];

  it('le total est celui de votre part ; le tableau va du plus gros au plus petit, avec le pourcentage', () => {
    render(<InstitutionChart data={data} />);
    expect(summary()).toBe(`Votre part, hors capital de vos parents : ${euros(4000)}.`);
    fireEvent.click(screen.getByRole('button', { name: 'Voir les données' }));
    expect(cells()).toEqual([
      ['Établissement', 'Votre part', 'Part du total'],
      ['Banque A', euros(3000), '75 %'],
      ['Banque B', euros(1000), '25 %'],
    ]);
  });

  it('sans part des parents : « Le total de vos comptes », colonne « Montant »', () => {
    render(<InstitutionChart data={data} withParents={false} />);
    expect(summary()).toBe(`Le total de vos comptes : ${euros(4000)}.`);
    fireEvent.click(screen.getByRole('button', { name: 'Voir les données' }));
    expect(screen.getByRole('columnheader', { name: 'Montant' })).toBeTruthy();
    expect(document.body.textContent).not.toContain('parents');
  });

  it('vide : « Aucun compte » ; total nul : aucun pourcentage inventé', () => {
    const { unmount } = render(<InstitutionChart data={[]} />);
    expect(summary()).toBe("Aucun compte pour l'instant.");
    unmount();
    render(<InstitutionChart data={[{ name: 'Banque A', value: 0 }]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Voir les données' }));
    expect(cells()[1]).toEqual(['Banque A', euros(0), '—']);
  });

  it('nom de 150 caractères et montant à sept chiffres : entiers dans le tableau', () => {
    const name = 'Établissement '.repeat(11).trim();
    render(<InstitutionChart data={[{ name, value: 1_234_567 }]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Voir les données' }));
    expect(cells()[1]).toEqual([name, euros(1_234_567), '100 %']);
  });
});
