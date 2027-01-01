// @vitest-environment jsdom
// « Mes comptes » : fraîcheur du solde de chaque compte (« Confirmer le solde »), total d'une
// étiquette (projet), performance d'un placement.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { AccountsView } from './AccountsView';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { AccountType, type SavingsAccount } from '../types';
import { localTodayISO } from '../lib/dates';

afterEach(cleanup);

const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const acc = (over: Partial<SavingsAccount>): SavingsAccount => ({
  id: 'a',
  name: 'Livret A',
  type: AccountType.LIVRET_A,
  institution: 'Banque',
  totalAmount: 1000,
  ownedAmount: 1000,
  parentalCapital: 0,
  movements: [],
  ...over,
});

const setup = (accounts: SavingsAccount[], opened?: string) => {
  const handleSaveAccount = vi.fn();
  render(
    <AccountsView
      accounts={accounts}
      fiscalConfig={DEFAULT_FISCAL_CONFIG}
      onApplyRates={vi.fn(() => null)}
      setView={vi.fn()}
      editingAccount={accounts.find(a => a.id === opened)}
      setEditingAccount={vi.fn()}
      showForm={false}
      setShowForm={vi.fn()}
      handleSaveAccount={handleSaveAccount}
      handleDeleteAccount={vi.fn()}
      handleDeleteMovement={vi.fn()}
      onEditMovement={vi.fn()}
      onExplain={vi.fn(() => true)}
      hasParental={false}
    />,
  );
  return { handleSaveAccount };
};

/** Fiche dépliée d'un compte : la ligne juste sous la sienne. */
const detailsOf = (name: string) => rowOf(name).nextElementSibling as HTMLElement;
const rowOf = (name: string) => screen.getByRole('button', { name: `${name} : voir les mouvements` }).closest('tr')!;

describe('Mes comptes', () => {
  it('aucun compte : un accueil et son bouton, sans tableau ni lien vers les mouvements (AUDIT-UI-23)', () => {
    setup([]);
    expect(screen.getByText('Ajoutez votre premier compte')).toBeTruthy();
    expect(screen.getAllByRole('button').map(b => b.textContent?.trim())).toEqual(['Ajouter un compte']);
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('fraîcheur : « Confirmer le solde » sur un compte en retard date le solde du jour', () => {
    const { handleSaveAccount } = setup([
      acc({ id: 'lep', name: 'LEP', type: AccountType.LEP, balanceCheckedAt: daysAgo(120) }),
      acc({ id: 'cc', name: 'Compte courant', type: AccountType.COMPTE_COURANT, balanceCheckedAt: daysAgo(2) }),
    ]);
    const lep = within(rowOf('LEP'));
    expect(lep.getByText(/Solde vérifié il y a 4 mois/)).toBeTruthy();
    fireEvent.click(lep.getByRole('button', { name: /Confirmer le solde/ }));
    expect(handleSaveAccount).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'lep', balanceCheckedAt: localTodayISO() }),
    );
    const cc = within(rowOf('Compte courant'));
    expect(cc.getByText('Solde vérifié il y a 2 jours')).toBeTruthy();
    expect(cc.queryByRole('button', { name: /Confirmer le solde/ })).toBeNull();
  });

  it('total des comptes : la somme des lignes, et le total de la banque avec la part des parents (AUDIT-PROD-01)', () => {
    const list = [
      acc({ id: 'la', name: 'Livret A', ownedAmount: 8200.1, parentalCapital: 500, totalAmount: 8700.1 }),
      acc({ id: 'ld', name: 'LDDS', ownedAmount: 7500.2, totalAmount: 7500.2 }),
    ];
    setup(list);
    const total = screen.getByRole('rowheader', { name: 'Total' }).closest('tr')!.textContent!.replace(/\s/g, ' ');
    expect(total).toContain('15 700,30 €');
    expect(total).toContain('Total banque : 16 200,30 €');
    cleanup();
    setup(list.slice(0, 1));
    expect(screen.queryByRole('rowheader', { name: 'Total' })).toBeNull();
  });

  it('compte partagé avec les parents : on confirme le total que la banque affiche, visible aussi sur téléphone', () => {
    const { handleSaveAccount } = setup([
      acc({
        id: 'lep',
        name: 'LEP',
        type: AccountType.LEP,
        ownedAmount: 7500,
        parentalCapital: 2500,
        totalAmount: 10000,
        balanceCheckedAt: daysAgo(120),
      }),
    ]);
    const lep = within(rowOf('LEP'));
    expect(lep.getByText(/10\s000\s€ à la banque/).closest('[class*="max-sm:hidden"]')).toBeNull();
    fireEvent.click(lep.getByRole('button', { name: /^Confirmer 10\s000\s€ de LEP/ }));
    expect(handleSaveAccount).toHaveBeenCalledWith(expect.objectContaining({ id: 'lep', totalAmount: 10000 }));
  });

  it('compte courant vérifié il y a 20 jours : « Confirmer le solde » proposé (l’argent qui dort n’est chiffré que sur 15 jours)', () => {
    const { handleSaveAccount } = setup([
      acc({ id: 'cc', name: 'Compte courant', type: AccountType.COMPTE_COURANT, balanceCheckedAt: daysAgo(20) }),
    ]);
    const cc = within(rowOf('Compte courant'));
    expect(cc.getByText('Solde vérifié il y a 20 jours').className).not.toMatch(/text-attention/);
    fireEvent.click(cc.getByRole('button', { name: /Confirmer le solde/ }));
    expect(handleSaveAccount).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'cc', balanceCheckedAt: localTodayISO() }),
    );
  });

  it('étiquette choisie : total du projet, et retirer ou supprimer la dernière étiquette filtrée réaffiche toute la liste (AUDIT-BUG-28)', () => {
    const Host = () => {
      const [list, setList] = useState<SavingsAccount[]>([
        acc({ id: '1', name: 'Livret A', tags: ['Voyage'], ownedAmount: 800, totalAmount: 800 }),
        acc({ id: '2', name: 'LDDS', type: AccountType.LDDS, ownedAmount: 1000, totalAmount: 1000 }),
      ]);
      const [editing, setEditing] = useState<SavingsAccount | undefined>(undefined);
      const [showForm, setShowForm] = useState(false);
      return (
        <AccountsView
          accounts={list}
          fiscalConfig={DEFAULT_FISCAL_CONFIG}
          onApplyRates={vi.fn(() => null)}
          setView={vi.fn()}
          editingAccount={editing}
          setEditingAccount={setEditing}
          showForm={showForm}
          setShowForm={setShowForm}
          handleSaveAccount={saved => {
            setList(prev => prev.map(a => (a.id === saved.id ? saved : a)));
            setShowForm(false);
            setEditing(undefined);
          }}
          handleDeleteAccount={removed => setList(prev => prev.filter(a => a.id !== removed.id))}
          handleDeleteMovement={vi.fn()}
          onEditMovement={vi.fn()}
          onExplain={vi.fn(() => true)}
          hasParental={false}
        />
      );
    };

    // 1. Retirer l'étiquette via le formulaire réaffiche tous les comptes.
    render(<Host />);
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Filtrer par étiquette' })).getByRole('button', { name: 'Voyage' }),
    );
    expect(screen.getByText(/Total « Voyage »/).textContent).toMatch(
      /Total « Voyage » : 800\s€ de votre part, sur 1 compte\./,
    );
    expect(screen.queryByRole('button', { name: 'LDDS : voir les mouvements' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Actions pour Livret A' }));
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Modifier' }));
    fireEvent.click(screen.getByRole('button', { name: "Retirer l'étiquette Voyage" }));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(screen.getByRole('button', { name: 'Livret A : voir les mouvements' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'LDDS : voir les mouvements' })).toBeTruthy();
    cleanup();

    // 2. Supprimer le seul compte portant l'étiquette filtrée réaffiche le reste.
    render(<Host />);
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Filtrer par étiquette' })).getByRole('button', { name: 'Voyage' }),
    );
    expect(screen.queryByRole('button', { name: 'LDDS : voir les mouvements' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Actions pour Livret A' }));
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Supprimer' }));
    expect(screen.getByRole('button', { name: 'LDDS : voir les mouvements' })).toBeTruthy();
  });

  it('placement : gain et rendement annuel, ou invitation à actualiser la valeur', () => {
    const both = [
      acc({
        id: 'pea',
        name: 'PEA',
        type: AccountType.PEA,
        totalAmount: 1100,
        ownedAmount: 1100,
        totalDeposits: 1000,
        movements: [
          { id: 'i', date: '2024-01-01', amount: 1000, label: 'Solde initial', type: 'IN', tag: 'initial' },
          { id: 'v', date: '2025-01-01', amount: 100, label: 'Valorisation (+)', type: 'IN', kind: 'valuation' },
        ],
      }),
      acc({
        id: 'c',
        name: 'Crypto',
        type: AccountType.CRYPTO,
        movements: [{ id: 'i', date: daysAgo(30), amount: 1000, label: 'Solde initial', type: 'IN', tag: 'initial' }],
      }),
    ];
    setup(both, 'pea');
    // Ligne repliée : le nom, le montant, l'état ; le reste est dans la fiche.
    expect(rowOf('PEA').textContent).not.toMatch(/Gain/);
    expect(within(detailsOf('PEA')).getByText(/Gain/).textContent).toMatch(
      /Gain \+100\s€ · \+[\d,]+\s% par an depuis janvier 2024/,
    );
    cleanup();
    setup(both, 'c');
    expect(
      within(detailsOf('Crypto')).getByText('Performance : actualisez la valeur du compte pour la mesurer.'),
    ).toBeTruthy();
  });
});

describe('Mes comptes : actions d’un compte', () => {
  it('modifier, lire un relevé et supprimer sont dans « ⋮ »', () => {
    setup([acc({ id: 'la', name: 'Livret A' })]);
    expect(screen.queryByRole('button', { name: /^(Modifier|Supprimer)/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Actions pour Livret A' }));
    expect(
      within(screen.getByRole('menu'))
        .getAllByRole('menuitem')
        .map(i => i.textContent),
    ).toEqual(['Modifier', 'Supprimer']);
  });
});

describe('Mes comptes : mouvements d’un compte', () => {
  const many = acc({
    id: 'la',
    name: 'Livret A',
    movements: Array.from({ length: 25 }, (_, i) => ({
      id: `m${i}`,
      date: `2026-09-${String(i + 1).padStart(2, '0')}`,
      amount: 10 + i,
      label: `Épargne ${i + 1}`,
      type: 'IN' as const,
    })),
  });
  const openList = (onDelete = vi.fn(), onEdit = vi.fn()) => {
    const setEditingAccount = vi.fn();
    render(
      <AccountsView
        accounts={[many]}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        onApplyRates={vi.fn(() => null)}
        setView={vi.fn()}
        editingAccount={many}
        setEditingAccount={setEditingAccount}
        showForm={false}
        setShowForm={vi.fn()}
        handleSaveAccount={vi.fn()}
        handleDeleteAccount={vi.fn()}
        handleDeleteMovement={onDelete}
        onEditMovement={onEdit}
        onExplain={vi.fn(() => true)}
        hasParental={false}
      />,
    );
    return screen.getByRole('list', { name: 'Mouvements' });
  };

  it('lignes sur deux niveaux (date courte), 20 d’abord puis « Voir plus », sans zone défilante', () => {
    const list = openList();
    expect(list.className).not.toMatch(/overflow-y-auto|max-h-/);
    // Éléments de liste lus directement : getAllByRole est très coûteux sous charge (plus de 20 s).
    const items = () => list.querySelectorAll(':scope > li');
    expect(items()).toHaveLength(20);
    // Plus récent d'abord, date écrite en clair.
    const first = items()[0];
    expect(first.textContent).toMatch(/Épargne 25\+34\s€25 sept\. 2026/);
    const more = screen.getByText(/^Voir plus/, { selector: 'button' });
    expect(more.textContent).toMatch(/Voir plus\s*\(5 autres\)/);
    fireEvent.click(more);
    expect(items()).toHaveLength(25);
    expect(screen.queryByText(/^Voir plus/, { selector: 'button' })).toBeNull();
  });

  it('menu « ⋮ » : renommer ou supprimer, Échap le referme et rend le focus', () => {
    const onDelete = vi.fn();
    const onEdit = vi.fn();
    openList(onDelete, onEdit);
    const more = screen.getByRole('button', { name: 'Actions pour « Épargne 25 »' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(more);
    const menu = screen.getByRole('menu', { name: 'Actions pour « Épargne 25 »' });
    expect(document.activeElement).toBe(within(menu).getByRole('menuitem', { name: 'Corriger' }));
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(within(menu).getByRole('menuitem', { name: 'Supprimer' }));
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(more);
    fireEvent.click(more);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Supprimer' }));
    expect(onDelete).toHaveBeenCalledWith('la', 'm24');
    fireEvent.click(more);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Corriger' }));
    expect(onEdit).toHaveBeenCalledWith('la', 'm24');
    // Clic ailleurs : le menu se ferme.
    fireEvent.click(more);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
