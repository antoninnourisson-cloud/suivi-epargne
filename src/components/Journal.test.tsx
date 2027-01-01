// @vitest-environment jsdom
// Journal (Material 3) : chaque ligne nomme ce qu'elle modifie, filtres, point de départ du
// suivi repris quand il change ailleurs.
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { AccountType, type SavingsAccount } from '../types';
import * as files from '../services/fileDownload';
import { recordRestitution } from '../lib/commands';
import { must } from '../lib/must';
import { makeMovement } from '../test/factories';
import { Journal } from './Journal';

afterEach(cleanup);

const accounts: SavingsAccount[] = [
  {
    id: 'la',
    name: 'Livret A',
    institution: 'B',
    type: AccountType.LIVRET_A,
    totalAmount: 1000,
    ownedAmount: 800,
    parentalCapital: 200,
    interestRate: 1.7,
    rateHistory: [{ date: '2026-08-01', rate: 2.4 }],
    movements: [
      { id: 'm1', date: '2026-09-15', amount: 250, label: 'Épargne du mois', type: 'IN' },
      { id: 'm2', date: '2026-09-10', amount: 200, label: 'Versement des parents', type: 'IN', kind: 'parental' },
    ],
  },
  {
    id: 'ldds',
    name: 'LDDS',
    institution: 'B',
    type: AccountType.LDDS,
    totalAmount: 0,
    ownedAmount: 0,
    parentalCapital: 0,
    movements: [],
  },
];

const setup = (trackingStartDate?: string) => {
  const props = {
    accounts,
    onDeleteMovement: vi.fn(),
    onRevertRate: vi.fn(),
    onRemoveCancelling: vi.fn(),
    onSetTrackingStart: vi.fn(),
    onEditMovement: vi.fn(),
    onSetNature: vi.fn(),
    trackingStartDate,
  };
  const view = render(<Journal {...props} />);
  return { ...props, ...view };
};

describe('Journal', () => {
  it('longue liste : soixante lignes d’abord, le reste à la demande, et on sait combien il en reste (AUDIT-PERF-01)', () => {
    const [la] = accounts;
    const movements = Array.from({ length: 100 }, (_, i) => makeMovement({ id: `n${i}`, label: `Dépôt ${i}` }));
    render(
      <Journal
        accounts={[{ ...must(la, 'un compte'), movements, rateHistory: [] }]}
        onDeleteMovement={() => {}}
        onRevertRate={() => {}}
        onRemoveCancelling={() => {}}
        onSetTrackingStart={() => {}}
        onEditMovement={() => {}}
        onSetNature={() => {}}
      />,
    );
    expect(screen.getAllByText(/^Dépôt \d+$/)).toHaveLength(60);
    fireEvent.click(screen.getByRole('button', { name: 'Afficher plus (40 restantes)' }));
    expect(screen.getAllByText(/^Dépôt \d+$/)).toHaveLength(100);
    expect(screen.queryByRole('button', { name: /^Afficher plus/ })).toBeNull();
  });

  it('« Vers un tableur » : tous les mouvements, du plus ancien au plus récent', () => {
    const download = vi.spyOn(files, 'downloadCsv').mockImplementation(() => {});
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Vers un tableur' }));
    const [name, rows] = download.mock.calls[0];
    expect(name).toMatch(/^pecule-mouvements-.*\.csv$/);
    expect(rows.map(r => r[3])).toEqual(['Libellé', 'Versement des parents', 'Épargne du mois']);
    expect(rows[2]).toEqual(['2026-09-15', 'Livret A', 'B', 'Épargne du mois', 'Versement', '250,00']);
    download.mockRestore();
  });

  it('restitution : comptée une fois, sans couleur de perte ; un ancien fichier sans mouvement garde la ligne du relevé', () => {
    const shared: SavingsAccount[] = [
      { ...accounts[0], ownedAmount: 800, parentalCapital: 7000, totalAmount: 7800, movements: [] },
      { ...accounts[1], id: 'lep', name: 'LEP', ownedAmount: 0, parentalCapital: 2500, totalAmount: 2500 },
    ];
    const r = recordRestitution(
      { accounts: shared },
      { date: '2027-01-02', today: '2027-01-02', fiscal: DEFAULT_FISCAL_CONFIG },
    );
    if (!r.ok) throw new Error(r.error);
    const props = {
      onDeleteMovement: vi.fn(),
      onRevertRate: vi.fn(),
      onRemoveCancelling: vi.fn(),
      onSetTrackingStart: vi.fn(),
      onEditMovement: vi.fn(),
      onSetNature: vi.fn(),
    };
    const out = (from: SavingsAccount[]) => {
      const { container, unmount } = render(
        <Journal {...props} accounts={from} restitution={r.next.parentalRestitution} />,
      );
      const lines = Array.from(container.querySelectorAll('li')).filter(li => li.textContent!.includes('Restitution'));
      expect(lines.map(li => li.innerHTML).join('')).not.toContain('text-loss');
      const amounts = lines.map(li => li.textContent!.replace(/\s/g, '').match(/−(\d+)/)?.[1]);
      unmount();
      return amounts.map(Number);
    };
    expect(out(r.next.accounts!).sort((a, b) => a - b)).toEqual([2500, 7000]);
    expect(out(shared)).toEqual([9500]);
  });

  it('liste les mouvements et les taux, du plus récent au plus ancien', () => {
    setup();
    expect(screen.getByRole('heading', { name: 'Journal', level: 2 })).toBeTruthy();
    const items = screen.getAllByRole('listitem');
    const titles = items.map(i => i.querySelector('.line-clamp-2')?.textContent);
    expect(titles.slice(0, 2)).toEqual(['Épargne du mois', 'Versement des parents']);
    expect(titles[2]).toMatch(/^Taux : 2,4\d?\s%\s→\s1,7\d?\s%$/);
    expect(screen.getByText('3 entrées')).toBeTruthy();
  });

  const openLine = (name: RegExp) => {
    fireEvent.click(within(screen.getByRole('list')).getByRole('button', { name }));
    return within(screen.getByRole('dialog'));
  };

  it('toucher une ligne ouvre son détail, et ses actions y sont toutes (AUDIT-UX-09)', () => {
    const p = setup();
    let sheet = openLine(/^Épargne du mois/);
    expect(sheet.getByText('Votre épargne')).toBeTruthy();
    expect(sheet.getByText('Livret A · B')).toBeTruthy();
    fireEvent.click(sheet.getByRole('button', { name: 'Corriger' }));
    expect(p.onEditMovement).toHaveBeenCalledWith('la', 'm1');
    // La correction prend la place du détail : jamais deux feuilles l'une sur l'autre.
    expect(screen.queryByRole('dialog')).toBeNull();
    sheet = openLine(/^Épargne du mois/);
    fireEvent.click(sheet.getByRole('button', { name: 'Supprimer' }));
    expect(p.onDeleteMovement).toHaveBeenCalledWith('la', 'm1');
    fireEvent.click(sheet.getByRole('button', { name: "Pas de l'épargne" }));
    expect(p.onSetNature).toHaveBeenCalledWith('la', 'm1', 'aside');
    expect(screen.queryByRole('dialog')).toBeNull();

    // La part des parents ne se requalifie pas.
    sheet = openLine(/^Versement des parents/);
    expect(sheet.queryByRole('button', { name: /épargne/ })).toBeNull();
    fireEvent.click(sheet.getByRole('button', { name: 'Fermer' }));

    sheet = openLine(/^Taux/);
    expect(sheet.queryByRole('button', { name: 'Supprimer' })).toBeNull();
    fireEvent.click(sheet.getByRole('button', { name: 'Revenir au taux précédent' }));
    expect(p.onRevertRate).toHaveBeenCalledWith('la', '2026-08-01');
  });

  it('mouvement supprimé depuis son détail : la feuille se ferme et le focus va à la ligne voisine', () => {
    const p = setup();
    openLine(/^Épargne du mois/);
    const [la, ldds] = accounts;
    const first = must(la, 'un compte');
    p.rerender(
      <Journal
        {...p}
        accounts={[{ ...first, movements: first.movements.filter(m => m.id !== 'm1') }, must(ldds, 'un autre')]}
      />,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement?.textContent).toContain('Versement des parents');
  });

  it('recherche, type, compte et période se cumulent, avec le solde net (AUDIT-UX-10)', () => {
    setup();
    const search = screen.getByLabelText('Rechercher un mouvement');
    const count = () => screen.getByRole('status').textContent.replace(/\s/g, ' ');
    fireEvent.change(search, { target: { value: 'epargne' } });
    expect(count()).toMatch(/^1 entrée · solde net \+250 €$/);
    fireEvent.click(screen.getByRole('button', { name: 'Sorties' }));
    expect(count()).toMatch(/^0 entrée/);
    fireEvent.click(screen.getByRole('button', { name: 'Tout afficher' }));
    expect(count()).toBe('3 entrées');
    fireEvent.change(search, { target: { value: '10/09/2026' } });
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    fireEvent.change(search, { target: { value: '250' } });
    fireEvent.change(screen.getByLabelText('Période'), { target: { value: '2026' } });
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('Compte'), { target: { value: 'ldds' } });
    expect(count()).toMatch(/^0 entrée/);
  });

  describe('venu de la loupe', () => {
    afterEach(() => vi.useRealTimers());
    it('un mouvement au fond d’une longue liste : sa ligne est là, en couleur, et son détail s’ouvre (AUDIT-UX-08)', () => {
      vi.useFakeTimers();
      const scroll = vi.fn();
      Element.prototype.scrollIntoView = scroll;
      const taken = vi.fn();
      const movements = Array.from({ length: 200 }, (_, i) => makeMovement({ id: `n${i}`, label: `Dépôt ${i}` }));
      render(
        <Journal
          accounts={[{ ...must(accounts[0], 'un compte'), movements, rateHistory: [] }]}
          onDeleteMovement={() => {}}
          onEditMovement={() => {}}
          onRevertRate={() => {}}
          onRemoveCancelling={() => {}}
          onSetTrackingStart={() => {}}
          onSetNature={() => {}}
          target={{ kind: 'movement', accountId: 'la', movementId: 'n3' }}
          onTargetTaken={taken}
        />,
      );
      expect(taken).toHaveBeenCalledTimes(1);
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(screen.getByRole('dialog', { name: 'Dépôt 3' })).toBeTruthy();
      expect(scroll).toHaveBeenCalled();
      const line = Array.from(document.querySelectorAll('li')).find(
        li => li.querySelector('.line-clamp-2')?.textContent === 'Dépôt 3',
      );
      expect(line?.className).toContain('bg-secondary-container');
    });
    it('une recherche est reprise dans le champ', () => {
      const p = setup();
      p.rerender(<Journal key="2" {...p} target={{ kind: 'search', query: 'parents' }} />);
      expect((screen.getByLabelText('Rechercher un mouvement') as HTMLInputElement).value).toBe('parents');
      expect(screen.getAllByRole('listitem')).toHaveLength(1);
    });
  });

  it('« intérêts » dans le nom : la question est posée une fois, et la réponse enregistrée (AUDIT-FIN-40)', () => {
    const p = setup();
    expect(screen.queryByRole('button', { name: 'Des intérêts' })).toBeNull();
    const first = must(accounts[0], 'un compte');
    const named = { ...first, movements: [makeMovement({ id: 'i1', amount: 12.35, label: 'Intérêts créditeurs' })] };
    p.rerender(<Journal {...p} accounts={[named]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Des intérêts' }));
    expect(p.onSetNature).toHaveBeenLastCalledWith('la', 'i1', 'interest');
    fireEvent.click(screen.getByRole('button', { name: "De l'argent versé" }));
    expect(p.onSetNature).toHaveBeenLastCalledWith('la', 'i1', 'savings');
    const answered = { ...named, movements: named.movements.map(m => ({ ...m, tag: 'deposit' as const })) };
    p.rerender(<Journal {...p} accounts={[answered]} />);
    expect(screen.queryByRole('button', { name: 'Des intérêts' })).toBeNull();
  });

  it('filtres par type et par compte', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Parents' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Taux' }));
    expect(screen.getAllByRole('listitem')[0].textContent).toContain('Taux');
    fireEvent.click(screen.getByRole('button', { name: 'Tout' }));
    fireEvent.change(screen.getByLabelText('Compte'), { target: { value: 'ldds' } });
    expect(screen.getByText('Aucune entrée ne correspond à cette recherche et à ces filtres.')).toBeTruthy();
    expect(screen.getByText('0 entrée')).toBeTruthy();
  });

  it('point de départ du suivi : saisi, puis repris quand il change ailleurs (« Annuler »)', () => {
    const p = setup('2026-01-01');
    const field = screen.getByLabelText('Point de départ du suivi') as HTMLInputElement;
    expect(field.value).toBe('2026-01-01');
    fireEvent.change(field, { target: { value: '2026-10-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Changer la date' }));
    expect(p.onSetTrackingStart).toHaveBeenCalledWith('2026-10-01');
    p.rerender(<Journal {...p} trackingStartDate="2026-03-01" />);
    expect((screen.getByLabelText('Point de départ du suivi') as HTMLInputElement).value).toBe('2026-03-01');
    fireEvent.click(screen.getByRole('button', { name: 'Retirer le point de départ' }));
    expect(p.onSetTrackingStart).toHaveBeenLastCalledWith(undefined);
  });
});
