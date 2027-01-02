// @vitest-environment jsdom
// Historique (Material 3) : un seul bilan annuel, onglets accessibles, états vides.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { emptyData } from '../lib/schema';
import { History } from './History';
import { SplitProjectionCard } from './SplitProjectionCard';
import { Agenda } from './Agenda';
import { AccountType, type SavingsAccount } from '../types';

afterEach(cleanup);

const snap = (date: string, totalAmount: number, ownedAmount: number) => ({ date, totalAmount, ownedAmount });

describe('History', () => {
  it('un seul bilan annuel (« Votre année »), plus de second bilan en chiffres bruts', () => {
    const data = { ...emptyData(), config: { ...emptyData().config, gamification: false } };
    render(<History history={[]} expensesHistory={[]} reviewData={data} />);
    expect(screen.getByRole('heading', { name: /Votre année/ })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /Bilan/ })).toBeNull();
  });

  it('un seul relevé : chiffres de synthèse, et la courbe attend un deuxième point', () => {
    render(<History history={[snap('2026-09-30', 15200, 8200)]} expensesHistory={[]} />);
    expect(screen.getByText('Total actuel')).toBeTruthy();
    expect(screen.getByText('Votre part')).toBeTruthy();
    expect(screen.getByText("L'historique se construit au fil des mois")).toBeTruthy();
  });

  it('sans capital des parents : un seul chiffre, pas deux fois le même', () => {
    render(<History history={[snap('2027-01-31', 8400.5, 8400.5)]} expensesHistory={[]} />);
    expect(screen.getByText('Votre patrimoine').nextElementSibling!.textContent!.replace(/\s/g, ' ')).toBe(
      '8 400,50 €',
    );
    expect(screen.queryByText('Votre part')).toBeNull();
  });

  it('prêt étudiant : ce qui reste à prélever, à côté du patrimoine ; plus rien une fois remboursé', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-10T12:00:00') });
    try {
      const data = { ...emptyData(), loan: { monthly: 310.45, nextOn: '2027-01-05', count: 4 } };
      const { rerender } = render(
        <History history={[snap('2026-12-31', 8000, 8000)]} expensesHistory={[]} reviewData={data} />,
      );
      expect(document.body.textContent!.replace(/\s/g, ' ')).toContain(
        "Prêt étudiant : encore 931,35 € à prélever, jusqu'en avril 2027.",
      );
      rerender(
        <History
          history={[snap('2026-12-31', 8000, 8000)]}
          expensesHistory={[]}
          reviewData={{ ...data, loan: { ...data.loan, count: 1 } }}
        />,
      );
      expect(screen.queryByText(/Prêt étudiant/)).toBeNull();
    } finally {
      cleanup();
      vi.useRealTimers();
    }
  });

  it('bilan annuel et clôture : devant en janvier-février, sous la courbe ensuite', () => {
    const order = (now: string) => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date(now) });
      try {
        render(
          <History
            history={[snap('2026-05-31', 14000, 7000), snap('2026-08-31', 15200, 8200)]}
            expensesHistory={[]}
            closingSlot={<p>Clôture</p>}
          />,
        );
        const after =
          screen
            .getByText('Clôture')
            .compareDocumentPosition(screen.getByRole('group', { name: 'Évolution affichée' })) &
          Node.DOCUMENT_POSITION_FOLLOWING;
        return after ? 'devant' : 'dessous';
      } finally {
        cleanup();
        vi.useRealTimers();
      }
    };
    expect(order('2027-01-10T12:00:00')).toBe('devant');
    expect(order('2027-03-01T12:00:00')).toBe('dessous');
  });

  it('app laissée ouverte la nuit du réveillon : le bilan annuel passe devant sans rien recharger (AUDIT-TIME-07)', () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 31, 23, 50) });
    try {
      render(
        <History
          history={[snap('2026-05-31', 14000, 7000), snap('2026-08-31', 15200, 8200)]}
          expensesHistory={[]}
          closingSlot={<p>Clôture</p>}
        />,
      );
      const first = () =>
        !!(
          screen
            .getByText('Clôture')
            .compareDocumentPosition(screen.getByRole('group', { name: 'Évolution affichée' })) &
          Node.DOCUMENT_POSITION_FOLLOWING
        );
      expect(first()).toBe(false);
      act(() => {
        vi.advanceTimersByTime(11 * 60_000);
      });
      expect(first()).toBe(true);
    } finally {
      cleanup();
      vi.useRealTimers();
    }
  });

  it('Patrimoine / Charges fixes en bouton segmenté (pas d’onglets dans l’onglet) ; tableau mois par mois avec l’écart réel en mois', () => {
    render(
      <History history={[snap('2026-05-31', 14000, 7000), snap('2026-08-31', 15200, 8200)]} expensesHistory={[]} />,
    );
    expect(screen.queryByRole('tablist')).toBeNull();
    const group = screen.getByRole('group', { name: 'Évolution affichée' });
    const choices = Array.from(group.querySelectorAll('button'));
    expect(choices.map(t => t.textContent)).toEqual(['Patrimoine', 'Charges fixes']);
    expect(choices[0].getAttribute('aria-pressed')).toBe('true');
    const table = screen.getByRole('table', { name: 'Variation de votre patrimoine mois par mois' });
    expect(table.textContent).toMatch(/\+1\s200\s€/);
    expect(table.textContent).toContain('sur 3 mois');
    fireEvent.click(choices[1]);
    expect(screen.getByRole('button', { name: 'Charges fixes' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText("L'historique des charges se construit au fil des mois")).toBeTruthy();
  });

  it('après la restitution : la synthèse suit votre part, sans perte en rouge, et un seul chiffre quand tout est à vous', () => {
    render(
      <History
        history={[snap('2026-10-31', 35000, 25500), snap('2026-12-31', 36400, 26900), snap('2027-01-31', 27500, 27500)]}
        expensesHistory={[]}
      />,
    );
    const figure = (label: string) => screen.getByText(label).nextElementSibling!;
    expect(figure('Votre patrimoine').textContent!.replace(/\s/g, ' ')).toBe('27 500 €');
    expect(figure('Votre part depuis oct. 26').textContent!.replace(/\s/g, ' ')).toBe('+2 000 €');
    expect(figure('Votre part depuis oct. 26').innerHTML).not.toContain('text-loss');
    expect(screen.queryByText('Total actuel')).toBeNull();
    expect(screen.queryByText(/Avec le capital de vos parents, le total atteint/)).toBeNull();
  });

  it('mois de la restitution : sur téléphone, la variation de votre part (le total, parents compris, reste sur ordinateur)', () => {
    render(
      <History history={[snap('2026-12-31', 17700, 8200), snap('2027-01-31', 8400, 8400)]} expensesHistory={[]} />,
    );
    const table = screen.getByRole('table', { name: 'Variation de votre patrimoine mois par mois' });
    const header = (name: string) => screen.getByRole('columnheader', { name });
    // Colonne visible sous 640 px avec « Votre part » ; celle du total va avec la colonne Total.
    expect(header('Variation tout compris').className).toMatch(/(^|\s)sm:hidden/);
    expect(header('Variation du total, tout compris').className).toMatch(/max-sm:hidden/);
    expect(header('Total').className).toMatch(/max-sm:hidden/);
    const cells = Array.from(table.querySelectorAll('tbody tr')[0].children).map(c => [
      c.className.includes('max-sm:hidden') ? 'large' : c.className.match(/(^|\s)sm:hidden/) ? 'phone' : 'all',
      c.textContent,
    ]);
    expect(cells.filter(([where]) => where !== 'large').map(([, t]) => t?.replace(/\s/g, ' '))).toEqual([
      'janv. 27',
      '8 400 €',
      '+200 €',
    ]);
    expect(cells.filter(([where]) => where !== 'phone').map(([, t]) => t?.replace(/\s/g, ' '))).toEqual([
      'janv. 27',
      '8 400 €',
      '8 400 €',
      '−9 300 €',
    ]);
  });

  it('AUDIT-UI-13 : votre part en tête, légende et extrémités « Total » / « Votre part », 12 mois puis anciens groupés par année', () => {
    const points = Array.from({ length: 36 }, (_, i) => {
      const y = 2024 + Math.floor(i / 12);
      const m = String((i % 12) + 1).padStart(2, '0');
      const owned = 10000 + i * 500;
      return snap(`${y}-${m}-28`, owned + 9500, owned);
    });
    render(<History history={points} expensesHistory={[]} />);

    // « Votre part » précède « Total actuel » en tête de l'écran.
    const dts = Array.from(document.querySelectorAll('dl dt')).map(el => el.textContent);
    expect(dts[0]).toBe('Votre part');
    expect(dts[1]).toBe('Total actuel');

    // Légende avec « Total » et « dont vos parents », et étiquettes d'extrémité de courbes.
    const legend = screen.getByRole('list', { name: /Valeurs/ });
    expect(legend.textContent?.replace(/\s/g, ' ')).toContain('Total');
    expect(legend.textContent?.replace(/\s/g, ' ')).toContain('dont vos parents');
    const endLabels = Array.from(document.querySelectorAll('[data-curve-end]')).map(el =>
      el.textContent?.replace(/\s/g, ' '),
    );
    expect(endLabels.some(t => t?.includes('Total'))).toBe(true);
    expect(endLabels.some(t => t?.includes('Votre part'))).toBe(true);

    // 36 points : 12 lignes affichées au départ dans « Mois par mois », puis ouverture groupée par année.
    const mainTable = screen.getByRole('table', { name: 'Variation de votre patrimoine mois par mois' });
    expect(mainTable.querySelectorAll('tbody tr')).toHaveLength(12);
    const moreBtn = screen.getByRole('button', { name: /Voir les mois plus anciens/ });
    fireEvent.click(moreBtn);
    expect(screen.getByRole('heading', { name: '2025' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: '2024' })).toBeTruthy();
    expect(
      screen.getByRole('table', { name: 'Variation de votre patrimoine en 2025' }).querySelectorAll('tbody tr'),
    ).toHaveLength(12);
    expect(
      screen.getByRole('table', { name: 'Variation de votre patrimoine en 2024' }).querySelectorAll('tbody tr'),
    ).toHaveLength(12);
  });

  it('AUDIT-UI-13 : sans capital des parents, pas de colonne Total en double sur ordinateur', () => {
    render(<History history={[snap('2026-11-30', 8000, 8000), snap('2026-12-31', 8400, 8400)]} expensesHistory={[]} />);
    const table = screen.getByRole('table', { name: 'Variation de votre patrimoine mois par mois' });
    const headers = Array.from(table.querySelectorAll('thead th')).map(th => th.textContent);
    expect(headers).not.toContain('Total');
    expect(headers).toEqual(['Mois', 'Votre part', 'Variation tout compris']);
  });
});

describe('SplitProjectionCard', () => {
  const accounts: SavingsAccount[] = [
    {
      id: 'la',
      name: 'Livret A',
      institution: 'B',
      type: AccountType.LIVRET_A,
      totalAmount: 1000,
      ownedAmount: 1000,
      parentalCapital: 0,
      interestRate: 1.7,
      ceiling: 22950,
      movements: [],
    },
    {
      id: 'av',
      name: 'Assurance vie',
      institution: 'A',
      type: AccountType.ASSURANCE_VIE,
      totalAmount: 1000,
      ownedAmount: 1000,
      parentalCapital: 0,
      interestRate: 3,
      movements: [],
    },
  ];

  it('trois répartitions ; la durée se choisit par un bouton segmenté', () => {
    render(<SplitProjectionCard accounts={accounts} fiscalConfig={emptyData().fiscalConfig} monthPlan={500} />);
    expect(screen.getByRole('list', { name: 'Trois répartitions sur 10 ans' }).children).toHaveLength(3);
    // « 100 % » insécable (espace fine) : jamais « 100 » en fin de ligne et « % » à la suivante.
    expect(screen.getByRole('list', { name: 'Trois répartitions sur 10 ans' }).textContent).toContain('100 % ');
    expect(screen.getByText('(le plus élevé)')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '20 ans' }));
    expect(screen.getByRole('button', { name: '20 ans' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('list', { name: 'Trois répartitions sur 20 ans' })).toBeTruthy();
    expect((screen.getByLabelText('Épargne par mois') as HTMLInputElement).value).toBe('500');
  });

  it('prêt étudiant : vos mensualités sont déduites, et la carte le dit', () => {
    // Taux à 0 : 1 000 € + 1 000 € + 120 versements de 500 € = 62 000 € dans les trois répartitions.
    const flat = accounts.map(a => ({ ...a, interestRate: 0 }));
    const list = () =>
      screen.getByRole('list', { name: 'Trois répartitions sur 10 ans' }).textContent!.replace(/\s/g, ' ');
    const { rerender } = render(
      <SplitProjectionCard accounts={flat} fiscalConfig={emptyData().fiscalConfig} monthPlan={500} />,
    );
    expect(list().match(/62 000 €/g)).toHaveLength(3);
    expect(screen.queryByText(/prêt étudiant/)).toBeNull();
    rerender(
      <SplitProjectionCard
        accounts={flat}
        fiscalConfig={emptyData().fiscalConfig}
        monthPlan={500}
        loanOut={{ pay: [0, 310, 310, 310], reserve: [], until: '2027-04-05' }}
      />,
    );
    expect(list().match(/61 070 €/g)).toHaveLength(3);
    expect(screen.getByText(/vos mensualités de prêt étudiant sont déduites jusqu'en avril 2027/)).toBeTruthy();
  });

  it('rien sans Livret A et Assurance vie', () => {
    const { container } = render(
      <SplitProjectionCard accounts={accounts.slice(0, 1)} fiscalConfig={emptyData().fiscalConfig} />,
    );
    expect(container.textContent).toBe('');
  });
});

describe('Agenda', () => {
  it('un événement qui mène à un écran est un bouton (jamais un bouton désactivé)', () => {
    const opened: string[] = [];
    const data = {
      ...emptyData(),
      subscriptions: [
        {
          id: 's',
          name: 'Netflix',
          amount: 13.49,
          debitAccount: '',
          frequency: 'monthly' as const,
          anchorDate: '2026-01-05',
          active: true,
        },
      ],
    };
    render(<Agenda data={data} onOpen={v => opened.push(v)} />);
    expect(screen.getByRole('heading', { name: 'Agenda', level: 2 })).toBeTruthy();
    const row = screen.getAllByRole('button', { name: /Netflix/ })[0];
    expect(row.textContent).toMatch(/−13,49\s€/);
    expect(row.textContent).toMatch(/· (aujourd'hui|demain|dans \d+ jours)/);
    fireEvent.click(row);
    expect(opened).toEqual(['subscriptions']);
    expect(screen.getAllByRole('button').every(b => !(b as HTMLButtonElement).disabled)).toBe(true);
  });
});
