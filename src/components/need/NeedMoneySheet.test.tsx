// @vitest-environment jsdom
// « J'ai besoin d'argent » : proposition le moins cher d'abord avec son coût, lignes
// modifiables, phrase de précaution, ce qui manque, enregistrement immédiat ou retrait prévu.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NeedMoneySheet, type NeedMoneySheetProps } from './NeedMoneySheet';
import { emptyData } from '../../lib/schema';
import { DEFAULT_FISCAL_CONFIG } from '../../constants';
import { must } from '../../lib/must';
import { AccountType, type SavingsAccount } from '../../types';
import type { EmergencyFund } from '../../lib/planning';

// Le 4 novembre 2026.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 4, 12));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const account = (
  id: string,
  name: string,
  type: AccountType,
  owned: number,
  over: Partial<SavingsAccount> = {},
): SavingsAccount => ({
  id,
  name,
  type,
  institution: 'B',
  totalAmount: owned + (over.parentalCapital ?? 0),
  ownedAmount: owned,
  parentalCapital: 0,
  movements: [],
  ...over,
});
const accounts = [
  account('la', 'Livret A', AccountType.LIVRET_A, 5000, { interestRate: 1.7, parentalCapital: 7000 }),
  account('lep', 'LEP', AccountType.LEP, 1000, { interestRate: 2.5 }),
  account('av', 'Assurance vie', AccountType.ASSURANCE_VIE, 4300, {
    interestRate: 2.6,
    openingDate: '2024-06-15',
    totalDeposits: 4000,
  }),
  account('per', 'PER', AccountType.PER, 9000),
  account('cc', 'Compte courant', AccountType.COMPTE_COURANT, 1000),
];
const emergency = {
  target: 6000,
  cashBuffer: 1000,
  months: 3,
  monthlySpending: 2000,
  current: 6000,
  missing: 0,
  pct: 100,
  reached: true,
} as EmergencyFund;

const setup = (over: Partial<NeedMoneySheetProps> = {}) => {
  const props: NeedMoneySheetProps = {
    accounts,
    config: emptyData().config,
    fiscalConfig: DEFAULT_FISCAL_CONFIG,
    emergency,
    onClose: vi.fn(),
    onRecord: vi.fn(() => null),
    onPlan: vi.fn(),
    ...over,
  };
  render(<NeedMoneySheet {...props} />);
  return { props, dialog: screen.getByRole('dialog', { name: "J'ai besoin d'argent" }) };
};
const LOAN_TEXT = /réservée à votre prêt étudiant/;
describe('épargne réservée au prêt étudiant', () => {
  it('toute l’épargne disponible est réservée : c’est dit, au lieu de « aucun livret »', () => {
    const { dialog } = setup({ loanReserve: 20000 });
    ask(dialog, '500');
    expect(within(dialog).getByText(LOAN_TEXT)).toBeTruthy();
    expect(within(dialog).queryByText(/^Aucun livret/)).toBeNull();
    cleanup();
    const none = setup({ accounts: [], loanReserve: 20000 }).dialog;
    ask(none, '500');
    expect(within(none).getByText(/^Aucun livret/)).toBeTruthy();
  });
});
const ask = (dialog: HTMLElement, amount: string, date?: string) => {
  fireEvent.change(within(dialog).getByLabelText("Montant dont j'ai besoin"), { target: { value: amount } });
  if (date) fireEvent.change(within(dialog).getByLabelText('Pour le'), { target: { value: date } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Voir où le prendre' }));
};

describe('NeedMoneySheet', () => {
  it('besoin d’aujourd’hui : le livret le moins cher, son coût, enregistré en une fois', () => {
    const { props, dialog } = setup({ emergency: { ...emergency, target: 4000 } });
    expect((within(dialog).getByRole('button', { name: 'Voir où le prendre' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    ask(dialog, '800');
    expect(within(dialog).getByRole('heading', { name: /^Où prendre 800\s€$/ })).toBeTruthy();
    const list = within(dialog).getByRole('list', { name: 'Retraits proposés' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(list.textContent).toMatch(/Prendre 800\s€ sur le Livret A/);
    expect(list.textContent).toMatch(/Coût : environ 2\s€ d'intérêts perdus d'ici la fin de l'année\./);
    // La part des parents n'est pas proposée ; le PER et le compte courant non plus.
    const options = within(dialog)
      .getAllByRole('option')
      .map(o => o.textContent);
    expect(options).toEqual([
      expect.stringMatching(/^Livret A \(5\s000\s€ à vous\)$/),
      expect.stringMatching(/^LEP/),
      expect.stringMatching(/^Assurance vie/),
    ]);
    expect(dialog.textContent).toMatch(/Chaque montant sera viré sur Compte courant\./);
    expect(dialog.textContent).not.toMatch(/précaution passera/);
    expect(dialog.textContent).toMatch(
      /Il vous restera 4\s200\s€ sur le Livret A\. Votre épargne de précaution reste atteinte\./,
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    expect(props.onRecord).toHaveBeenCalledWith([{ accountId: 'la', amount: 800 }], '2026-11-04');
    expect(props.onClose).toHaveBeenCalled();
  });

  it('montants rapides : un toucher remplit le champ', () => {
    const { dialog } = setup();
    fireEvent.click(
      within(within(dialog).getByRole('group', { name: 'Montants rapides' })).getByRole('button', { name: /^500\s€$/ }),
    );
    expect((within(dialog).getByLabelText("Montant dont j'ai besoin") as HTMLInputElement).value).toBe('500');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Voir où le prendre' }));
    expect(within(dialog).getByRole('heading', { name: /^Où prendre 500\s€$/ })).toBeTruthy();
  });

  it('gros besoin : placements ensuite avec l’impôt, phrase de précaution, ce qui manque ; lignes modifiables', () => {
    const { props, dialog } = setup({ onRecord: vi.fn(() => 'Refusé') });
    ask(dialog, '11000');
    const items = within(within(dialog).getByRole('list', { name: 'Retraits proposés' })).getAllByRole('listitem');
    expect(items.map(i => i.querySelector('p')!.textContent)).toEqual([
      expect.stringMatching(/^Prendre 5\s000\s€ sur le Livret A$/),
      expect.stringMatching(/^Prendre 1\s000\s€ sur le LEP$/),
      expect.stringMatching(/^Prendre 4\s300\s€ sur l'Assurance vie$/),
    ]);
    expect(items[2].textContent).toMatch(/d'impôt et de prélèvements sociaux/);
    expect(dialog.textContent).toMatch(/il manque 700\s€/);
    expect(dialog.textContent).toMatch(/Votre épargne de précaution passera à 0\s€, sous son objectif de 6\s000\s€\./);
    // Ligne corrigée : trop haute, refusée ; puis retirée.
    fireEvent.change(within(dialog).getByLabelText('Montant de la ligne 2'), { target: { value: '1500' } });
    expect(dialog.textContent).toMatch(/Votre part sur ce compte est de 1\s000\s€\./);
    expect((within(dialog).getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(items[1]).getByRole('button', { name: 'Retirer cette ligne' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    expect(props.onRecord).toHaveBeenCalledWith(
      [
        { accountId: 'la', amount: 5000 },
        { accountId: 'av', amount: 4300 },
      ],
      '2026-11-04',
    );
    // Refus de la commande : écrit dans la feuille, qui reste ouverte.
    expect(within(dialog).getByRole('alert').textContent).toBe('Refusé');
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('besoin futur : le meilleur jour (le 16), le conseil des quinzaines, puis un retrait prévu', () => {
    const { props, dialog } = setup();
    ask(dialog, '2400', '2026-11-20');
    expect(dialog.textContent).toMatch(
      /Le meilleur jour : le 16 novembre\. Retiré ce jour-là plutôt qu'aujourd'hui, l'argent garde environ 2\s€ d'intérêts/,
    );
    expect(dialog.textContent).toMatch(
      /Pécule vous le rappellera sur l'Accueil le 16 novembre, pour votre besoin du 20 novembre\./,
    );
    fireEvent.change(within(dialog).getByLabelText('Compte de la ligne 1'), { target: { value: 'lep' } });
    fireEvent.change(within(dialog).getByLabelText('Montant de la ligne 1'), { target: { value: '500' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Autre compte' }));
    fireEvent.change(within(dialog).getByLabelText('Montant de la ligne 2'), { target: { value: '1900' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Prévoir le retrait' }));
    expect(props.onRecord).not.toHaveBeenCalled();
    expect(props.onPlan).toHaveBeenCalledWith({
      id: expect.any(String),
      date: '2026-11-16',
      needDate: '2026-11-20',
      lines: [
        { accountId: 'lep', amount: 500 },
        { accountId: 'la', amount: 1900 },
      ],
    });
  });

  it('dit pourquoi « Voir où le prendre » est inactif : montant, date effacée, date passée', () => {
    const { dialog } = setup();
    const why = () => {
      const button = within(dialog).getByRole('button', { name: 'Voir où le prendre' });
      return document.getElementById(button.getAttribute('aria-describedby') ?? '')?.textContent;
    };
    const day = (value: string) => fireEvent.change(within(dialog).getByLabelText('Pour le'), { target: { value } });
    expect(why()).toBe('Indiquez le montant dont vous avez besoin.');
    fireEvent.change(within(dialog).getByLabelText("Montant dont j'ai besoin"), { target: { value: '800' } });
    expect(why()).toBeUndefined();
    day('');
    expect(why()).toBe('Indiquez pour quand il vous faut cet argent.');
    day('2026-11-01');
    expect(why()).toMatch(/un jour à venir/);
  });

  it('date passée refusée, montant illisible signalé, retour à la saisie', () => {
    const { dialog } = setup();
    fireEvent.change(within(dialog).getByLabelText("Montant dont j'ai besoin"), { target: { value: 'abc' } });
    expect(dialog.textContent).toMatch(/Montant non reconnu/);
    fireEvent.change(within(dialog).getByLabelText("Montant dont j'ai besoin"), { target: { value: '100' } });
    fireEvent.change(within(dialog).getByLabelText('Pour le'), { target: { value: '2026-11-01' } });
    expect((within(dialog).getByRole('button', { name: 'Voir où le prendre' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.change(within(dialog).getByLabelText('Pour le'), { target: { value: '2026-11-04' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Voir où le prendre' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Retour' }));
    expect(within(dialog).getByLabelText("Montant dont j'ai besoin")).toBeTruthy();
  });

  it('revenir à l’étape 1 garde une ligne corrigée, sauf si le montant change', () => {
    const { dialog } = setup();
    ask(dialog, '800');
    const taken = () => must(within(dialog).getAllByRole<HTMLInputElement>('textbox')[0], 'montant de la ligne');
    fireEvent.change(taken(), { target: { value: '650' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Retour' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Voir où le prendre' }));
    expect(taken().value).toBe('650');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Retour' }));
    ask(dialog, '900');
    expect(taken().value).toBe('900');
  });

  it('sans compte courant : de simples retraits ; sans épargne : rien à proposer', () => {
    const { dialog } = setup({ accounts: accounts.filter(a => a.id !== 'cc') });
    ask(dialog, '100');
    expect(dialog.textContent).toMatch(/Pas de compte courant : chaque montant sera noté comme un retrait\./);
    cleanup();
    const again = setup({ accounts: [accounts[3]] });
    ask(again.dialog, '100');
    expect(again.dialog.textContent).toMatch(/rien à proposer/);
    expect(again.dialog.textContent).toMatch(/il manque 100\s€/);
  });

  it('en solo (plus de capital des parents) : aucune phrase sur les parents', () => {
    const solo = accounts.map(a => ({ ...a, parentalCapital: 0, totalAmount: a.ownedAmount }));
    const { dialog } = setup({ accounts: solo });
    expect(dialog.textContent).not.toMatch(/parents/);
    ask(dialog, '90000');
    expect(dialog.textContent).toMatch(/il manque/);
    expect(dialog.textContent).not.toMatch(/parents/);
    cleanup();
    expect(setup().dialog.textContent).toMatch(/La part de vos parents n'est jamais touchée/);
  });

  it('deux lignes sur le même compte (immédiat et prévu) : compte déjà pris exclu de la liste, dépassement cumulé bloqué sans montant négatif (AUDIT-BUG-16)', () => {
    const twoAccounts = [
      account('la', 'Livret A', AccountType.LIVRET_A, 1000, { interestRate: 1.7 }),
      account('ldds', 'LDDS', AccountType.LDDS, 1000, { interestRate: 1.7 }),
    ];
    for (const date of [undefined, '2026-12-15']) {
      const { props, dialog } = setup({ accounts: twoAccounts });
      ask(dialog, '1500', date);
      const select2 = within(dialog).getByLabelText('Compte de la ligne 2') as HTMLSelectElement;
      // Le compte déjà choisi sur la ligne 1 est exclu des options de la ligne 2.
      expect(within(select2).queryByRole('option', { name: /Livret A/ })).toBeNull();
      // Même si deux lignes ciblent le même compte, la somme par compte est contrôlée.
      select2.appendChild(new Option('Livret A', 'la'));
      fireEvent.change(select2, { target: { value: 'la' } });
      expect(dialog.textContent).toMatch(/Livret A : 1\s500\s€ demandés, 1\s000\s€ à vous\./);
      expect(dialog.textContent).not.toMatch(/-500|−500/);
      const submitBtn = within(dialog).getByRole('button', {
        name: date ? 'Prévoir le retrait' : 'Enregistrer',
      }) as HTMLButtonElement;
      expect(submitBtn.disabled).toBe(true);
      expect(props.onRecord).not.toHaveBeenCalled();
      expect(props.onPlan).not.toHaveBeenCalled();
      cleanup();
    }
  });
});

describe('NeedMoneySheet : préremplissage pour une envie (« Je l’achète »)', () => {
  it('sans préremplissage : champ vide, aucun rappel, comportement habituel', () => {
    const { dialog } = setup();
    expect((within(dialog).getByLabelText("Montant dont j'ai besoin") as HTMLInputElement).value).toBe('');
    expect(dialog.textContent).not.toMatch(/Pour votre envie/);
  });

  it('montant et nom préremplis, rappel de l’envie', () => {
    const { dialog } = setup({ prefill: { amount: 349.5, label: 'Aspirateur robot' } });
    expect((within(dialog).getByLabelText("Montant dont j'ai besoin") as HTMLInputElement).value).toBe('349,50');
    expect(dialog.textContent).toMatch(/Pour votre envie : Aspirateur robot\./);
    expect((within(dialog).getByRole('button', { name: 'Voir où le prendre' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Voir où le prendre' }));
    expect(within(dialog).getByRole('heading', { name: /^Où prendre 349,50\s€$/ })).toBeTruthy();
  });

  it('retrait enregistré : le rappel de fin est appelé, une fois, avant la fermeture', () => {
    const calls: string[] = [];
    const onDone = vi.fn(() => calls.push('fin'));
    const { props, dialog } = setup({
      prefill: { amount: 800, label: 'Vélo', onDone },
      onClose: vi.fn(() => calls.push('fermé')),
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Voir où le prendre' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    expect(props.onRecord).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(calls).toEqual(['fin', 'fermé']);
  });

  it('retrait prévu à une date future : le rappel de fin est aussi appelé', () => {
    const onDone = vi.fn();
    const { props, dialog } = setup({ prefill: { amount: 800, label: 'Vélo', onDone } });
    fireEvent.change(within(dialog).getByLabelText('Pour le'), { target: { value: '2026-12-20' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Voir où le prendre' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Prévoir le retrait' }));
    expect(props.onPlan).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('abandon (Annuler, Fermer) ou refus de l’enregistrement : le rappel de fin n’est pas appelé', () => {
    const onDone = vi.fn();
    const { props, dialog } = setup({
      prefill: { amount: 800, label: 'Vélo', onDone },
      onRecord: vi.fn(() => 'Refusé'),
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Voir où le prendre' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    expect(within(dialog).getByRole('alert').textContent).toBe('Refusé');
    expect(props.onClose).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Retour' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
  });
});
