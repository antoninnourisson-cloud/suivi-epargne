// @vitest-environment jsdom
// « Actualiser les soldes » : un solde qui n'a pas bougé se confirme tel quel (« Inchangé »),
// ce qui éteint le rappel « Solde à vérifier » sans créer de mouvement.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { useState } from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { setDiscreetAmounts } from '../lib/format';
import { AccountUpdate } from './AccountUpdate';
import { ToastContainer, ToastContext, useToasts } from './Toast';
import { useAccountActions } from '../app/useAccountActions';
import { AccountType, type AppDoc, type SavingsAccount } from '../types';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { localTodayISO } from '../lib/dates';
import { updateBalances, type BalanceUpdate, type CommandPatch } from '../lib/commands';
import { applyPatch } from '../lib/commands/testHelpers';

afterEach(() => {
  cleanup();
  try {
    sessionStorage.clear();
  } catch {
    /* ignoré */
  }
});

const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const lep: SavingsAccount = {
  id: 'lep',
  name: 'LEP',
  institution: 'Banque',
  type: AccountType.LEP,
  totalAmount: 5000,
  ownedAmount: 5000,
  parentalCapital: 0,
  movements: [],
  balanceCheckedAt: daysAgo(122),
};
const ldds: SavingsAccount = {
  id: 'ldds',
  name: 'LDDS',
  institution: 'Banque',
  type: AccountType.LDDS,
  totalAmount: 3000,
  ownedAmount: 3000,
  parentalCapital: 0,
  movements: [],
  balanceCheckedAt: daysAgo(10),
};

const makeOnSave =
  (getAccounts: () => SavingsAccount[], onCommit: (p: CommandPatch) => void) =>
  (updates: BalanceUpdate[]): string | null => {
    const r = updateBalances({ accounts: getAccounts() }, { updates });
    if (!r.ok) return r.error;
    onCommit(r.next);
    return null;
  };

const setup = (accounts: SavingsAccount[]) => {
  const onCommit = vi.fn<(p: CommandPatch) => void>();
  render(
    <AccountUpdate
      accounts={accounts}
      fiscalConfig={DEFAULT_FISCAL_CONFIG}
      onSave={makeOnSave(() => accounts, onCommit)}
    />,
  );
  return { onCommit };
};
const row = (name: RegExp) => screen.getByRole('button', { name }).closest('li')!;

describe('Actualiser : « Inchangé »', () => {
  it('chaque ligne dit depuis quand le solde est vérifié ; « Inchangé » d’office pour un solde à revérifier', () => {
    setup([lep, ldds]);
    expect(within(row(/^LEP/)).getByText('Solde vérifié il y a 4 mois').className).toMatch(/text-attention/);
    expect(within(row(/^LDDS/)).getByText('Solde vérifié il y a 10 jours')).toBeTruthy();
    expect(screen.getByLabelText('Solde de LEP inchangé')).toBeTruthy();
    // Solde récent : proposé seulement sur la ligne dépliée.
    expect(screen.queryByLabelText('Solde de LDDS inchangé')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^LDDS/ }));
    expect(screen.getByLabelText('Solde de LDDS inchangé')).toBeTruthy();
  });

  it('« Tout enregistrer » marche avec seulement des soldes confirmés : constat daté du jour, aucun mouvement', () => {
    const { onCommit } = setup([lep, ldds]);
    const save = screen.getByRole('button', { name: /Tout enregistrer/ }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    const chip = screen.getByRole('button', { name: 'Solde de LEP inchangé' });
    fireEvent.click(chip);
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('1 solde confirmé')).toBeTruthy();
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    expect(onCommit).toHaveBeenCalledTimes(1);
    const next = applyPatch({ accounts: [lep, ldds] }, onCommit.mock.calls[0][0]);
    expect(next.accounts[0]).toMatchObject({ balanceCheckedAt: localTodayISO(), ownedAmount: 5000, movements: [] });
    expect(next.accounts[1]).toEqual(ldds);
  });

  it('« Inchangé » retiré ou saisie d’un nouveau solde : plus de confirmation seule', () => {
    setup([lep]);
    const chip = screen.getByRole('button', { name: 'Solde de LEP inchangé' });
    fireEvent.click(chip);
    fireEvent.click(chip);
    expect(screen.queryByText('1 solde confirmé')).toBeNull();
    fireEvent.click(chip);
    // Un seul compte : la ligne est déjà dépliée.
    fireEvent.change(screen.getByLabelText('Votre part sur LEP'), { target: { value: '5100' } });
    expect(screen.queryByRole('button', { name: 'Solde de LEP inchangé' })).toBeNull();
    expect(screen.getByText('1 compte modifié')).toBeTruthy();
  });
});

describe('Actualiser : comptes synchronisés pendant « Vraiment ? »', () => {
  const onCommit = vi.fn<(p: CommandPatch) => void>();
  let currentAccounts: SavingsAccount[] = [lep, ldds];
  const props = { fiscalConfig: DEFAULT_FISCAL_CONFIG, onSave: makeOnSave(() => currentAccounts, onCommit) };
  const withDeposit = (a: SavingsAccount, amount: number): SavingsAccount => ({
    ...a,
    totalAmount: a.totalAmount + amount,
    ownedAmount: a.ownedAmount + amount,
    movements: [...a.movements, { id: `s${amount}`, date: daysAgo(1), amount, label: 'Virement', type: 'IN' }],
  });
  const ask = () => {
    onCommit.mockClear();
    currentAccounts = [lep, ldds];
    const view = render(<AccountUpdate accounts={currentAccounts} {...props} />);
    fireEvent.click(screen.getByRole('button', { name: /^LEP/ }));
    fireEvent.change(screen.getByLabelText('Votre part sur LEP'), { target: { value: '50000' } });
    fireEvent.click(screen.getByRole('button', { name: /Tout enregistrer/ }));
    return view;
  };

  it("un versement arrivé sur un autre compte n'est pas effacé par « Oui »", () => {
    const view = ask();
    const other = withDeposit(ldds, 200);
    currentAccounts = [lep, other];
    view.rerender(<AccountUpdate accounts={currentAccounts} {...props} />);
    fireEvent.click(screen.getByRole('button', { name: "Oui, c'est juste" }));
    const next = applyPatch({ accounts: [lep, other] }, onCommit.mock.calls[0][0]);
    expect(next.accounts[0].ownedAmount).toBe(50000);
    expect(next.accounts[1]).toEqual(other);
  });

  it("le compte en question a changé : rien ne part, l'écran demande de relire", () => {
    const view = ask();
    currentAccounts = [withDeposit(lep, 200), ldds];
    view.rerender(<AccountUpdate accounts={currentAccounts} {...props} />);
    fireEvent.click(screen.getByRole('button', { name: "Oui, c'est juste" }));
    expect(onCommit).not.toHaveBeenCalled();
    expect(
      screen.getByText('Vos comptes ont changé pendant la question. Relisez, puis enregistrez de nouveau.'),
    ).toBeTruthy();
  });
});

describe('Actualiser : ordre, « Tout est inchangé » et fautes de frappe', () => {
  const pea: SavingsAccount = {
    id: 'pea',
    name: 'PEA',
    institution: 'Banque',
    type: AccountType.PEA,
    totalAmount: 900,
    ownedAmount: 900,
    parentalCapital: 0,
    movements: [],
    balanceCheckedAt: daysAgo(40),
  };
  const empty: SavingsAccount = {
    ...ldds,
    id: 'vide',
    name: 'Livret A',
    totalAmount: 0,
    ownedAmount: 0,
    balanceCheckedAt: undefined,
  };

  it('le solde vérifié il y a le plus longtemps en premier, un compte vide en dernier ; l’ordre ne bouge pas ensuite', () => {
    setup([empty, ldds, pea, lep]);
    const names = () =>
      screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent!.match(/^(LEP|PEA|LDDS|Livret A)/)![0]);
    expect(names()).toEqual(['LEP', 'PEA', 'LDDS', 'Livret A']);
    fireEvent.click(screen.getByRole('button', { name: 'Solde de LEP inchangé' }));
    expect(names()).toEqual(['LEP', 'PEA', 'LDDS', 'Livret A']);
  });

  it('un seul bouton confirme les livrets ; un placement, qui bouge tout seul, reste à regarder', () => {
    const { onCommit } = setup([empty, ldds, pea, lep]);
    fireEvent.click(screen.getByRole('button', { name: 'Tout est inchangé' }));
    expect(screen.getByText('2 soldes confirmés')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /est inchangé$/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Tout enregistrer/ }));
    const next = applyPatch({ accounts: [empty, ldds, pea, lep] }, onCommit.mock.calls[0][0]);
    expect(next.accounts.map(a => a.balanceCheckedAt)).toEqual([
      undefined,
      localTodayISO(),
      daysAgo(40),
      localTodayISO(),
    ]);
  });

  it('après une saisie : « Le reste est inchangé » ne touche pas au compte modifié', () => {
    setup([ldds, lep, { ...ldds, id: 'la', name: 'Livret A' }]);
    fireEvent.click(screen.getByRole('button', { name: /^LDDS/ }));
    fireEvent.change(screen.getByLabelText('Votre part sur LDDS'), { target: { value: '3200' } });
    fireEvent.click(screen.getByRole('button', { name: 'Le reste est inchangé' }));
    expect(screen.getByText('1 compte modifié · 2 soldes confirmés')).toBeTruthy();
  });

  it('montants masqués : la question montre les siens, sinon on ne peut pas y répondre', () => {
    setup([ldds, lep]);
    fireEvent.click(screen.getByRole('button', { name: /^LDDS/ }));
    fireEvent.change(screen.getByLabelText('Votre part sur LDDS'), { target: { value: '30000' } });
    setDiscreetAmounts(true);
    try {
      fireEvent.click(screen.getByRole('button', { name: /Tout enregistrer/ }));
      expect(screen.getByRole('dialog', { name: /^Vraiment 30\s000\s€ \?$/ }).textContent).toMatch(
        /Il y avait 3\s000\s€/,
      );
    } finally {
      setDiscreetAmounts(false);
    }
  });

  it('un zéro de trop : « Vraiment 30 000 € ? », « Corriger » n’enregistre rien, « Oui » enregistre', () => {
    const { onCommit } = setup([ldds, lep]);
    fireEvent.click(screen.getByRole('button', { name: /^LDDS/ }));
    fireEvent.change(screen.getByLabelText('Votre part sur LDDS'), { target: { value: '30000' } });
    const save = () => fireEvent.click(screen.getByRole('button', { name: /Tout enregistrer/ }));
    save();
    const dialog = screen.getByRole('dialog', { name: /^Vraiment 30\s000\s€ \?$/ });
    expect(dialog.textContent).toMatch(/LDDS : 30\s000\s€\. Il y avait 3\s000\s€ \(vérifié il y a 10 jours\)\./);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Corriger' }));
    expect(onCommit).not.toHaveBeenCalled();
    save();
    fireEvent.click(screen.getByRole('button', { name: "Oui, c'est juste" }));
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it('un compte ramené à 0 € : la question est posée ; un champ vidé est refusé, jamais lu comme 0 €', () => {
    const { onCommit } = setup([ldds, lep]);
    fireEvent.click(screen.getByRole('button', { name: /^LDDS/ }));
    fireEvent.change(screen.getByLabelText('Votre part sur LDDS'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /Tout enregistrer/ }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getAllByText(/Montant non reconnu/).length).toBeGreaterThan(0);
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Votre part sur LDDS'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: /Tout enregistrer/ }));
    expect(screen.getByRole('dialog', { name: /^Vraiment 0\s€ \?$/ })).toBeTruthy();
    expect(onCommit).not.toHaveBeenCalled();
  });
});

describe('Actualiser : « Annuler » après avoir quitté l’écran (AUDIT-DATA-02)', () => {
  it('annuler une actualisation après un dépôt fait sur un autre écran conserve ce dépôt', () => {
    let latest: SavingsAccount[] = [lep, ldds];
    const Harness = () => {
      const [accounts, setAccounts] = useState<SavingsAccount[]>([lep, ldds]);
      const [onUpdateScreen, setOnUpdateScreen] = useState(true);
      const { toasts, addToast, dismiss } = useToasts();
      latest = accounts;
      const doc = {
        accounts,
        expenses: [],
        history: [],
        expensesHistory: [],
        subscriptions: [],
        donations: [],
        payslips: [],
        fiscalConfig: DEFAULT_FISCAL_CONFIG,
        config: { grossAnnual: 30000, leisureBudget: 200, projectSavings: 0, taxRateManual: 0, extraMonthlyIncome: 0 },
      } as unknown as AppDoc;
      const actions = useAccountActions(
        doc,
        {
          setAccounts: next => setAccounts(prev => (typeof next === 'function' ? next(prev) : next)),
          setClosedAccounts: () => {},
          setPays: () => {},
          setParentalRestitution: () => {},
          setActivePayslipId: () => {},
          setFiscalConfig: () => {},
          patchConfig: () => {},
          exportData: () => {},
        },
        addToast,
        { open: () => {}, confirm: () => {} },
      );
      return (
        <ToastContext.Provider value={addToast}>
          {onUpdateScreen ? (
            <AccountUpdate accounts={accounts} fiscalConfig={DEFAULT_FISCAL_CONFIG} onSave={actions.updateBalances} />
          ) : (
            <button type="button" onClick={() => actions.quickAdd('ldds', 200, 'IN', 'Épargne', localTodayISO())}>
              Ajouter 200
            </button>
          )}
          <button type="button" onClick={() => setOnUpdateScreen(false)}>
            Quitter Actualiser
          </button>
          <ToastContainer toasts={toasts} onDismiss={dismiss} />
        </ToastContext.Provider>
      );
    };

    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: /^LEP/ }));
    fireEvent.change(screen.getByLabelText('Votre part sur LEP'), { target: { value: '5100' } });
    fireEvent.click(screen.getByRole('button', { name: /Tout enregistrer/ }));
    expect(latest.find(a => a.id === 'lep')!.ownedAmount).toBe(5100);

    // L'utilisateur quitte Actualiser, ajoute 200 € sur le LDDS, puis annule l'actualisation du LEP.
    fireEvent.click(screen.getByRole('button', { name: 'Quitter Actualiser' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter 200' }));
    expect(latest.find(a => a.id === 'ldds')!.ownedAmount).toBe(3200);

    const lepToast = screen.getByText('LEP actualisé').closest('div')!;
    fireEvent.click(within(lepToast).getByRole('button', { name: 'Annuler' }));
    expect(latest.find(a => a.id === 'lep')!.ownedAmount).toBe(5000);
    expect(latest.find(a => a.id === 'ldds')!.ownedAmount).toBe(3200);
    expect(latest.find(a => a.id === 'ldds')!.movements).toHaveLength(1);
  });

  it('aucun composant ni service hors de useAccountActions et src/lib/commands n’appelle .undo(', () => {
    const srcDir = resolve(process.cwd(), 'src') + sep;
    const offenders = readdirSync(srcDir, { recursive: true })
      .map(f => String(f).split(sep).join('/'))
      .filter(
        f =>
          /\.tsx?$/.test(f) &&
          !/\.test\.tsx?$/.test(f) &&
          !f.endsWith('TestHelpers.ts') &&
          !f.startsWith('lib/commands/') &&
          f !== 'app/useAccountActions.ts',
      )
      .filter(f => /\.undo\(/.test(readFileSync(srcDir + f, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('« Total banque » : taper 10 500 puis 2 000 bloque l’enregistrement en nommant le compte, et « 12.500 » affiche l’ambiguïté (AUDIT-BUG-24)', () => {
    const onSave = vi.fn(() => null);
    const shared: SavingsAccount = {
      id: 'la',
      name: 'Livret A',
      institution: 'B',
      type: AccountType.LIVRET_A,
      totalAmount: 10000,
      ownedAmount: 7000,
      parentalCapital: 3000,
      movements: [],
      balanceCheckedAt: '2026-10-10',
    };
    render(<AccountUpdate accounts={[shared]} fiscalConfig={DEFAULT_FISCAL_CONFIG} onSave={onSave} />);
    fireEvent.click(screen.getByRole('button', { name: 'Total banque' }));
    const bankInput = screen.getByLabelText('Total affiché par la banque pour Livret A');
    fireEvent.change(bankInput, { target: { value: '12.500' } });
    expect(screen.getByRole('alert').textContent).toMatch(/« 12\.500 » est ambigu/);

    fireEvent.change(bankInput, { target: { value: '10500' } });
    fireEvent.change(bankInput, { target: { value: '2000' } });
    fireEvent.click(screen.getAllByRole('button', { name: /Tout enregistrer|Enregistrer/ })[0]);
    expect(onSave).not.toHaveBeenCalled();
    expect(
      screen.getAllByRole('alert').some(a => /Livret A.*inférieur à la part de vos parents/.test(a.textContent ?? '')),
    ).toBe(true);
  });
});
