// @vitest-environment jsdom
// Accueil, état par état : premier lancement, chiffre principal, détails repliés, période fausse, extrêmes.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { Dashboard } from './Dashboard';
import type { DashboardProps, HomeDoc } from './dashboard/homeProps';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { formatEUR } from '../lib/format';
import { downloadCsv } from '../services/fileDownload';
import { makeAccount, makeMovement } from '../test/factories';
import { AccountType, type SavingsAccount } from '../types';

vi.mock('../services/fileDownload', () => ({ downloadCsv: vi.fn(), downloadTextFile: vi.fn() }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 15, 10) });
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.mocked(downloadCsv).mockClear();
});

const flat = (s: string) => s.replace(/\s/g, ' ');
const euros = (n: number) => flat(formatEUR(n, 0));
const hero = () => flat(screen.getByLabelText('Mon épargne nette').textContent ?? '');

const la = makeAccount({ id: 'la', name: 'Livret A', ownedAmount: 4000 });
const ldds = makeAccount({ id: 'ldds', name: 'LDDS', type: AccountType.LDDS, ownedAmount: 1500 });

const mount = (accounts: SavingsAccount[], props: Partial<DashboardProps> = {}, doc: Partial<HomeDoc> = {}) =>
  render(<Dashboard doc={{ accounts, history: [], fiscalConfig: DEFAULT_FISCAL_CONFIG, ...doc }} {...props} />);

const openMore = () => fireEvent.click(screen.getByRole('button', { name: /^Plus de détails/ }));

describe('Accueil : vide', () => {
  it('aucun compte : trois étapes et les deux actions, aucun chiffre ni détail', () => {
    const onAddAccount = vi.fn();
    const onNavigate = vi.fn();
    mount([], { actions: { addAccount: onAddAccount, navigate: onNavigate } });
    expect(screen.getByRole('heading', { name: 'Bienvenue dans Pécule' })).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter mon premier compte' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le Pilotage' }));
    expect(onAddAccount).toHaveBeenCalledTimes(1);
    expect(onNavigate).toHaveBeenCalledWith('pilot');
    expect(screen.queryByLabelText('Mon épargne nette')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Plus de détails/ })).toBeNull();
  });
});

describe('Accueil : nominal', () => {
  it('le chiffre principal additionne les comptes ; la part des parents en est exclue et c’est dit', () => {
    mount([makeAccount({ id: 'la', ownedAmount: 4000, parentalCapital: 3000 }), ldds]);
    expect(hero()).toContain(euros(5500));
    expect(hero()).not.toContain(euros(8500));
    expect(hero()).toContain('Votre part, hors capital de vos parents');
  });

  it('sans part des parents : plus aucune mention d’eux', () => {
    mount([la, ldds]);
    expect(hero()).toContain('Le total de vos comptes');
    expect(document.body.textContent).not.toContain('parents');
  });

  it('les détails sont repliés au départ, rien de leur contenu n’est monté', async () => {
    mount([la, ldds]);
    const more = screen.getByRole('button', { name: /^Plus de détails/ });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Par établissement')).toBeNull();
    openMore();
    expect(more.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('Par établissement')).toBeTruthy();
    expect(screen.getByText('Évolution de mon épargne nette')).toBeTruthy();
    expect(await screen.findByText(/Votre épargne nette est/, {}, { timeout: 15_000 })).toBeTruthy();
  });

  it('épargne de précaution : ce qui manque est dit et le choix 3 ou 6 mois est transmis', () => {
    const onSetEmergencyMonths = vi.fn();
    mount([la], {
      actions: { setEmergencyMonths: onSetEmergencyMonths },
      derived: {
        emergency: {
          monthlySpending: 1500,
          months: 6,
          target: 9000,
          current: 4000,
          cashBuffer: 0,
          reserved: 0,
          missing: 5000,
          pct: 44.4,
          reached: false,
        },
      },
    });
    openMore();
    const bar = screen.getByRole('progressbar', { name: 'Épargne de précaution' });
    expect(bar.getAttribute('aria-valuenow')).toBe('44');
    expect(flat(document.body.textContent ?? '')).toContain(`Il manque ${euros(5000)}.`);
    fireEvent.click(screen.getByRole('button', { name: '3 mois' }));
    expect(onSetEmergencyMonths).toHaveBeenCalledWith(3);
  });
});

describe('Accueil : période de la courbe et export', () => {
  const withMove = makeAccount({
    id: 'la',
    ownedAmount: 4000,
    movements: [makeMovement({ date: '2027-01-10', amount: 500 })],
  });

  it('période à l’envers ou vide : erreur dite, export inactif ; corrigée, il repart', () => {
    mount([withMove]);
    openMore();
    const start = screen.getByLabelText('Début de la période');
    const exportButton = () => screen.getByRole<HTMLButtonElement>('button', { name: /Exporter la période/ });
    expect(screen.queryByRole('alert')).toBeNull();

    fireEvent.change(start, { target: { value: '2027-02-01' } });
    expect(screen.getByRole('alert').textContent).toBe('La date de début doit précéder la date de fin.');
    expect(exportButton().disabled).toBe(true);
    expect(document.getElementById(exportButton().getAttribute('aria-describedby') ?? '')).toBe(
      screen.getByRole('alert'),
    );

    fireEvent.change(start, { target: { value: '' } });
    expect(screen.getByRole('alert').textContent).toBe('Choisissez une date de début et une date de fin.');
    expect(exportButton().disabled).toBe(true);
    expect(downloadCsv).not.toHaveBeenCalled();

    fireEvent.change(start, { target: { value: '2027-01-09' } });
    fireEvent.click(exportButton());
    expect(downloadCsv).toHaveBeenCalledTimes(1);
    const [fileName, rows] = vi.mocked(downloadCsv).mock.calls[0] ?? [];
    expect(fileName).toBe('pecule-evolution-2027-01-09-au-2027-01-15.csv');
    expect(rows?.[0]).toEqual(['Date', 'Livret A (€)', 'Total, votre part (€)']);
    expect(rows).toHaveLength(8);
    expect(flat(String(rows?.[1]?.[1]))).toMatch(/^3\s?500/);
    expect(flat(String(rows?.[2]?.[1]))).toMatch(/^4\s?000/);
  });

  it('la période choisie est retrouvée à la réouverture', () => {
    const first = mount([withMove]);
    openMore();
    fireEvent.change(screen.getByLabelText('Début de la période'), { target: { value: '2027-01-02' } });
    first.unmount();
    mount([withMove]);
    expect(screen.getByLabelText<HTMLInputElement>('Début de la période').value).toBe('2027-01-02');
  });

  it('un compte supprimé qui comptait pendant la période reste sur la courbe, marqué « supprimé »', async () => {
    const closed = makeAccount({
      id: 'old',
      name: 'CEL',
      type: AccountType.CEL,
      ownedAmount: 0,
      movements: [
        makeMovement({ id: 'a', date: '2026-10-01', amount: 800 }),
        makeMovement({ id: 'b', date: '2026-12-01', amount: 800, type: 'OUT' }),
      ],
    });
    mount([withMove], {}, { closedAccounts: [closed] });
    openMore();
    expect(await screen.findByText('CEL (supprimé)', {}, { timeout: 15_000 })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Début de la période'), { target: { value: '2027-01-02' } });
    expect(screen.queryByText('CEL (supprimé)')).toBeNull();
  });
});

describe('Accueil : extrêmes', () => {
  it('nom de 150 caractères et montants à sept chiffres : écrits en entier', async () => {
    const name = `Livret ${'très '.repeat(28)}long`;
    mount([makeAccount({ id: 'x', name, ownedAmount: 1_234_567 }), ldds]);
    expect(hero()).toContain(euros(1_236_067));
    openMore();
    const legend = await screen.findByRole(
      'list',
      { name: 'Comptes, solde à la fin de la période' },
      { timeout: 15_000 },
    );
    expect(within(legend).getByText(name)).toBeTruthy();
    expect(flat(legend.textContent ?? '')).toContain(euros(1_234_567));
  });

  it('découvert : le total reste juste, signe compris', () => {
    mount([makeAccount({ id: 'cc', name: 'Courant', type: AccountType.COMPTE_COURANT, ownedAmount: -200 })]);
    expect(hero()).toContain(euros(-200));
  });
});
