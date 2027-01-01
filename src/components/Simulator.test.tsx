// @vitest-environment jsdom
// Écran « Et si… » : ce que le prêt étudiant retire de l'épargne, dit et compté.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Simulator } from './Simulator';
import { loadSimulatorDraft } from './simulator/draft';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { loanOutflows } from '../lib/loan';
import { AccountType, type SavingsAccount, type StudentLoan } from '../types';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 10, 10) });
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.useRealTimers();
});

const accounts: SavingsAccount[] = [
  {
    id: 'la',
    name: 'Livret A',
    type: AccountType.LIVRET_A,
    institution: 'B',
    ownedAmount: 5000,
    parentalCapital: 0,
    totalAmount: 5000,
    interestRate: 0,
    movements: [],
  },
];
const loan: StudentLoan = { monthly: 310, nextOn: '2027-02-05', count: 6, parents: 1 };
const opts = { fixedSavings: false, calendar: {} };
const plain = () => document.body.textContent!.replace(/\s/g, ' ');

describe('Simulator, scénarios gardés (AUDIT-PROD-01)', () => {
  const show = () =>
    render(
      <Simulator
        onAddAccount={() => {}}
        pays={undefined}
        accounts={accounts}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        monthPlan={100}
      />,
    );
  const input = (label: RegExp) => screen.getByLabelText<HTMLInputElement>(label);

  it('objectif vide au départ ; achat, horizon et objectif retrouvés en revenant sur l’écran', () => {
    show();
    expect(input(/^Objectif/).value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Achat' }));
    fireEvent.change(input(/^Montant/), { target: { value: '1200' } });
    fireEvent.change(input(/^Objectif/), { target: { value: '9000' } });
    cleanup();
    show();
    expect(input(/^Montant/).value.replace(/\s/g, '')).toBe('1200');
    expect(input(/^Objectif/).value.replace(/\s/g, '')).toBe('9000');
    // Un de plus : il ne remplace pas celui qui est revenu.
    fireEvent.click(screen.getByRole('button', { name: 'Achat' }));
    expect(screen.getAllByLabelText(/^Montant/)).toHaveLength(2);
  });

  it('stockage retouché : ce qui n’a pas la bonne forme est ignoré', () => {
    sessionStorage.setItem(
      'pecule.simulatorDraft',
      JSON.stringify({
        horizon: '99',
        target: 'x',
        scenarios: [{ kind: 'purchase', id: 'a' }, null, { kind: 'autre', id: 'b' }],
      }),
    );
    expect(loadSimulatorDraft()).toEqual({ horizon: '24', scenarios: [], target: null });
    sessionStorage.setItem('pecule.simulatorDraft', '{');
    expect(loadSimulatorDraft()).toEqual({ horizon: '24', scenarios: [], target: null });
  });
});

describe('Simulator, achat et PEA de moins de 5 ans', () => {
  it("le dit : un retrait le fermerait, ou sa date d'ouverture manque", () => {
    const pea = (openingDate?: string): SavingsAccount => ({
      ...accounts[0],
      id: 'p',
      name: 'PEA',
      type: AccountType.PEA,
      totalDeposits: 2500,
      openingDate,
    });
    const buy = (openingDate?: string) => {
      render(
        <Simulator
          onAddAccount={() => {}}
          pays={undefined}
          accounts={[pea(openingDate)]}
          fiscalConfig={DEFAULT_FISCAL_CONFIG}
          monthPlan={0}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Achat' }));
      fireEvent.change(screen.getByLabelText(/^Montant/), { target: { value: '1000' } });
      const text = plain();
      cleanup();
      sessionStorage.clear();
      return text;
    };
    expect(buy('2025-06-01')).toContain(
      'PEA : pas compté, un retrait avant ses 5 ans le fermerait et tout son gain serait imposé.',
    );
    expect(buy()).toContain("PEA : pas compté, renseignez sa date d'ouverture dans la fiche du compte.");
    expect(buy('2020-06-01')).not.toContain('pas compté');
  });
});

describe('Simulator, prêt étudiant', () => {
  it('sans prêt, puis avec : cinq mensualités de moins, et la phrase le dit', () => {
    const { rerender } = render(
      <Simulator
        onAddAccount={() => {}}
        pays={undefined}
        accounts={accounts}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        monthPlan={500}
      />,
    );
    expect(screen.getByText('Dans 24 mois').parentElement!.textContent!.replace(/\s/g, ' ')).toContain('17 000 €');
    expect(plain()).not.toContain('prêt étudiant');
    rerender(
      <Simulator
        onAddAccount={() => {}}
        pays={undefined}
        accounts={accounts}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        monthPlan={500}
        loan={loan}
        loanOut={loanOutflows(loan, '2027-01-10', opts)}
      />,
    );
    expect(screen.getByText('Dans 24 mois').parentElement!.textContent!.replace(/\s/g, ' ')).toContain('15 450 €');
    expect(plain()).toContain(
      "Dans ces courbes, vos mensualités de prêt étudiant sont déduites jusqu'en juillet 2027.",
    );
    // Toujours dit une fois un scénario ajouté.
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(plain()).toContain('Dans ces courbes, vos mensualités de prêt étudiant');
  });

  it("rembourser d'avance : bouton inactif avec sa raison, puis effet et écart, sans conseil", () => {
    const terms: StudentLoan = { monthly: 256.14, nextOn: '2027-02-05', count: 24, capital: 6000, rate: 1.2 };
    const show = (l: StudentLoan) => (
      <Simulator
        onAddAccount={() => {}}
        pays={undefined}
        accounts={accounts}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        monthPlan={500}
        loan={l}
        loanOut={loanOutflows(l, '2027-01-10', opts)}
      />
    );
    const { rerender } = render(show(loan));
    const chip = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Rembourser le prêt' });
    expect(chip().disabled).toBe(true);
    expect(document.getElementById(chip().getAttribute('aria-describedby')!)?.textContent).toMatch(
      /notez d'abord le capital restant et le taux/,
    );
    rerender(show(terms));
    expect(chip().disabled).toBe(false);
    fireEvent.click(chip());
    // Un seul remboursement à la fois, et la raison est dite.
    expect(chip().disabled).toBe(true);
    expect(plain()).toContain('Rembourser le prêt : déjà dans vos scénarios');
    fireEvent.change(screen.getByLabelText("Montant remboursé d'avance"), { target: { value: '1000' } });
    expect(plain()).toContain(
      '1 000 € remboursés dans un mois : dernière mensualité en septembre 2028 au lieu de janvier 2029.',
    );
    expect(plain()).toMatch(/Une fois le prêt fini, vous auriez 3\d € de plus qu'en gardant cet argent placé/);
    expect(plain()).toContain('Les conditions sont à demander à votre banque.');
    fireEvent.change(screen.getByLabelText("Montant remboursé d'avance"), { target: { value: '5800' } });
    // 5 000 € + 500 € − 256,14 € de mensualité : il y a 5 243,86 € dans un mois.
    expect(plain()).toMatch(/Il manquerait 556 € : seul l'argent disponible est remboursé/);
  });

  it("horizon plus court que le remboursement : le prêt n'est pas dit fini", () => {
    const terms: StudentLoan = { monthly: 256.14, nextOn: '2027-02-05', count: 24, capital: 6000, rate: 1.2 };
    render(
      <Simulator
        onAddAccount={() => {}}
        pays={undefined}
        accounts={accounts}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        monthPlan={500}
        loan={terms}
        loanOut={loanOutflows(terms, '2027-01-10', opts)}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Rembourser le prêt' }));
    fireEvent.change(screen.getByLabelText("Montant remboursé d'avance"), { target: { value: '1000' } });
    fireEvent.change(screen.getByLabelText('Dans'), { target: { value: '18' } });
    expect(plain()).toContain('1 000 € remboursés dans 18 mois');
    fireEvent.click(screen.getByRole('button', { name: /^12\s*mois/ }));
    expect(plain()).not.toContain('Le prêt sera déjà fini');
    expect(plain()).toContain('1 000 € remboursés dans 18 mois');
  });

  it('prêt fini : plus de bouton', () => {
    render(
      <Simulator
        onAddAccount={() => {}}
        pays={undefined}
        accounts={accounts}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        monthPlan={500}
        loan={{ monthly: 256.14, nextOn: '2026-12-05', count: 1 }}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Rembourser le prêt' })).toBeNull();
  });
});
