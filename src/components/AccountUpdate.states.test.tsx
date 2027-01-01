// @vitest-environment jsdom
// « Actualiser les soldes », état par état : vide, attente, refus, ajustement, extrêmes, et « Annuler » écran quitté.
import { useState, type ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AccountUpdate } from './AccountUpdate';
import type { ToastItem } from './Toast';
import { useAccountActions } from '../app/useAccountActions';
import { LastSaveContext } from '../hooks/useSaveFeedback';
import type { LastSave } from '../hooks/portfolio/syncContext';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { formatEUR } from '../lib/format';
import { must } from '../lib/must';
import type { BalanceUpdate } from '../lib/commands';
import { makeAccount, makeDoc } from '../test/factories';
import { AccountType, type AppDoc, type SavingsAccount } from '../types';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 10, 10) });
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const flat = (s: string | null) => (s ?? '').replace(/\s/g, ' ');
const euros = (n: number) => flat(formatEUR(n, 2));
const lep = makeAccount({ id: 'lep', name: 'LEP', type: AccountType.LEP, ownedAmount: 5000 });
const ldds = makeAccount({ id: 'ldds', name: 'LDDS', type: AccountType.LDDS, ownedAmount: 3000 });
const shared = makeAccount({ id: 'la', name: 'Livret A', ownedAmount: 7000, parentalCapital: 3000 });

/** Document complet tel que l'app le reçoit après chargement. */
const appDoc = (): AppDoc => {
  const d = makeDoc();
  return {
    ...d,
    expensesHistory: must(d.expensesHistory, 'historique des dépenses'),
    fiscalConfig: DEFAULT_FISCAL_CONFIG,
    workBenefits: must(d.workBenefits, 'avantages'),
    payslips: [],
    recurringMovements: [],
    subscriptions: [],
    donations: [],
    pays: [],
  };
};

type Props = ComponentProps<typeof AccountUpdate>;
const mount = (accounts: SavingsAccount[], over: Partial<Props> = {}) => {
  const onSave = vi.fn<(updates: BalanceUpdate[]) => string | null>(() => null);
  const view = render(
    <AccountUpdate accounts={accounts} fiscalConfig={DEFAULT_FISCAL_CONFIG} onSave={onSave} {...over} />,
  );
  return { onSave, view };
};
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const saveAll = () => screen.getByRole<HTMLButtonElement>('button', { name: /Tout enregistrer/ });
const page = () => flat(document.body.textContent);

describe('Actualiser : vide', () => {
  it('aucun compte : une action pour en ajouter un, pas d’enregistrement', () => {
    const onAddAccount = vi.fn();
    mount([], { onAddAccount });
    expect(screen.getByText("Ajoutez d'abord un compte")).toBeTruthy();
    press('Ajouter un compte');
    expect(onAddAccount).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: /enregistrer/i })).toBeNull();
  });
});

describe('Actualiser : nominal', () => {
  it('rien de saisi : « Tout enregistrer » est inactif et dit pourquoi', () => {
    mount([lep]);
    expect(saveAll().disabled).toBe(true);
    expect(document.getElementById(saveAll().getAttribute('aria-describedby') ?? '')?.textContent).toBe(
      'Aucun solde modifié ni confirmé',
    );
  });

  it('une saisie transmet le compte, sa part au centime et la date du jour ; lui seul', () => {
    const { onSave } = mount([lep, ldds]);
    press(/^LEP/);
    type('Votre part sur LEP', '5 100,55');
    press(/^Enregistrer$/);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0]?.[0]).toEqual([
      expect.objectContaining({ accountId: 'lep', owned: 5100.55, parental: 0, date: '2027-01-10' }),
    ]);
  });

  it('« Abandonner » revient aux soldes enregistrés et n’enregistre rien', () => {
    const { onSave } = mount([lep]);
    type('Votre part sur LEP', '9999');
    press('Abandonner');
    expect(screen.getByLabelText<HTMLInputElement>('Votre part sur LEP').value).toMatch(/^5\s?000$/);
    expect(saveAll().disabled).toBe(true);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('« Abandonner » retire aussi les soldes confirmés « Inchangé »', () => {
    const { onSave } = mount([lep, ldds]);
    const chip = () => screen.getByRole('button', { name: 'Solde de LEP inchangé' });
    fireEvent.click(chip());
    press('Abandonner');
    expect(chip().getAttribute('aria-pressed')).toBe('false');
    expect(saveAll().disabled).toBe(true);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('écran quitté avant d’enregistrer : la saisie est retrouvée et signalée', () => {
    const first = mount([lep, ldds]);
    press(/^LEP/);
    type('Votre part sur LEP', '5100');
    first.view.unmount();
    mount([lep, ldds]);
    expect(screen.getByLabelText<HTMLInputElement>('Votre part sur LEP').value).toBe('5100');
    expect(page()).toContain('1 compte modifié (saisie restaurée)');
  });

  it('les actions annexes n’apparaissent que si elles existent, et appellent la bonne fonction', () => {
    const onReadStatement = vi.fn();
    const onRateChanged = vi.fn();
    const { view } = mount([lep]);
    expect(screen.queryByRole('button', { name: 'Lire un relevé' })).toBeNull();
    view.rerender(
      <AccountUpdate
        accounts={[lep]}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        onSave={() => null}
        onReadStatement={onReadStatement}
        onRateChanged={onRateChanged}
      />,
    );
    press('Lire un relevé');
    press('Un taux a changé ?');
    expect(onReadStatement).toHaveBeenCalledTimes(1);
    expect(onRateChanged).toHaveBeenCalledTimes(1);
  });
});

describe('Actualiser : attente et erreur', () => {
  it('attente puis « Enregistré sur Drive » : seulement après une écriture confirmée et complète', () => {
    const screenWith = (lastSave: LastSave | null) => (
      <LastSaveContext.Provider value={lastSave}>
        <AccountUpdate accounts={[lep]} fiscalConfig={DEFAULT_FISCAL_CONFIG} onSave={() => null} />
      </LastSaveContext.Provider>
    );
    const view = render(screenWith(null));
    type('Votre part sur LEP', '5100');
    press(/^Enregistrer$/);
    // En haut de l'écran et dans la barre du bas.
    const busy = must(
      screen.getAllByRole<HTMLButtonElement>('button', { name: 'Enregistrement…' })[0],
      'bouton en attente',
    );
    expect(busy.getAttribute('aria-busy')).toBe('true');
    expect(busy.disabled).toBe(true);
    view.rerender(screenWith({ at: new Date(), complete: false, quiet: false }));
    expect(screen.queryByText('Enregistré sur Drive')).toBeNull();
    view.rerender(screenWith({ at: new Date(), complete: true, quiet: false }));
    expect(screen.getByRole('status').textContent).toContain('Enregistré sur Drive');
  });

  it('refus à l’enregistrement : la phrase s’affiche et la saisie reste', () => {
    mount([lep], { onSave: () => 'LEP : refus inventé.' });
    type('Votre part sur LEP', '5100');
    press(/^Enregistrer$/);
    expect(screen.getByRole('alert').textContent).toBe('LEP : refus inventé.');
    expect(screen.getByLabelText<HTMLInputElement>('Votre part sur LEP').value).toBe('5100');
  });

  it('saisie illisible : refus qui nomme le compte, rien n’est transmis', () => {
    const { onSave } = mount([lep, ldds]);
    press(/^LDDS/);
    type('Votre part sur LDDS', 'douze');
    press(/^Enregistrer$/);
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getAllByRole('alert').some(a => /^LDDS : .*Montant non reconnu/.test(a.textContent ?? ''))).toBe(
      true,
    );
  });
});

describe('Actualiser : « Ajuster »', () => {
  const amount = "Montant de l'ajustement sur LEP";
  const apply = () => press("Appliquer l'ajustement sur LEP");
  const open = () => {
    mount([lep]);
    press('Ajuster');
  };

  it('montant vide, nul ou illisible : une phrase, et le solde ne bouge pas', () => {
    open();
    for (const value of ['', '0', 'abc']) {
      type(amount, value);
      apply();
      expect(screen.getByRole('alert').textContent).toMatch(/supérieur à 0|non reconnu/i);
      expect(saveAll().disabled).toBe(true);
    }
  });

  it('les ajouts se cumulent sur la saisie, au centime', () => {
    open();
    for (const value of ['0,10', '0,20']) {
      type(amount, value);
      apply();
    }
    expect(page()).toContain(`Nouveau total${euros(5000.3)}`);
  });

  it('retirer plus que votre part : refusé, jamais un solde négatif', () => {
    open();
    press('− Retirer');
    type(amount, '6000');
    apply();
    expect(flat(screen.getByRole('alert').textContent)).toContain(
      `Impossible : votre part deviendrait négative (${flat(formatEUR(-1000))}).`,
    );
    expect(saveAll().disabled).toBe(true);
  });

  it('total banque : votre part est le total moins celle des parents, qui ne bouge pas', () => {
    const { onSave } = mount([shared]);
    press('Total banque');
    type('Total affiché par la banque pour Livret A', '10 500');
    press(/^Enregistrer$/);
    expect(onSave.mock.calls[0]?.[0]).toEqual([expect.objectContaining({ owned: 7500, parental: 3000 })]);
  });
});

describe('Actualiser : extrêmes', () => {
  it('nom de 150 caractères et montant à sept chiffres : entiers, et la question de vérification posée', () => {
    const name = `Livret ${'très '.repeat(28)}long`;
    const { onSave } = mount([{ ...lep, name, ownedAmount: 1_234_567.89, totalAmount: 1_234_567.89 }]);
    expect(screen.getByRole('heading', { level: 3 }).textContent).toContain(name);
    expect(page()).toContain(euros(1_234_567.89));
    type(`Votre part sur ${name}`, '-50');
    press(/^Enregistrer$/);
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(0);
  });
});

describe('Actualiser : « Annuler » une fois l’écran quitté', () => {
  const setup = () => {
    const toasts: Omit<ToastItem, 'id'>[] = [];
    const store: { accounts: SavingsAccount[]; actions?: ReturnType<typeof useAccountActions> } = {
      accounts: [lep, ldds],
    };
    const Harness = () => {
      const [accounts, setAccounts] = useState([lep, ldds]);
      const [open, setOpen] = useState(true);
      store.accounts = accounts;
      store.actions = useAccountActions(
        { ...appDoc(), accounts },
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
        toast => {
          toasts.push(toast);
          return String(toasts.length);
        },
        { open: () => {}, confirm: () => {} },
      );
      return (
        <>
          <button type="button" onClick={() => setOpen(false)}>
            Quitter
          </button>
          {open && (
            <AccountUpdate
              accounts={accounts}
              fiscalConfig={DEFAULT_FISCAL_CONFIG}
              onSave={store.actions.updateBalances}
            />
          )}
        </>
      );
    };
    render(<Harness />);
    press(/^LEP/);
    type('Votre part sur LEP', '5100');
    press(/^Enregistrer$/);
    press('Quitter');
    const account = (id: string) =>
      must(
        store.accounts.find(a => a.id === id),
        id,
      );
    const undo = () => act(() => must(toasts[0]?.action, 'action « Annuler » du message').onClick());
    return { toasts, store, account, undo };
  };

  it('l’action du message rétablit le solde et ses mouvements, sans rien faire planter', () => {
    const { toasts, account, undo } = setup();
    expect(toasts.map(t => [t.message, t.action?.label])).toEqual([['LEP actualisé', 'Annuler']]);
    expect(account('lep').ownedAmount).toBe(5100);
    expect(screen.queryByRole('heading', { name: 'Actualiser les soldes' })).toBeNull();
    undo();
    expect(account('lep')).toMatchObject({ ownedAmount: 5000, totalAmount: 5000, movements: [] });
    expect(account('ldds')).toEqual(ldds);
    expect(toasts).toHaveLength(1);
  });

  it('un versement fait entre-temps sur le même compte reste : « Annuler » ne défait que l’actualisation', () => {
    const { toasts, store, account, undo } = setup();
    act(() => {
      must(store.actions, 'actions').quickAdd('lep', 200, 'IN', 'Épargne', '2027-01-10');
    });
    expect(account('lep').ownedAmount).toBe(5300);
    undo();
    expect(account('lep')).toMatchObject({ ownedAmount: 5200, totalAmount: 5200 });
    expect(account('lep').movements.map(m => m.label)).toEqual(['Épargne']);
    expect(toasts.some(t => t.kind === 'error')).toBe(false);
  });
});
