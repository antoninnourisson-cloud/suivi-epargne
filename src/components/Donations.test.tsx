// @vitest-environment jsdom
// Dons et impôts : champs Material 3 reliés à leur libellé, erreurs annoncées, état vide avec
// action, suppression qui garde le focus dans la liste (WCAG 2.4.3), aide à la déclaration.
import { describe, it, expect, vi, afterEach } from 'vitest';
import React, { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Donation } from '../types';

vi.mock('../services/googleDriveService', () => ({ openDrivePicker: vi.fn() }));

import { Donations } from './Donations';
import { UNREADABLE_DAY } from '../lib/schemaLists';
import { focusAfterRemoval, FOCUS_AFTER_REMOVAL } from './focusAfterRemoval';
import { ToastContext, type ToastItem } from './Toast';

afterEach(cleanup);

const year = new Date().getFullYear();
const don = (id: string, organization: string, day: string, amount = 100): Donation => ({
  id,
  date: `${year}-${day}`,
  amount,
  organization,
  rate: 66,
  receiptReceived: true,
});

const Harness: React.FC<{ initial: Donation[]; taxHelper?: React.ReactNode; spy?: (list: Donation[]) => void }> = ({
  initial,
  taxHelper,
  spy,
}) => {
  const [list, setList] = useState(initial);
  spy?.(list);
  return (
    <ToastContext.Provider value={addToast}>
      <Donations donations={list} onUpdate={setList} taxHelper={taxHelper} />
    </ToastContext.Provider>
  );
};
const toasts: Omit<ToastItem, 'id'>[] = [];
const addToast = (t: Omit<ToastItem, 'id'>) => {
  toasts.push(t);
  return 't';
};
const undo = (t = toasts.at(-1)) => act(() => t!.action!.onClick());
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

/** Actions d'un don : repliées sous « ⋮ ». */
const menuOf = (name: string) => screen.getByRole('button', { name: `Actions pour le don à ${name}` });
const pick = (action: 'Modifier' | 'Supprimer', name: string) => {
  fireEvent.click(menuOf(name));
  fireEvent.click(screen.getByRole('menuitem', { name: action }));
};

describe('Dons et impôts', () => {
  it('état vide : une action mène au formulaire, dont les champs sont reliés', () => {
    render(<Harness initial={[]} />);
    expect(screen.getByText(`Aucun don noté pour ${year}`)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Noter un don' }));
    expect(document.activeElement).toBe(screen.getByLabelText('Association'));
    expect(screen.getByLabelText('Montant')).toBeTruthy();
    expect(screen.getByLabelText('Date du don')).toBeTruthy();
    expect(screen.getByLabelText('Note (facultative)')).toBeTruthy();
  });

  it('erreurs annoncées, puis don ajouté à la liste', () => {
    render(<Harness initial={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter le don' }));
    expect(screen.getByRole('alert').textContent).toMatch(/Indiquez l'association/);
    fireEvent.change(screen.getByLabelText('Association'), { target: { value: 'Restos du cœur' } });
    fireEvent.change(screen.getByLabelText('Montant'), { target: { value: '50,5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter le don' }));
    expect(menuOf('Restos du cœur')).toBeTruthy();
  });

  it('refuse une date hors bornes (« 0024 », « 2062 »), arrondit le montant au centime et annonce l’ajout avec « Annuler » (AUDIT-BUG-23)', () => {
    let saved: Donation[] = [];
    render(
      <Harness
        initial={[]}
        spy={l => {
          saved = l;
        }}
      />,
    );
    fireEvent.change(screen.getByLabelText('Association'), { target: { value: 'Croix-Rouge' } });
    fireEvent.change(screen.getByLabelText('Montant'), { target: { value: '20,555' } });

    fireEvent.change(screen.getByLabelText('Date du don'), { target: { value: '0024-12-10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter le don' }));
    expect(screen.getByRole('alert').textContent).toMatch(/plus de 10 ans/);
    expect(saved).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('Date du don'), { target: { value: '2062-05-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter le don' }));
    expect(screen.getByRole('alert').textContent).toMatch(/futur/);
    expect(saved).toHaveLength(0);

    // Le 1er janvier : jamais dans le futur, quel que soit le jour où le test tourne.
    fireEvent.change(screen.getByLabelText('Date du don'), { target: { value: `${year}-01-01` } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter le don' }));
    expect(saved).toHaveLength(1);
    expect(saved[0].amount).toBe(20.56);
    expect(toasts.at(-1)!.message.replace(/\s/g, ' ')).toBe('Don de 20,56 € à Croix-Rouge noté');
    undo();
    expect(saved).toHaveLength(0);
  });

  it('don repris sans date lisible (fichier abîmé) : montré chaque année, sa date redemandée', () => {
    let saved: Donation[] = [];
    render(
      <Harness
        initial={[don('a', 'Asso', '01-02'), { ...don('b', 'Perdu', '01-01'), date: UNREADABLE_DAY }]}
        spy={l => {
          saved = l;
        }}
      />,
    );
    expect([...(screen.getByLabelText('Année') as HTMLSelectElement).options].map(o => o.text)).toEqual([String(year)]);
    expect(screen.getByText('Date à corriger')).toBeTruthy();
    pick('Modifier', 'Perdu');
    expect((screen.getByLabelText('Date du don') as HTMLInputElement).value).toBe('');
    click('Enregistrer');
    expect(screen.getByText('Indiquez la date du don.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Date du don'), { target: { value: `${year}-01-01` } });
    click('Enregistrer');
    expect(saved.find(d => d.id === 'b')).toMatchObject({ date: `${year}-01-01`, amount: 100 });
    expect(screen.queryByText('Date à corriger')).toBeNull();
  });

  it('don déjà enregistré à une date impossible ou ancienne : visible, corrigeable, supprimable (relecture du lot 1.6)', () => {
    const at = (id: string, date: string): Donation => ({ ...don(id, id, '01-01'), date });
    let saved: Donation[] = [];
    render(
      <Harness
        initial={[at('Futur', '2062-12-10'), at('Faute', '0024-12-10'), at('Ancien', `${year - 11}-02-01`)]}
        spy={l => {
          saved = l;
        }}
      />,
    );
    const select = screen.getByLabelText('Année') as HTMLSelectElement;
    expect([...select.options].map(o => o.text)).toEqual(['2062', String(year), String(year - 11), '0024']);
    for (const [y, name] of [
      ['2062', 'Futur'],
      ['24', 'Faute'],
    ]) {
      fireEvent.change(select, { target: { value: y } });
      expect(screen.getByText(/Date à corriger/)).toBeTruthy();
      expect(menuOf(name)).toBeTruthy();
    }
    // Un don ancien, juste, se corrige sans qu'on lui réclame une autre date.
    fireEvent.change(select, { target: { value: String(year - 11) } });
    expect(screen.queryByText(/Date à corriger/)).toBeNull();
    pick('Modifier', 'Ancien');
    type('Montant', '45');
    click('Enregistrer');
    expect(saved.find(d => d.id === 'Ancien')).toMatchObject({ amount: 45, date: `${year - 11}-02-01` });
  });

  it('« Annuler » une correction garde le reçu coché entre-temps, et une correction plus récente', () => {
    let saved: Donation[] = [];
    render(
      <Harness
        initial={[{ ...don('a', 'Croix-Rouge', '01-01', 30), receiptReceived: false }]}
        spy={l => {
          saved = l;
        }}
      />,
    );
    const correct = (amount: string) => {
      pick('Modifier', 'Croix-Rouge');
      type('Montant', amount);
      click('Enregistrer');
      return toasts.at(-1);
    };
    const first = correct('50');
    click('reçu à recevoir');
    undo(first);
    expect(saved[0]).toMatchObject({ amount: 30, receiptReceived: true });
    const second = correct('60');
    correct('70');
    undo(second);
    expect(saved[0].amount).toBe(70);
  });

  it('ajout annulé pendant qu’on le modifie : la saisie devient un nouveau don, elle n’est pas perdue', () => {
    let saved: Donation[] = [];
    render(
      <Harness
        initial={[]}
        spy={l => {
          saved = l;
        }}
      />,
    );
    type('Association', 'Restos');
    type('Montant', '30');
    click('Ajouter le don');
    const added = toasts.at(-1);
    pick('Modifier', 'Restos');
    undo(added);
    expect(saved).toHaveLength(0);
    expect(screen.getByRole('heading', { name: 'Nouveau don' })).toBeTruthy();
    type('Montant', '80');
    click('Ajouter le don');
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ amount: 80, organization: 'Restos' });
    expect(toasts.at(-1)!.message).toMatch(/noté/);
  });

  it('un nom très long ne cache jamais le montant, et les actions sont dans le menu (AUDIT-UI-18)', () => {
    const name = 'Fondation pour le logement des défavorisés '.repeat(4).trim();
    render(<Harness initial={[don('a', name, '03-01', 20)]} />);
    const line = within(screen.getByText(name).closest('li')!);
    const amount = line.getByText(/^20\s€$/);
    expect(amount.closest('.line-clamp-2')).toBeNull();
    expect(screen.getByText(name).closest('.line-clamp-2')).toBeTruthy();
    expect(line.getByText('Réduction de 66 %')).toBeTruthy();
    fireEvent.click(menuOf(name));
    expect(screen.getAllByRole('menuitem').map(i => i.textContent)).toEqual(['Modifier', 'Supprimer']);
  });

  it('suppression : le focus va sur le don voisin, puis sur le formulaire quand la liste est vide', async () => {
    render(<Harness initial={[don('a', 'Alpha', '03-01'), don('b', 'Bravo', '02-01')]} />);
    pick('Supprimer', 'Alpha');
    await waitFor(() => expect(document.activeElement?.getAttribute('aria-label')).toBe('Actions pour le don à Bravo'));
    pick('Supprimer', 'Bravo');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Association')));
  });

  it("l'aide à la déclaration reste affichée et joignable depuis la carte", () => {
    render(<Harness initial={[don('a', 'Alpha', '03-01')]} taxHelper={<section id="tax-return">Aide</section>} />);
    expect(screen.getByText('Aide')).toBeTruthy();
    expect(screen.getByRole('button', { name: "Voir l'aide à la déclaration" })).toBeTruthy();
  });
});

describe('focusAfterRemoval', () => {
  const list = (n: number) => {
    const ul = document.createElement('ul');
    for (let i = 0; i < n; i++) {
      const b = document.createElement('button');
      b.setAttribute(FOCUS_AFTER_REMOVAL, '');
      b.textContent = `b${i}`;
      ul.appendChild(b);
    }
    document.body.appendChild(ul);
    return ul;
  };

  it("vise l'élément à la même place, ou le dernier si on a supprimé le dernier", async () => {
    const ul = list(2);
    focusAfterRemoval(() => ul, 5);
    await waitFor(() => expect(document.activeElement?.textContent).toBe('b1'));
    focusAfterRemoval(() => ul, 0);
    await waitFor(() => expect(document.activeElement?.textContent).toBe('b0'));
    ul.remove();
  });

  it('liste vide ou absente : repli', async () => {
    const fallback = document.createElement('button');
    document.body.appendChild(fallback);
    focusAfterRemoval(
      () => null,
      0,
      () => fallback,
    );
    await waitFor(() => expect(document.activeElement).toBe(fallback));
    fallback.remove();
  });

  it("repli désactivé ou absent : le titre de l'écran prend le focus, jamais <body>", async () => {
    const main = document.createElement('main');
    const title = document.createElement('h2');
    title.textContent = 'Écran';
    const disabled = document.createElement('button');
    disabled.disabled = true;
    main.append(title, disabled);
    document.body.appendChild(main);
    focusAfterRemoval(
      () => null,
      0,
      () => disabled,
    );
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(title.tabIndex).toBe(-1);
    (document.activeElement as HTMLElement).blur();
    focusAfterRemoval(
      () => null,
      0,
      () => null,
    );
    await waitFor(() => expect(document.activeElement).toBe(title));
    main.remove();
  });
});
