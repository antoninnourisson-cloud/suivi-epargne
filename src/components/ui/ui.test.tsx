// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { setDiscreetAmounts } from '../../lib/format';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { useState } from 'react';
import {
  DataTable,
  DeltaBadge,
  InTabPanelContext,
  MoneyText,
  PageHeader,
  SegmentedButton,
  Tabs,
  TextField,
} from './index';
import { sparkPath } from './Sparkline';

describe('sparkPath', () => {
  it('trace la série de gauche à droite, le maximum en haut', () => {
    const { line } = sparkPath([0, 10], 100, 20, 0);
    expect(line).toBe('M0.0 20.0 L100.0 0.0');
  });
  it('ne trace rien avec moins de deux points, et une série plate reste à plat', () => {
    expect(sparkPath([5], 100, 20).line).toBe('');
    expect(sparkPath([3, 3, 3], 100, 20, 0).line).toBe('M0.0 20.0 L50.0 20.0 L100.0 20.0');
  });
});

describe('MoneyText et DeltaBadge', () => {
  it('écrit le signe, pas seulement la couleur', () => {
    render(<MoneyText value={-12.5} signed tone="auto" />);
    expect(screen.getByText(/−12,50/)).toBeTruthy();
  });
  it('annonce la variation en toutes lettres', () => {
    render(<DeltaBadge value={120} period="sur 30 jours" />);
    expect(screen.getByText('en hausse de 120 € sur 30 jours')).toBeTruthy();
  });
  it('« stable » quand la variation écrite vaut zéro, le sens dès qu’on voit les centimes', () => {
    cleanup();
    const { container, rerender } = render(<DeltaBadge value={0.3} />);
    expect(container.textContent).toMatch(/stable/);
    rerender(<DeltaBadge value={0.3} decimals={2} />);
    expect(container.textContent).toMatch(/en hausse de 0,30/);
    rerender(<DeltaBadge value={-0.04} unit="pct" />);
    expect(container.textContent).toMatch(/stable/);
  });
  it('pas de couleur de gain ni de perte pour un montant qui s’écrit « 0 € »', () => {
    const { container } = render(<MoneyText value={-0.3} decimals={0} signed tone="auto" />);
    expect(container.innerHTML).not.toMatch(/text-loss|−/);
  });
});

describe('MoneyText en mode discret', () => {
  afterEach(() => {
    cleanup();
    setDiscreetAmounts(false);
  });
  it('points cachés aux lecteurs d’écran, « montant masqué » à la place', () => {
    setDiscreetAmounts(true);
    const { container } = render(<MoneyText value={250} />);
    const dots = screen.getByText(/••••/);
    expect(dots.getAttribute('aria-hidden')).toBe('true');
    const sr = screen.getByText('montant masqué');
    expect(sr.className).toContain('sr-only');
    expect(sr.getAttribute('aria-hidden')).toBeNull();
    expect(container.textContent).not.toMatch(/250/);
  });
  it('hors mode discret : le montant seul, sans texte caché', () => {
    setDiscreetAmounts(false);
    render(<MoneyText value={250} />);
    expect(screen.getByText(/250/)).toBeTruthy();
    expect(screen.queryByText('montant masqué')).toBeNull();
  });
});

describe('DataTable', () => {
  it('écrit toute une colonne de montants avec des centimes, ou sans', () => {
    cleanup();
    const table = (amounts: number[]) => (
      <DataTable
        caption="Soldes"
        rowKey={r => r.id}
        rows={amounts.map((v, i) => ({ id: `c${i}`, v }))}
        columns={[
          { key: 'id', header: 'Compte', cell: r => r.id },
          { key: 'v', header: 'Solde', numeric: true, amount: r => r.v, cell: r => <MoneyText value={r.v} /> },
        ]}
      />
    );
    const written = () => screen.getAllByRole('cell').map(c => c.textContent?.replace(/\s/g, ' '));
    const { rerender } = render(table([90, 12.5]));
    expect(written()).toEqual(['90,00 €', '12,50 €']);
    rerender(table([90, 12]));

    expect(written()).toEqual(['90 €', '12 €']);
    cleanup();
  });
  it('une colonne ronde n’arrondit pas un montant secondaire de la même case', () => {
    render(
      <DataTable
        caption="Intérêts"
        rowKey={r => r.id}
        rows={[{ id: 'a', v: 10, expected: 12.4 }]}
        columns={[
          { key: 'id', header: 'Compte', cell: r => r.id },
          {
            key: 'v',
            header: 'Acquis',
            amount: r => r.v,
            cell: r => (
              <>
                <MoneyText value={r.v} /> attendu <MoneyText value={r.expected} />
              </>
            ),
          },
        ]}
      />,
    );
    expect(screen.getByRole('cell').textContent?.replace(/\s/g, ' ')).toBe('10 € attendu 12,40 €');
    cleanup();
  });
  it('a une légende, des en-têtes de colonne et de ligne', () => {
    render(
      <DataTable
        caption="Épargne par mois"
        rowKey={r => r.m}
        rows={[{ m: 'janv.', v: 10 }]}
        columns={[
          { key: 'm', header: 'Mois', cell: r => r.m },
          { key: 'v', header: 'Montant', cell: r => r.v, numeric: true },
        ]}
      />,
    );
    expect(screen.getByRole('table', { name: 'Épargne par mois' })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Montant' })).toBeTruthy();
    expect(screen.getByRole('rowheader', { name: 'janv.' })).toBeTruthy();
  });
});

describe('Tabs', () => {
  const Demo = () => {
    const [v, setV] = useState<'a' | 'b'>('a');
    return (
      <Tabs
        label="Vues"
        value={v}
        onChange={setV}
        tabs={[
          { value: 'a', label: 'Un' },
          { value: 'b', label: 'Deux' },
        ]}
      >
        <p>Contenu {v}</p>
      </Tabs>
    );
  };
  it('relie onglets et panneau, et se pilote aux flèches', () => {
    render(<Demo />);
    const un = screen.getByRole('tab', { name: 'Un' });
    expect(screen.getByRole('tabpanel', { name: 'Un' })).toBeTruthy();
    un.focus();
    fireEvent.keyDown(un, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Deux' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText('Contenu b')).toBeTruthy();
  });
});

describe('SegmentedButton', () => {
  it('indique le choix courant et transmet le nouveau', () => {
    const onChange = vi.fn();
    render(
      <SegmentedButton
        label="Durée"
        value="3"
        onChange={onChange}
        options={[
          { value: '3', label: '3 mois' },
          { value: '6', label: '6 mois' },
        ]}
      />,
    );
    expect(screen.getByRole('button', { name: '3 mois' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: '6 mois' }));
    expect(onChange).toHaveBeenCalledWith('6');
  });
});

describe('TextField', () => {
  it("relie le libellé et annonce l'erreur", () => {
    render(<TextField label="Montant" error="Montant trop élevé" />);
    const input = screen.getByLabelText('Montant');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert').textContent).toBe('Montant trop élevé');
  });
});

describe('PageHeader', () => {
  it('écran : titre h2 visible', () => {
    const { unmount } = render(<PageHeader title="Journal" subtitle="Tout ce qui a changé." />);
    expect(screen.getByRole('heading', { name: 'Journal', level: 2 }).className).not.toMatch(/sr-only/);
    unmount();
  });

  it('dans l’onglet d’un écran : h3 masqué à l’écran, explication et actions gardées', () => {
    render(
      <InTabPanelContext.Provider value>
        <PageHeader
          title="Journal"
          subtitle="Tout ce qui a changé."
          actions={<button type="button">Importer</button>}
        />
      </InTabPanelContext.Provider>,
    );
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Journal', level: 3 }).className).toMatch(/sr-only/);
    expect(screen.getByText('Tout ce qui a changé.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Importer' })).toBeTruthy();
  });
});
