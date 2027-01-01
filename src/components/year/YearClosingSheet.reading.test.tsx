// @vitest-environment jsdom
// « Lire le relevé » dans la Clôture de l'année : Gemini simulé (succès, réponse incohérente,
// échec réseau, sans clé). Rien n'est enregistré avant « Enregistrer » : la lecture préremplit.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AccountType, type GlobalAppData, type SavingsAccount } from '../../types';
import { DEFAULT_FISCAL_CONFIG } from '../../constants';

vi.mock('../../lib/readFile', () => ({ fileToBase64: vi.fn(async () => 'b64') }));
vi.mock('../../services/fileDownload', () => ({ downloadJSON: vi.fn(), downloadCsv: vi.fn() }));
vi.mock('../revealElement', () => ({ revealElementById: vi.fn() }));
vi.mock('../../services/geminiService', () => ({
  extractAnnualStatement: vi.fn(),
}));

import { extractAnnualStatement } from '../../services/geminiService';
import { YearClosingSheet } from './YearClosingSheet';
import { loadClosingEntry } from './closingDrafts';
import { clearTraces } from '../../lib/storageKeys';

const JAN = new Date(2027, 0, 10, 12);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(JAN);
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.clearAllMocks();
  vi.useRealTimers();
});

const av: SavingsAccount = {
  id: 'av',
  name: 'Assurance vie',
  type: AccountType.ASSURANCE_VIE,
  institution: 'Assureur',
  totalAmount: 5000,
  ownedAmount: 5000,
  parentalCapital: 0,
  totalDeposits: 4000,
  interestRate: 2.5,
  openingDate: '2022-01-01',
  balanceCheckedAt: '2027-01-05',
  movements: [],
};
const data = (geminiApiKey?: string): GlobalAppData => ({
  accounts: [av],
  expenses: [],
  history: [],
  fiscalConfig: DEFAULT_FISCAL_CONFIG,
  config: {
    grossAnnual: 0,
    leisureBudget: 0,
    projectSavings: 0,
    taxRateManual: 0,
    extraMonthlyIncome: 0,
    ...(geminiApiKey ? { geminiApiKey } : {}),
  },
});
const onRecord = vi.fn(() => null);
const sheet = (d: GlobalAppData) =>
  render(
    <YearClosingSheet
      year={2026}
      data={d}
      now={JAN}
      onRecord={onRecord}
      onPatchConfig={vi.fn()}
      onUpdateFiscalConfig={vi.fn()}
      onNavigate={vi.fn()}
      getArchiveData={() => d}
      confirm={vi.fn()}
      onClose={vi.fn()}
    />,
  );
const pick = () => {
  const input = document.querySelector('[data-statement-input]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File(['x'], 'releve.pdf', { type: 'application/pdf' })] } });
};
const note = () => document.querySelector('[data-read-note="av"]') as HTMLElement;
// Les montants s'affichent à la française (« 5 230,5 ») : on compare sans espaces.
const field = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value.replace(/\s/g, '');

describe('Lire le relevé', () => {
  it('sans clé Gemini : pas de bouton', () => {
    sheet(data());
    expect(screen.queryByRole('button', { name: /Lire le relevé/ })).toBeNull();
  });

  it('relevé cohérent : champs préremplis, rien enregistré avant « Enregistrer »', async () => {
    vi.mocked(extractAnnualStatement).mockResolvedValue({
      year: 2026,
      valueAtYearEnd: 5230.5,
      deposits: 1200,
      rate: 2.6,
      interest: 130.5,
    });
    sheet(data('cle'));
    fireEvent.click(screen.getByRole('button', { name: 'Lire le relevé, Assurance vie' }));
    pick();
    await waitFor(() => expect(note()).toBeTruthy());
    expect(field('Valeur au 31 décembre, Assurance vie')).toBe('5230,50');
    expect(field('Versements 2026, Assurance vie')).toBe('1200');
    expect(field('Taux servi 2026, Assurance vie')).toBe('2,6');
    expect(within(note()).queryByRole('alert')).toBeNull();
    expect(onRecord).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Enregistrer/ }));
    expect(onRecord).toHaveBeenCalledTimes(1);
  });

  it('réponse incohérente : avertissements, taux invraisemblable non repris', async () => {
    vi.mocked(extractAnnualStatement).mockResolvedValue({ year: 2025, valueAtYearEnd: 1000, deposits: 3000, rate: 26 });
    sheet(data('cle'));
    fireEvent.click(screen.getByRole('button', { name: 'Lire le relevé, Assurance vie' }));
    pick();
    await waitFor(() => expect(within(note()).getAllByRole('alert').length).toBe(3));
    expect(note().textContent).toMatch(/2025/);
    expect(note().textContent).toMatch(/dépassent/);
    expect(note().textContent).toMatch(/plausible/);
    expect(field('Taux servi 2026, Assurance vie')).toBe('');
    expect(field('Valeur au 31 décembre, Assurance vie')).toBe('1000');
  });

  it("relevé relu : ce que la première lecture avait rempli s'en va, ce qui a été corrigé à la main reste", async () => {
    const RATE = 'Taux servi 2026, Assurance vie',
      VALUE = 'Valeur au 31 décembre, Assurance vie',
      DEPOSITS = 'Versements 2026, Assurance vie';
    vi.mocked(extractAnnualStatement).mockResolvedValueOnce({
      year: 2026,
      valueAtYearEnd: 5230.5,
      deposits: 1200,
      rate: 2.6,
    });
    sheet(data('cle'));
    const readAgain = () => {
      fireEvent.click(screen.getByRole('button', { name: 'Lire le relevé, Assurance vie' }));
      pick();
    };
    readAgain();
    await waitFor(() => expect(field(RATE)).toBe('2,6'));
    fireEvent.change(screen.getByLabelText(DEPOSITS), { target: { value: '1300' } });
    // Le bon relevé, cette fois : il ne donne ni versements ni taux.
    vi.mocked(extractAnnualStatement).mockResolvedValueOnce({ year: 2026, valueAtYearEnd: 5300 });
    readAgain();
    await waitFor(() => expect(field(VALUE)).toBe('5300'));
    expect(field(RATE)).toBe('');
    expect(field(DEPOSITS)).toBe('1300');
    expect(note().textContent).toMatch(/^Lu sur le relevé : valeur 5\s300,00\s€\. Vérifiez avant d'enregistrer\.$/);
    // Une lecture qui échoue ensuite ne cache pas d'où viennent ces montants.
    vi.mocked(extractAnnualStatement).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    readAgain();
    await waitFor(() =>
      expect(within(note()).getByRole('alert').textContent).toBe(
        'Lecture impossible : Failed to fetch Les montants déjà lus restent en place.',
      ),
    );
    expect(note().textContent).toMatch(/^Lu sur le relevé : valeur 5\s300,00/);
    expect(field(VALUE)).toBe('5300');
  });

  describe('ce qui se passe pendant la lecture', () => {
    const VALUE = 'Valeur au 31 décembre, Assurance vie',
      DEPOSITS = 'Versements 2026, Assurance vie',
      RATE = 'Taux servi 2026, Assurance vie';
    /** Lecture lancée, qui répond quand on le décide. */
    const start = () => {
      let answer: (read: Awaited<ReturnType<typeof extractAnnualStatement>>) => void = () => {};
      vi.mocked(extractAnnualStatement).mockImplementationOnce(
        () =>
          new Promise(resolve => {
            answer = resolve;
          }),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Lire le relevé, Assurance vie' }));
      pick();
      return waitFor(() => expect(extractAnnualStatement).toHaveBeenCalled()).then(() =>
        act(async () => {
          answer({ year: 2026, valueAtYearEnd: 5230.5, deposits: 1200, rate: 2.6 });
        }),
      );
    };

    it('montant tapé pendant la lecture : il reste, et la feuille le dit', async () => {
      sheet(data('cle'));
      const done = start();
      fireEvent.change(screen.getByLabelText(DEPOSITS), { target: { value: '1300' } });
      await done;
      expect(field(VALUE)).toBe('5230,50');
      expect(field(DEPOSITS)).toBe('1300');
      expect(note().textContent).toMatch(
        /versements 1\s200,00\s€.*Modifié pendant la lecture, donc gardé : versements\./,
      );
      // Ce montant n'est pas celui du relevé : une seconde lecture ne le retire pas.
      vi.mocked(extractAnnualStatement).mockResolvedValueOnce({ year: 2026, valueAtYearEnd: 5300 });
      fireEvent.click(screen.getByRole('button', { name: 'Lire le relevé, Assurance vie' }));
      pick();
      await waitFor(() => expect(field(VALUE)).toBe('5300'));
      expect(field(DEPOSITS)).toBe('1300');
    });

    it('« Inchangé » coché pendant la lecture : la coche reste', async () => {
      vi.setSystemTime(JAN);
      const d = data('cle');
      sheet({ ...d, accounts: [{ ...av, balanceCheckedAt: '2026-12-10' }] });
      const done = start();
      fireEvent.click(screen.getByRole('checkbox', { name: 'Inchangé, Assurance vie' }));
      await done;
      expect((screen.getByRole('checkbox', { name: 'Inchangé, Assurance vie' }) as HTMLInputElement).checked).toBe(
        true,
      );
      expect(note().textContent).toContain('Modifié pendant la lecture, donc gardé : valeur.');
      expect(field(DEPOSITS)).toBe('1200');
    });

    it('feuille fermée puis rouverte avant la réponse : le relevé lu arrive dans la feuille ouverte', async () => {
      const first = sheet(data('cle'));
      const done = start();
      first.unmount();
      sheet(data('cle'));
      expect(
        (screen.getByRole('button', { name: 'Lire le relevé, Assurance vie' }) as HTMLButtonElement).disabled,
      ).toBe(true);
      await done;
      expect(field(VALUE)).toBe('5230,50');
      expect(field(RATE)).toBe('2,6');
      expect(
        (screen.getByRole('button', { name: 'Lire le relevé, Assurance vie' }) as HTMLButtonElement).disabled,
      ).toBe(false);
    });

    it('réponse après la fermeture : elle attend dans la saisie gardée', async () => {
      const first = sheet(data('cle'));
      const done = start();
      first.unmount();
      await done;
      sheet(data('cle'));
      expect(field(VALUE)).toBe('5230,50');
      expect(note().textContent).toMatch(/^Lu sur le relevé/);
      expect(document.getElementById('closing-save-note')!.textContent).toMatch(/^Saisie restaurée/);
    });

    it("déconnexion pendant la lecture : aucun montant n'est écrit sur l'appareil", async () => {
      const first = sheet(data('cle'));
      const done = start();
      first.unmount();
      clearTraces();
      await done;
      expect(loadClosingEntry(2026).entry.drafts.values).toEqual({});
      expect(sessionStorage.length).toBe(0);
    });
  });

  it("lecture échouée : « restent en place » ne se dit que s'il en reste", async () => {
    vi.mocked(extractAnnualStatement).mockResolvedValueOnce({ year: 2026, valueAtYearEnd: 5230.5 });
    sheet(data('cle'));
    const read = () => {
      fireEvent.click(screen.getByRole('button', { name: 'Lire le relevé, Assurance vie' }));
      pick();
    };
    read();
    await waitFor(() => expect(field('Valeur au 31 décembre, Assurance vie')).toBe('5230,50'));
    fireEvent.change(screen.getByLabelText('Valeur au 31 décembre, Assurance vie'), { target: { value: '5 250' } });
    vi.mocked(extractAnnualStatement).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    read();
    await waitFor(() =>
      expect(within(note()).getByRole('alert').textContent).toBe('Lecture impossible : Failed to fetch'),
    );
  });

  it('échec réseau : message, champs intacts, bouton de nouveau disponible', async () => {
    vi.mocked(extractAnnualStatement).mockRejectedValue(new TypeError('Failed to fetch'));
    sheet(data('cle'));
    fireEvent.click(screen.getByRole('button', { name: 'Lire le relevé, Assurance vie' }));
    pick();
    await waitFor(() => expect(note().textContent).toMatch(/Lecture impossible : Failed to fetch/));
    expect(field('Valeur au 31 décembre, Assurance vie')).toBe('5000');
    expect((screen.getByRole('button', { name: 'Lire le relevé, Assurance vie' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });
});
