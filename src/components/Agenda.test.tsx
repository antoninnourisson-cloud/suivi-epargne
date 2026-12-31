// @vitest-environment jsdom
// Agenda : mois par mois, « dans N jours », signe des montants, et quel écran chaque ligne ouvre.
import { act, type ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { Agenda } from './Agenda';
import { buildAgenda, type AgendaEvent } from '../lib/agenda';
import { formatEUR, formatSignedEUR } from '../lib/format';
import { must } from '../lib/must';
import { makeDoc } from '../test/factories';

// Vrai calcul par défaut ; certains cas imposent les événements pour ne tester que l'affichage.
vi.mock('../lib/agenda', async importOriginal => {
  const actual = await importOriginal<typeof import('../lib/agenda')>();
  return { ...actual, buildAgenda: vi.fn(actual.buildAgenda) };
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 10, 10) });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.mocked(buildAgenda).mockClear();
});

const flat = (s: string | null) => (s ?? '').replace(/\s/g, ' ');
const given = (events: AgendaEvent[], later: AgendaEvent[] = []) =>
  vi.mocked(buildAgenda).mockReturnValue({ events, later });

const mount = (data: ComponentProps<typeof Agenda>['data'] = makeDoc()) => {
  const onOpen = vi.fn<(view: string) => void>();
  render(<Agenda data={data} onOpen={onOpen} />);
  return { onOpen };
};
const rows = () => screen.getAllByRole('listitem').map(li => flat(li.textContent));
const row = (i: number) => must(screen.getAllByRole('listitem')[i], `ligne ${i}`);
const headings = () => screen.getAllByRole('heading').map(h => h.textContent);

describe('Agenda : avec les données', () => {
  afterEach(async () => {
    const actual = await vi.importActual<typeof import('../lib/agenda')>('../lib/agenda');
    vi.mocked(buildAgenda).mockImplementation(actual.buildAgenda);
  });

  it('un abonnement apparaît en négatif, à sa date, et ouvre les abonnements', () => {
    const { onOpen } = mount(
      makeDoc({
        subscriptions: [
          {
            id: 's',
            name: 'Forfait mobile',
            amount: 12.5,
            debitAccount: 'Compte joint',
            frequency: 'monthly',
            anchorDate: '2026-12-20',
            active: true,
          },
        ],
      }),
    );
    const button = must(screen.getAllByRole('button', { name: /Forfait mobile/ })[0], 'ligne du forfait');
    expect(flat(button.textContent)).toContain(flat(formatSignedEUR(-12.5)));
    expect(flat(button.textContent)).toContain('20 janv. · dans 10 jours');
    fireEvent.click(button);
    expect(onOpen).toHaveBeenCalledWith('subscriptions');
  });
});

describe('Agenda : affichage', () => {
  it('rien de prévu : la phrase dit quoi faire', () => {
    given([]);
    mount();
    expect(screen.getByText('Rien de prévu')).toBeTruthy();
    expect(screen.getByText(/Ajoutez vos abonnements ou votre jour de paie/)).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('groupé par mois avec l’année ; « aujourd’hui », « demain », puis « dans N jours »', () => {
    given([
      { date: '2027-01-10', kind: 'rates', title: 'Un' },
      { date: '2027-01-11', kind: 'fiscal', title: 'Deux' },
      { date: '2027-02-01', kind: 'rates', title: 'Trois', detail: 'Nouveaux taux' },
    ]);
    mount();
    expect(headings()).toEqual(['Agenda', 'Janvier 2027', 'Février 2027']);
    expect(rows()).toEqual([
      "Un10 janv. · aujourd'hui",
      'Deux11 janv. · demain',
      'Trois1er févr. · dans 22 jours · Nouveaux taux',
    ]);
    expect(screen.queryByText('Rien de prévu')).toBeNull();
  });

  it('une ligne sans écran n’est pas un bouton', () => {
    given([
      { date: '2027-01-20', kind: 'rates', title: 'Sans écran' },
      { date: '2027-01-21', kind: 'rates', title: 'Avec écran', view: 'accounts' },
    ]);
    const { onOpen } = mount();
    expect(within(row(0)).queryByRole('button')).toBeNull();
    fireEvent.click(within(row(1)).getByRole('button'));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith('accounts');
  });

  it('signe des montants : prélèvement en moins, récurrent avec son signe, paie sans signe', () => {
    given([
      { date: '2027-01-20', kind: 'subscription', title: 'Prélèvement', amount: 30 },
      { date: '2027-01-21', kind: 'recurring', title: 'Retrait prévu', amount: -40 },
      { date: '2027-01-22', kind: 'recurring', title: 'Versement prévu', amount: 50 },
      { date: '2027-01-27', kind: 'payday', title: 'Paie attendue', amount: 500 },
    ]);
    mount();
    const texts = rows();
    expect(texts[0]).toContain(flat(formatSignedEUR(-30)));
    expect(texts[1]).toContain(flat(formatSignedEUR(-40)));
    expect(texts[2]).toContain(flat(formatSignedEUR(50)));
    expect(texts[3]).toContain(flat(formatEUR(500)));
    expect(texts[3]).not.toContain('+');
  });

  it('les échéances lointaines sont à part, datées en entier', () => {
    given([], [{ date: '2031-06-30', kind: 'maturity', title: 'PEA : maturité fiscale', view: 'yield' }]);
    const { onOpen } = mount();
    expect(headings()).toEqual(['Agenda', 'Plus tard']);
    expect(rows()).toEqual(['PEA : maturité fiscale30/06/2031']);
    expect(screen.queryByText('Rien de prévu')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /PEA : maturité/ }));
    expect(onOpen).toHaveBeenCalledWith('yield');
  });

  it('titre de 150 caractères et montant à sept chiffres : écrits en entier', () => {
    const title = 'Très long titre '.repeat(10).trim();
    given([{ date: '2027-01-20', kind: 'maturity', title, amount: 1_234_567.89 }]);
    mount();
    expect(screen.getByText(title)).toBeTruthy();
    expect(rows()[0]).toContain(flat(formatEUR(1_234_567.89)));
  });

  it('écran resté ouvert : au retour le lendemain, « demain » devient « aujourd’hui »', () => {
    given([{ date: '2027-01-11', kind: 'rates', title: 'Un' }]);
    mount();
    expect(rows()[0]).toContain('demain');
    vi.setSystemTime(new Date(2027, 0, 11, 8));
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(rows()[0]).toContain("aujourd'hui");
  });

  it('« Mettre dans Google Agenda » ouvre la feuille, « Fermer » la retire', () => {
    given([]);
    mount();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Mettre dans Google Agenda' }));
    const dialog = screen.getByRole('dialog', { name: 'Mettre dans Google Agenda' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Fermer' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
