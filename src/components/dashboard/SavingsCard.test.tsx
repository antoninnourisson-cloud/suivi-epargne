// @vitest-environment jsdom
// Carte « Épargne de novembre » : un seul chiffre pour le mois d'épargne en cours, une seule
// jauge avec l'objectif et le seuil « bon mois », et le taux d'épargne sur la même fenêtre.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SavingsCard, SavingsRateCard } from './SavingsCard';
import { savingsGauge, type PayPeriodSavings } from '../../lib/home';

// Le 28 septembre 2026 : la paie du 27 est attendue depuis la veille.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 8, 28, 12));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const period = (over: Partial<PayPeriodSavings> = {}): PayPeriodSavings => ({
  key: '2026-10',
  declared: true,
  start: '2026-09-27',
  end: '2026-10-27',
  byPay: true,
  since: 'depuis la paie du 27 septembre',
  saved: 320,
  rate: 16,
  history: [
    { month: '2026-09', saved: 500, rate: 25 },
    { month: '2026-10', saved: 320, rate: 16 },
  ],
  avgRate: 25,
  avgCount: 1,
  ...over,
});

describe('SavingsCard', () => {
  it('montre une seule jauge avec l’objectif et le seuil « bon mois »', () => {
    const p = period();
    render(
      <SavingsCard
        gauge={savingsGauge({ saved: p.saved, goal: 773, threshold: 500, period: p, today: '2026-10-02' })}
        period={p}
      />,
    );
    // Titre = mois d'épargne (paie du 27 septembre → épargne d'octobre), début rappelé dessous.
    expect(screen.getByRole('heading', { name: "Épargne d'octobre" })).toBeTruthy();
    expect(screen.getByText('Du 27 septembre à la paie du 27 octobre')).toBeTruthy();
    const bar = screen.getByRole('progressbar');
    expect(bar.getAttribute('aria-valuetext')?.replace(/\s/g, ' ')).toBe(
      '320 € placés, objectif 773 €, bon mois dès 500 €',
    );
    expect(screen.getByText(/Reste 453 € en 25 jours pour l'objectif de 773 €/)).toBeTruthy();
    expect(screen.getByText(/Bon mois dès 500 € : encore 180 €/)).toBeTruthy();
    // Le trait de la jauge, repris devant la phrase du « bon mois », et devant elle seule.
    const lines = screen.getAllByRole('listitem').map(li => [!!li.querySelector('span'), li.textContent?.slice(0, 8)]);
    expect(lines).toEqual([
      [false, 'Reste 45'],
      [true, 'Bon mois'],
    ]);
    // Taux d'épargne sur la même fenêtre : la paie, pas le mois civil (16 %, pas 0 %).
    expect(screen.getByText(/Taux d'épargne/).textContent).toMatch(/16\s% · moyenne 25\s%/);
  });

  it('499,60 € : ni « 500 € », ni « encore 0 € » pour un seuil de 500 €', () => {
    const p = period({ saved: 499.6 });
    render(
      <SavingsCard
        gauge={savingsGauge({ saved: p.saved, goal: 773, threshold: 500, period: p, today: '2026-10-02' })}
        period={p}
      />,
    );
    const plain = document.body.textContent?.replace(/\s/g, ' ');
    expect(plain).toContain('499,60 €');
    expect(plain).toContain('Bon mois dès 500 € : encore 0,40 €');
  });

  it('prêt étudiant : le bon mois compte ce qui a été remboursé, et la phrase le dit', () => {
    const p = period({ saved: 100 });
    const plain = () => document.body.textContent!.replace(/\s/g, ' ');
    const card = (saved: number) => (
      <SavingsCard
        gauge={savingsGauge({ saved, goal: 400, threshold: 500, loan: 310, period: p, today: '2026-10-08' })}
        period={{ ...p, saved }}
      />
    );
    const { rerender } = render(card(100));
    expect(plain()).toContain('Bon mois dès 190 €, avec 310 € de prêt remboursés : encore 90 €.');
    rerender(card(215));
    expect(plain()).toContain('Bon mois acquis, avec 310 € de prêt remboursés.');
    // Payé avec la réserve, retrait avant les versements : ce qui manque baisse à chaque versement.
    for (const [saved, left] of [
      [-310, 500],
      [-120, 310],
      [-10, 200],
    ]) {
      rerender(card(saved));
      expect(plain()).toContain(`Bon mois dès 190 €, avec 310 € de prêt remboursés : encore ${left} €.`);
      expect(plain()).toContain(`Reste ${400 - saved} € en 19 jours pour`);
    }
  });

  it('la paie attendue se dit dans « À faire », jamais une seconde fois ici (AUDIT-UX-01)', () => {
    const p = period({ declared: false });
    render(<SavingsCard gauge={savingsGauge({ saved: 0, goal: 773, period: p, today: '2026-09-28' })} period={p} />);
    expect(screen.queryByText(/reçue|pas encore notée/)).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('« Plus de détails » : une barre par mois d’épargne, et sur combien de paies porte la moyenne', () => {
    const p = period();
    render(<SavingsRateCard period={p} monthlyPay={2000} />);
    expect(screen.getByText(/^Moyenne sur 1 paie/).textContent).toMatch(/25\s%$/);
    fireEvent.click(screen.getByRole('button', { name: /Épargne de septembre 2026 : 25\s%/ }));
    expect(screen.getByText(/Épargne de septembre : 25\s% de la paie/)).toBeTruthy();
    cleanup();
    render(<SavingsRateCard period={period({ avgCount: 8 })} monthlyPay={2000} />);
    expect(screen.getByText(/^Moyenne sur 8 paies/)).toBeTruthy();
  });

  it('taux d’épargne : ligne de zéro, retrait en dessous, ligne d’objectif, étiquette sur la dernière barre ou la choisie (AUDIT-UI-12)', () => {
    const history = Array.from({ length: 12 }, (_, i) => ({
      month: `2026-${String(i + 1).padStart(2, '0')}`,
      saved: i === 2 ? -300 : 500,
      rate: i === 2 ? -15 : 25,
    }));
    const { container } = render(<SavingsRateCard period={period({ history })} monthlyPay={2000} goal={800} />);
    const top = (sel: string) => parseFloat(container.querySelector<HTMLElement>(sel)!.style.top);
    expect(top('[data-zero-line]')).toBeCloseTo((40 / 55) * 100, 3);
    expect(top('[data-target-line]')).toBe(0);
    expect(screen.getByText(/^Objectif : 40\s% de la paie$/)).toBeTruthy();
    const down = container.querySelectorAll('[data-bar="down"]');
    expect(down).toHaveLength(1);
    expect(parseFloat((down[0] as HTMLElement).style.top)).toBeCloseTo(top('[data-zero-line]'), 3);
    const labels = () =>
      [...container.querySelectorAll('[data-bar-label]')].map(l => l.textContent?.replace(/\s/g, ' '));
    expect(labels()).toEqual(['25 %']);
    fireEvent.click(screen.getByRole('button', { name: /mars 2026.*retrait net/ }));
    expect(labels()).toEqual(['−15 %']);
    // Sans objectif : la moyenne ; ni l'un ni l'autre : aucune ligne.
    cleanup();
    render(<SavingsRateCard period={period({ history, avgRate: 22 })} monthlyPay={2000} />);
    expect(screen.getByText(/^Moyenne : 22\s% de la paie$/)).toBeTruthy();
    cleanup();
    render(<SavingsRateCard period={period({ history: history.slice(0, 1), avgRate: null })} monthlyPay={2000} />);
    expect(document.querySelector('[data-target-line]')).toBeNull();
  });

  it('dit quand le bon mois et l’objectif sont acquis, et les retraits nets', () => {
    const p = period({ saved: 800, rate: null });
    render(
      <SavingsCard
        gauge={savingsGauge({ saved: 800, goal: 773, threshold: 500, period: p, today: '2026-10-02' })}
        period={p}
      />,
    );
    expect(screen.getByText('Objectif atteint.')).toBeTruthy();
    expect(screen.getByText(/Bon mois acquis/)).toBeTruthy();
    expect(screen.queryByText(/Taux d'épargne/)).toBeNull();
    cleanup();
    const neg = period({ saved: -50, byPay: false, since: 'depuis le 1er octobre', end: '2026-11-01' });
    render(
      <SavingsCard
        gauge={savingsGauge({ saved: -50, threshold: 500, period: neg, today: '2026-10-20' })}
        period={neg}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Placé depuis le 1er octobre' })).toBeTruthy();
    expect(screen.getByText(/plus retiré que versé/)).toBeTruthy();
    // Les 50 € retirés sont à remettre aussi : 500 € ne suffiraient pas.
    expect(screen.getByText(/Bon mois dès 500 € : encore 550 € en 12 jours/)).toBeTruthy();
  });
});
