// @vitest-environment jsdom
// Restitution du capital des parents : champs Material 3 reliés à leur libellé, planification,
// enregistrement en deux temps (date du retrait réel), relevé exportable ; « Annuler la
// restitution » passe toujours par une confirmation qui dit ce qui va se passer (capital
// remis, relevé effacé), avec le focus sur « Garder la restitution ».
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RestitutionPanel } from './RestitutionPanel';
import type { LoanOutflows } from '../lib/loan';
import { AccountType, type ParentalRestitution, type SavingsAccount } from '../types';

vi.mock('../services/fileDownload', () => ({ downloadCsv: vi.fn() }));
import { downloadCsv } from '../services/fileDownload';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const restitution: ParentalRestitution = {
  plannedDate: '2027-01-01',
  done: {
    date: '2027-01-01',
    accounts: [
      { accountId: 'la', name: 'Livret A', amount: 7000 },
      { accountId: 'lep', name: 'LEP', amount: 2500 },
    ],
    interestsOffered: [{ year: 2026, amount: 210 }],
  },
};

const renderDone = () => {
  const onUndo = vi.fn();
  render(
    <RestitutionPanel
      fiscalConfig={DEFAULT_FISCAL_CONFIG}
      accounts={[]}
      restitution={restitution}
      onPlan={vi.fn()}
      onRestitute={vi.fn()}
      onUndo={onUndo}
    />,
  );
  return { onUndo, open: () => fireEvent.click(screen.getByRole('button', { name: 'Annuler la restitution' })) };
};

describe('RestitutionPanel : annulation de la restitution', () => {
  it('ne fait rien sans confirmation, et la boîte dit ce qui va changer', () => {
    const { onUndo, open } = renderDone();
    open();
    expect(onUndo).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog', { name: 'Annuler la restitution ?' });
    expect(dialog.textContent).toMatch(
      /9\s500\s€ de capital de vos parents seront remis sur 2 comptes, et le relevé du 1er janvier 2027 sera effacé\. Votre part ne change pas\./,
    );
    // Action dangereuse : le focus part sur le bouton qui ne change rien.
    expect(document.activeElement?.textContent).toBe('Garder la restitution');
  });

  it('« Garder la restitution » ferme sans rien changer', () => {
    const { onUndo, open } = renderDone();
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Garder la restitution' }));
    expect(onUndo).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('un seul compte concerné : la boîte le nomme', () => {
    const one: ParentalRestitution = {
      done: {
        date: '2027-01-01',
        accounts: [
          { accountId: 'la', name: 'Livret A', amount: 7000 },
          { accountId: 'pea', name: 'PEA', amount: 0 },
        ],
        interestsOffered: [],
      },
    };
    render(
      <RestitutionPanel
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        accounts={[]}
        restitution={one}
        onPlan={vi.fn()}
        onRestitute={vi.fn()}
        onUndo={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Annuler la restitution' }));
    const dialog = screen.getByRole('dialog', { name: 'Annuler la restitution ?' });
    expect(dialog.textContent).toMatch(
      /7\s000\s€ de capital de vos parents seront remis sur le compte « Livret A », et le relevé/,
    );
  });

  it('« Remettre leur capital » annule la restitution', () => {
    const { onUndo, open } = renderDone();
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Remettre leur capital' }));
    expect(onUndo).toHaveBeenCalledTimes(1);
  });
});

const account = (id: string, name: string, owned: number, parental: number): SavingsAccount => ({
  id,
  name,
  type: AccountType.LIVRET_A,
  institution: 'Banque',
  ownedAmount: owned,
  parentalCapital: parental,
  totalAmount: owned + parental,
  interestRate: 1.7,
  movements: [],
});

const setup = (accounts: SavingsAccount[], restitution?: ParentalRestitution) => {
  const handlers = { onPlan: vi.fn(), onRestitute: vi.fn(() => true), onUndo: vi.fn() };
  render(
    <RestitutionPanel
      fiscalConfig={DEFAULT_FISCAL_CONFIG}
      accounts={accounts}
      restitution={restitution}
      monthPlan={773}
      {...handlers}
    />,
  );
  return handlers;
};

describe('Restitution du capital', () => {
  it('rien à rendre : le panneau ne s’affiche pas', () => {
    setup([account('a', 'Livret A', 5000, 0)]);
    expect(screen.queryByRole('heading', { name: 'Restitution du capital' })).toBeNull();
  });

  it('plan : date reliée à son libellé, capital à rendre compte par compte, planification', () => {
    const { onPlan } = setup([account('a', 'Livret A', 3000, 7000), account('b', 'LEP', 1000, 2500)]);
    expect(screen.getByRole('heading', { name: 'Restitution du capital' })).toBeTruthy();
    const date = screen.getByLabelText('Date de retrait prévue') as HTMLInputElement;
    expect(date.type).toBe('date');
    const table = screen.getByRole('table', { name: 'Capital à rendre à vos parents, compte par compte' });
    expect(within(table).getByText('Livret A')).toBeTruthy();
    expect(table.textContent).toMatch(/9\s500\s€/);
    fireEvent.click(screen.getByRole('button', { name: 'Planifier (rappels)' }));
    expect(onPlan).toHaveBeenCalledWith(date.value);
  });

  it('prêt étudiant : la place libérée met plus de temps à se remplir, et la phrase dit pourquoi', () => {
    const show = (loanOut?: LoanOutflows) => {
      render(
        <RestitutionPanel
          fiscalConfig={DEFAULT_FISCAL_CONFIG}
          accounts={[account('a', 'Livret A', 14950, 8000)]}
          restitution={{ plannedDate: '2027-01-01' }}
          monthPlan={600}
          loanOut={loanOut}
          onPlan={vi.fn()}
          onRestitute={vi.fn()}
          onUndo={vi.fn()}
        />,
      );
      const text = document.body.textContent!.replace(/\s/g, ' ');
      cleanup();
      return text;
    };
    expect(show()).toContain('environ 14 mois à 600 € par mois.');
    // Vingt mensualités de 310 € : 290 € par mois ensuite placés, puis 600 €.
    const pay = [0, ...Array.from({ length: 20 }, () => 310)];
    expect(show({ pay, reserve: [], until: '2028-08-05' })).toContain(
      'environ 24 mois à 600 € par mois, mensualités de prêt déduites.',
    );
  });

  const plannedFor = (value: string) =>
    fireEvent.change(screen.getByLabelText('Date de retrait prévue'), { target: { value } });
  const at = (day: string) => vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${day}T10:00:00`) });

  it('juste avant le 1er janvier : ce qui serait perdu, et la date conseillée', () => {
    at('2026-11-05');
    setup([account('a', 'Livret A', 3000, 7000)]);
    plannedFor('2026-12-20');
    expect(screen.getByText(/d'intérêts 2026 sont perdus par rapport au 1er janvier 2027/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Utiliser la date conseillée/ }));
    expect((screen.getByLabelText('Date de retrait prévue') as HTMLInputElement).value).toBe('2027-01-01');
  });

  it("retrait du 4 janvier ou de mars : l'année 2026 est acquise, aucun conseil d'attendre 2028", () => {
    at('2027-01-02');
    setup([account('a', 'Livret A', 3000, 12000)]);
    for (const [day, text] of [
      ['2027-01-04', /^Toute l'année 2026 d'intérêts est acquise \(créditée au 31 décembre\)\.$/],
      [
        '2027-03-03',
        /^Toute l'année 2026 d'intérêts est acquise \(créditée au 31 décembre\)\. Ceux de 2027 s'y ajoutent jusqu'au retrait : environ 34\s€\.$/,
      ],
    ] as const) {
      plannedFor(day);
      expect(screen.getByText(text)).toBeTruthy();
      expect(document.body.textContent).not.toContain('2028');
    }
    // Les deux années sont détaillées sous le tableau.
    expect(screen.getByText(/2026 : 204\s€ · 2027 : 34\s€/)).toBeTruthy();
  });

  it('enregistrement : deux temps, avec la date du retrait réel ; un refus garde la confirmation ouverte', () => {
    at('2027-01-03');
    const { onRestitute } = setup([account('a', 'Livret A', 3000, 7000)]);
    fireEvent.click(screen.getByRole('button', { name: "J'ai rendu l'argent : enregistrer la restitution" }));
    const real = screen.getByLabelText('Date du retrait réel') as HTMLInputElement;
    expect(real.max).toBe('2027-01-03');
    fireEvent.change(real, { target: { value: '2027-01-02' } });
    onRestitute.mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer la restitution' }));
    expect(onRestitute).toHaveBeenCalledWith('2027-01-02');
    expect(screen.getByLabelText('Date du retrait réel')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer la restitution' }));
    expect(screen.queryByLabelText('Date du retrait réel')).toBeNull();
  });

  it('date vide ou future : rien ne part, et la raison est écrite', () => {
    at('2026-12-24');
    const { onPlan, onRestitute } = setup([account('a', 'Livret A', 3000, 7000)], { plannedDate: '2027-01-01' });
    plannedFor('');
    const change = screen.getByRole('button', { name: 'Changer la date' }) as HTMLButtonElement;
    expect(change.disabled).toBe(true);
    expect(screen.getByRole('alert').textContent).toBe('Choisissez une date : les rappels partent de ce jour-là.');
    plannedFor('2027-01-01');
    fireEvent.click(screen.getByRole('button', { name: "J'ai rendu l'argent : enregistrer la restitution" }));
    for (const [day, why] of [
      ['', /^Indiquez le jour du retrait\.$/],
      ['2027-06-30', /^Ce jour n'est pas encore arrivé/],
    ] as const) {
      fireEvent.change(screen.getByLabelText('Date du retrait réel'), { target: { value: day } });
      expect(screen.getByRole('alert').textContent).toMatch(why);
      const confirm = screen.getByRole('button', { name: 'Confirmer la restitution' }) as HTMLButtonElement;
      expect(confirm.disabled).toBe(true);
      fireEvent.click(confirm);
    }
    expect(onPlan).not.toHaveBeenCalled();
    expect(onRestitute).not.toHaveBeenCalled();
  });

  it("un seul bouton plein : « Planifier » avant la date, « J'ai rendu l'argent » à partir du jour prévu", () => {
    const filled = () =>
      screen
        .getAllByRole('button')
        .filter(b => /(^|\s)bg-primary(\s|$)/.test(b.className))
        .map(b => b.textContent!.trim());
    at('2026-12-24');
    setup([account('a', 'Livret A', 3000, 7000)]);
    expect(filled()).toEqual(['Planifier (rappels)']);
    cleanup();
    setup([account('a', 'Livret A', 3000, 7000)], { plannedDate: '2027-01-01' });
    expect(filled()).toEqual([]);
    cleanup();
    at('2027-01-01');
    setup([account('a', 'Livret A', 3000, 7000)], { plannedDate: '2027-01-01' });
    expect(filled()).toEqual(["J'ai rendu l'argent : enregistrer la restitution"]);
  });

  it('« Annuler » referme la confirmation sans rien enregistrer', () => {
    const { onRestitute } = setup([account('a', 'Livret A', 3000, 7000)]);
    fireEvent.click(screen.getByRole('button', { name: "J'ai rendu l'argent : enregistrer la restitution" }));
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByLabelText('Date du retrait réel')).toBeNull();
    expect(onRestitute).not.toHaveBeenCalled();
  });

  it("app restée ouverte du 31 décembre au 2 janvier : la date du retrait réel prend le 1er janvier prévu ; un petit intérêt non nul n'affiche jamais « 0 € »", () => {
    at('2026-12-31');
    const shared = [account('a', 'Livret A', 3000, 7000)];
    const { rerender } = render(
      <RestitutionPanel
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        accounts={shared}
        restitution={{ plannedDate: '2027-01-01' }}
        onPlan={vi.fn()}
        onRestitute={() => true}
        onUndo={vi.fn()}
      />,
    );
    vi.setSystemTime(new Date('2027-01-02T10:00:00'));
    rerender(
      <RestitutionPanel
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        accounts={shared}
        restitution={{ plannedDate: '2027-01-01' }}
        onPlan={vi.fn()}
        onRestitute={() => true}
        onUndo={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: "J'ai rendu l'argent : enregistrer la restitution" }));
    expect((screen.getByLabelText('Date du retrait réel') as HTMLInputElement).value).toBe('2027-01-01');
    cleanup();
    at('2027-01-05');
    render(
      <RestitutionPanel
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        accounts={[
          {
            id: 'lb',
            name: 'Livret bancaire',
            institution: 'B',
            type: AccountType.LIVRET_BANCAIRE,
            ownedAmount: 3000,
            parentalCapital: 5000,
            totalAmount: 8000,
            interestRate: 1,
            movements: [],
          },
        ]}
        restitution={{ plannedDate: '2027-01-02' }}
        onPlan={vi.fn()}
        onRestitute={() => true}
        onUndo={vi.fn()}
      />,
    );
    const note = screen.getByText(/comme convenu/).textContent!.replace(/\s/g, ' ');
    // 0,14 € avant impôt.
    expect(note).toContain('2027 : 0,09 €');
    expect(note).not.toContain('2027 : 0 €');
  });

  const done: ParentalRestitution = {
    done: {
      date: '2027-01-01',
      accounts: [{ accountId: 'a', name: 'Livret A', amount: 7000 }],
      interestsOffered: [{ year: 2026, amount: 119 }],
    },
  };

  it('relevé : montants rendus, export CSV, aucune ancienne palette', () => {
    setup([account('a', 'Livret A', 3000, 0)], done);
    expect(screen.getByRole('heading', { name: /^Restitution effectuée le 1er janvier 2027/ })).toBeTruthy();
    expect(screen.getByText(/7\s000\s€ rendus à vos parents/)).toBeTruthy();
    expect(screen.getByText(/2026 : 119\s€/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Exporter le relevé (CSV)' }));
    expect(downloadCsv).toHaveBeenCalledWith('restitution-parents-2027-01-01.csv', expect.any(Array));
    expect(document.body.innerHTML).not.toMatch(/(amber|slate|indigo|emerald|rose)-\d/);
  });

  it('annulation : confirmée, focus sur « Garder la restitution », bouton au rôle error', () => {
    const { onUndo } = setup([account('a', 'Livret A', 3000, 0)], done);
    fireEvent.click(screen.getByRole('button', { name: 'Annuler la restitution' }));
    const dialog = screen.getByRole('dialog', { name: 'Annuler la restitution ?' });
    expect(document.activeElement?.textContent).toBe('Garder la restitution');
    const destroy = within(dialog).getByRole('button', { name: 'Remettre leur capital' });
    expect(destroy.className).toContain('bg-error');
    expect(onUndo).not.toHaveBeenCalled();
    fireEvent.click(destroy);
    expect(onUndo).toHaveBeenCalled();
  });
});
