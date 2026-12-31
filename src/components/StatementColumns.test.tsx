// @vitest-environment jsdom
// Colonnes d'un relevé CSV : ce que chaque menu transmet, et l'aperçu qui aide à choisir.
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { StatementColumns } from './StatementColumns';
import type { CsvMapping, CsvTable } from '../lib/statementFiles';

afterEach(cleanup);

const table: CsvTable = {
  header: ['Date', 'Libellé', 'Montant', ''],
  rows: [
    ['01/01/2027', 'Premier', '-10,00', 'a'],
    ['02/01/2027', 'Deuxième', '20,00', 'b'],
    ['03/01/2027', 'Troisième', '-30,00', 'c'],
    ['04/01/2027', 'Quatrième', '40,00', 'd'],
  ],
};
const unknown: CsvMapping = { date: -1, label: -1, amount: -1, debit: -1, credit: -1, balance: -1 };

const mount = (mapping: CsvMapping = unknown, t: CsvTable = table) => {
  const onChange = vi.fn<(m: CsvMapping) => void>();
  const Harness = () => {
    const [value, setValue] = useState(mapping);
    return (
      <StatementColumns
        table={t}
        mapping={value}
        onChange={m => {
          onChange(m);
          setValue(m);
        }}
      />
    );
  };
  render(<Harness />);
  return { onChange };
};
const menu = (name: string) => screen.getByRole<HTMLSelectElement>('combobox', { name });
const choose = (name: string, value: string) => fireEvent.change(menu(name), { target: { value } });
const mode = 'Les montants sont écrits dans';

describe('Colonnes du relevé', () => {
  it('rien de reconnu : chaque menu attend un choix et dit que rien n’est enregistré avant relecture', () => {
    mount();
    for (const name of ["Date de l'opération", 'Libellé', 'Montant'])
      expect(menu(name).selectedOptions[0]?.textContent).toBe('Choisir une colonne');
    expect(menu('Solde (facultatif)').selectedOptions[0]?.textContent).toBe('Pas de colonne de solde');
    expect(screen.getByText("rien n'est enregistré avant la relecture")).toBeTruthy();
  });

  it('aperçu des trois premières lignes seulement ; une colonne sans titre est numérotée', () => {
    mount();
    const region = screen.getByRole('region', { name: 'Aperçu des trois premières lignes du fichier' });
    expect(within(region).getAllByRole('row')).toHaveLength(4);
    expect(within(region).getByRole('columnheader', { name: '4. Sans titre' })).toBeTruthy();
    expect(within(region).getByText('Troisième')).toBeTruthy();
    expect(within(region).queryByText('Quatrième')).toBeNull();
  });

  it('chaque choix est transmis en numéro de colonne, sans toucher aux autres', () => {
    const { onChange } = mount();
    choose("Date de l'opération", '0');
    choose('Libellé', '1');
    choose('Montant', '2');
    choose('Solde (facultatif)', '3');
    expect(onChange).toHaveBeenLastCalledWith({ ...unknown, date: 0, label: 1, amount: 2, balance: 3 });
  });

  it('passer en débit et crédit oublie la colonne « Montant », et revenir oublie débit et crédit', () => {
    const { onChange } = mount({ ...unknown, date: 0, amount: 2 });
    choose(mode, 'two');
    expect(onChange).toHaveBeenLastCalledWith({ ...unknown, date: 0 });
    expect(screen.queryByRole('combobox', { name: 'Montant' })).toBeNull();
    choose("Débit (sorties d'argent)", '2');
    choose("Crédit (entrées d'argent)", '3');
    expect(onChange).toHaveBeenLastCalledWith({ ...unknown, date: 0, debit: 2, credit: 3 });
    choose(mode, 'one');
    expect(onChange).toHaveBeenLastCalledWith({ ...unknown, date: 0 });
    expect(menu('Montant').value).toBe('-1');
  });

  it('colonnes débit et crédit déjà reconnues : le mode à deux colonnes est ouvert d’office', () => {
    mount({ ...unknown, credit: 2 });
    expect(menu(mode).value).toBe('two');
    expect(menu("Crédit (entrées d'argent)").value).toBe('2');
  });

  it('fichier sans aucune ligne : l’en-tête seul reste, les menus aussi', () => {
    mount(unknown, { header: ['Date'], rows: [] });
    expect(screen.getAllByRole('row')).toHaveLength(1);
    expect(menu("Date de l'opération").options).toHaveLength(2);
  });

  it('titre de 150 caractères et montant à sept chiffres négatif : repris tels quels', () => {
    const title = 'Colonne '.repeat(19).trim();
    mount(unknown, { header: [title], rows: [['-1 234 567,89']] });
    expect(screen.getByRole('columnheader', { name: `1. ${title}` })).toBeTruthy();
    expect(screen.getByRole('cell', { name: '-1 234 567,89' })).toBeTruthy();
    expect(within(menu('Montant')).getByRole('option', { name: `1. ${title}` })).toBeTruthy();
  });
});
