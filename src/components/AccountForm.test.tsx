// @vitest-environment jsdom
// Fiche d'un compte : « Compte détenu à l'étranger ? » (déclaration 3916 / 3916-bis), et
// conservation des champs que le formulaire n'édite pas.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import fc from 'fast-check';
import { AccountForm } from './AccountForm';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { AccountType, type SavingsAccount } from '../types';
import { buildTaxReturnChecklist } from '../lib/taxReturn';

afterEach(cleanup);

const existing = (over: Partial<SavingsAccount>): SavingsAccount => ({
  id: 'a1',
  name: 'Compte',
  type: AccountType.COMPTE_COURANT,
  institution: 'Banque',
  totalAmount: 100,
  ownedAmount: 100,
  parentalCapital: 0,
  movements: [],
  ...over,
});

const submit = (initialData?: SavingsAccount) => {
  const onSave = vi.fn();
  render(<AccountForm onSave={onSave} initialData={initialData} fiscalConfig={DEFAULT_FISCAL_CONFIG} />);
  const group = screen.getByRole('group', { name: "Compte détenu à l'étranger" });
  return {
    onSave,
    yes: within(group).getByRole('button', { name: 'Oui' }),
    no: within(group).getByRole('button', { name: 'Non' }),
    save: () => fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' })),
    saved: (): SavingsAccount => onSave.mock.calls[0][0],
  };
};

describe("AccountForm : la part des parents ne sert jamais de variable d'ajustement", () => {
  const open = (initialData: SavingsAccount, showParental = true) => {
    const onSave = vi.fn();
    render(
      <AccountForm
        onSave={onSave}
        initialData={initialData}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        showParental={showParental}
      />,
    );
    const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
    return {
      field,
      type: (label: string, value: string) => fireEvent.change(field(label), { target: { value } }),
      saved: (): SavingsAccount => {
        fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
        const confirm = screen.queryByRole('button', { name: "Oui, c'est juste" });
        if (confirm) fireEvent.click(confirm);
        return onSave.mock.calls.at(-1)![0];
      },
      onSave,
    };
  };
  const livret = (owned: number, parental: number) =>
    existing({
      type: AccountType.LIVRET_A,
      ownedAmount: owned,
      parentalCapital: parental,
      totalAmount: owned + parental,
    });

  it('en solo : un seul champ « Solde », et rien ne redevient aux parents', () => {
    const f = open(livret(1000, 0), false);
    expect(screen.queryByLabelText('Votre part')).toBeNull();
    expect(screen.queryByLabelText('Solde total')).toBeNull();
    f.type('Solde', '900');
    expect(f.saved()).toMatchObject({ totalAmount: 900, ownedAmount: 900, parentalCapital: 0 });
  });

  it('faute de frappe sur « Votre part », puis correction : le total suit, leur part ne bouge pas', () => {
    const f = open(livret(700, 300));
    f.type('Votre part', '7000');
    f.type('Votre part', '700');
    expect(f.saved()).toMatchObject({ totalAmount: 1000, ownedAmount: 700, parentalCapital: 300 });
  });

  it("total inférieur à la part des parents : entrer puis sortir de « Votre part » sans rien taper n'efface pas l'alerte", () => {
    const f = open(livret(7500, 2500));
    fireEvent.focus(f.field('Solde total'));
    f.type('Solde total', '1000');
    fireEvent.blur(f.field('Solde total'));
    expect(screen.getByRole('alert').textContent).toMatch(/votre part serait négative/);
    fireEvent.focus(f.field('Votre part'));
    fireEvent.blur(f.field('Votre part'));
    expect(f.field('Solde total').value.replace(/\s/g, ' ')).toBe('1 000');
    expect(screen.getByRole('alert').textContent).toMatch(/votre part serait négative/);
    expect((screen.getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('aucune saisie dans « Votre part » ou « Solde total » ne change la part des parents ; le total reste la somme', () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.constantFrom('Votre part', 'Solde total'), fc.integer({ min: 30000, max: 9_000_000 })), {
          minLength: 1,
          maxLength: 4,
        }),
        edits => {
          const f = open(livret(700, 300));
          for (const [label, cents] of edits) f.type(label, (cents / 100).toFixed(2).replace('.', ','));
          const a = f.saved();
          cleanup();
          expect(a.parentalCapital).toBe(300);
          expect(Math.round(a.totalAmount * 100)).toBe(Math.round(a.ownedAmount * 100) + 30000);
        },
      ),
      { numRuns: 20 },
    );
  });
});

describe('AccountForm : compte détenu à l’étranger', () => {
  it('un nouveau compte crypto part sur « Oui », affiché et enregistré', () => {
    const f = submit();
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: AccountType.CRYPTO } });
    fireEvent.change(screen.getByLabelText(/^Banque/), { target: { value: 'Binance' } });
    expect(f.yes.getAttribute('aria-pressed')).toBe('true');
    f.save();
    expect(f.saved().heldAbroad).toBe(true);
  });

  it('compte laissé sans nom : le nom affiché du type, pas la valeur du fichier (AUDIT-UI-21)', () => {
    const f = submit();
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: AccountType.COMPTE_COURANT } });
    fireEvent.change(screen.getByLabelText(/^Banque/), { target: { value: 'BP' } });
    f.save();
    expect(f.saved().name).toBe('Compte courant - BP');
  });

  it('sans réponse, rien n’est enregistré : un compte Revolut reste « à vérifier » dans l’aide', () => {
    // Nouveau compte : ni Oui ni Non.
    const f = submit();
    fireEvent.click(screen.getByRole('button', { name: 'Compte courant' }));
    fireEvent.change(screen.getByLabelText(/^Banque/), { target: { value: 'Revolut' } });
    expect(f.yes.getAttribute('aria-pressed')).toBe('false');
    expect(f.no.getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByText(/Pas encore précisé/)).not.toBeNull();
    f.save();
    const created = f.saved();
    expect(created.heldAbroad).toBeUndefined();
    const lines = buildTaxReturnChecklist(
      { accounts: [created], payslips: [], donations: [] },
      new Date().getFullYear(),
    );
    expect(lines.some(l => l.id === `abroad-check-${created.id}`)).toBe(true);
    cleanup();

    // Compte existant modifié sans toucher à la question : toujours non précisé.
    const g = submit(existing({ institution: 'Revolut', name: 'Revolut' }));
    g.save();
    expect(g.saved().heldAbroad).toBeUndefined();
    cleanup();

    // Un compte crypto existant non précisé n'est pas pré-rempli.
    const h = submit(existing({ type: AccountType.CRYPTO, institution: 'Kraken' }));
    expect(h.yes.getAttribute('aria-pressed')).toBe('false');
    h.save();
    expect(h.saved().heldAbroad).toBeUndefined();
  });

  it('une réponse donnée est enregistrée, et une réponse déjà donnée est gardée', () => {
    const f = submit(existing({ institution: 'N26' }));
    fireEvent.click(f.no);
    f.save();
    expect(f.saved().heldAbroad).toBe(false);
    cleanup();
    const g = submit(existing({ institution: 'N26' }));
    fireEvent.click(g.yes);
    g.save();
    expect(g.saved().heldAbroad).toBe(true);
    cleanup();
    const h = submit(existing({ institution: 'N26', heldAbroad: false }));
    expect(h.no.getAttribute('aria-pressed')).toBe('true');
    h.save();
    expect(h.saved().heldAbroad).toBe(false);
  });

  it('garde les champs que le formulaire ne montre pas', () => {
    const { onSave, save } = submit(existing({ rateReviewedAt: '2026-08-02', ...({ futureField: 'x' } as object) }));
    save();
    expect(onSave.mock.calls[0][0]).toMatchObject({ rateReviewedAt: '2026-08-02', futureField: 'x', id: 'a1' });
  });
});

describe('AccountForm : versements cumulés changés (AUDIT-FIN-22)', () => {
  const type = (value: string) => {
    const field = screen.getByLabelText('Versements cumulés');
    fireEvent.focus(field);
    fireEvent.change(field, { target: { value } });
    fireEvent.blur(field);
  };
  const question = () => screen.queryByRole('group', { name: 'Ce changement' });
  const open = (over: Partial<SavingsAccount> = {}) => {
    const onSave = vi.fn();
    render(
      <AccountForm
        onSave={onSave}
        initialData={existing({
          type: AccountType.PEA,
          ownedAmount: 10000,
          totalAmount: 10000,
          totalDeposits: 8000,
          ...over,
        })}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
      />,
    );
    return onSave;
  };

  it("demande si c'est une correction ou un vrai versement, et dit l'effet avant d'enregistrer", () => {
    const onSave = open();
    expect(question()).toBeNull();
    type('8200');
    expect(
      within(question()!).getByRole('button', { name: 'Correction du chiffre' }).getAttribute('aria-pressed'),
    ).toBe('true');
    expect(
      screen.getByText(/Ce chiffre est seulement corrigé : rien n'est ajouté à votre épargne, ni retiré/),
    ).toBeTruthy();
    fireEvent.click(within(question()!).getByRole('button', { name: 'Vrai versement' }));
    expect(
      screen.getByText(/Un versement de 200,00\s€ sera noté aujourd'hui et compté dans votre épargne/),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(onSave.mock.calls[0][0].totalDeposits).toBe(8200);
    expect(onSave.mock.calls[0][1].depositsChange).toBe('cash');
  });

  it('chiffre en baisse : « Vrai retrait » ; revenu au départ, la question disparaît', () => {
    const onSave = open();
    type('7900');
    fireEvent.click(within(question()!).getByRole('button', { name: 'Vrai retrait' }));
    // 100 € de versements en moins, sur un PEA qui vaut 10 000 € pour 8 000 € versés : 125 € sont sortis.
    expect(
      screen.getByText(
        /Un retrait de 125,00\s€ sera noté aujourd'hui et déduit de votre épargne : il emporte aussi sa part de gains\. Avec le solde écrit plus haut, le placement aura gagné 125,00\s€\./,
      ),
    ).toBeTruthy();
    type('8000');
    expect(question()).toBeNull();
    type('8100');
    fireEvent.click(within(question()!).getByRole('button', { name: 'Correction du chiffre' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(onSave.mock.calls[0][1].depositsChange).toBe('correction');
  });

  it('versements inconnus jusque-là, ou champ vidé : aucune question', () => {
    open({ totalDeposits: undefined });
    type('8000');
    expect(question()).toBeNull();
    cleanup();
    open();
    type('');
    expect(question()).toBeNull();
  });
});

describe('AccountForm : montants protégés et bornes (AUDIT-DATA-20, AUDIT-BUG-02)', () => {
  it('« Solde total » vidé puis enregistré : le solde reste inchangé (jamais 0 €)', () => {
    const onSave = vi.fn();
    render(
      <AccountForm
        onSave={onSave}
        initialData={existing({ type: AccountType.LIVRET_A, ownedAmount: 10000, totalAmount: 10000 })}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
      />,
    );
    const total = screen.getByLabelText('Solde total') as HTMLInputElement;
    fireEvent.focus(total);
    fireEvent.change(total, { target: { value: '' } });
    fireEvent.blur(total);
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0]).toMatchObject({ ownedAmount: 10000, totalAmount: 10000 });
    expect(onSave.mock.calls[0][1].touched.has('total')).toBe(false);
  });

  it.each([
    ['0', /Vraiment 0\s€/],
    ['100000', /Vraiment 100\s000\s€/],
  ])('solde ramené à %s € : demande confirmation avant d’enregistrer', (typed, titleRe) => {
    const onSave = vi.fn();
    render(
      <AccountForm
        onSave={onSave}
        initialData={existing({ type: AccountType.LIVRET_A, ownedAmount: 10000, totalAmount: 10000 })}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
      />,
    );
    const total = screen.getByLabelText('Solde total');
    fireEvent.focus(total);
    fireEvent.change(total, { target: { value: typed } });
    fireEvent.blur(total);
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(onSave).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog', { name: titleRe });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Corriger' }));
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    fireEvent.click(screen.getByRole('button', { name: "Oui, c'est juste" }));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('refuse les frais, taux et versements illisibles ou hors bornes sans jamais les effacer en silence', () => {
    const onSave = vi.fn();
    render(
      <AccountForm
        onSave={onSave}
        initialData={existing({
          type: AccountType.ASSURANCE_VIE,
          ownedAmount: 5000,
          totalAmount: 5000,
          interestRate: 2.5,
          managementFee: 0.75,
          totalDeposits: 4000,
        })}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
      />,
    );
    const saveBtn = () => screen.getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement;

    const fee = screen.getByLabelText('Frais de gestion annuels');
    for (const bad of ['0,85.', '85', '-1']) {
      fireEvent.focus(fee);
      fireEvent.change(fee, { target: { value: bad } });
      fireEvent.blur(fee);
      expect(saveBtn().disabled).toBe(true);
      expect(screen.getByRole('alert')).toBeTruthy();
    }
    fireEvent.change(fee, { target: { value: '0,6' } });
    expect(saveBtn().disabled).toBe(false);

    const rate = screen.getByLabelText('Taux servi (fonds euros)');
    for (const bad of ['-3', '250', '1.250']) {
      fireEvent.focus(rate);
      fireEvent.change(rate, { target: { value: bad } });
      fireEvent.blur(rate);
      expect(saveBtn().disabled).toBe(true);
    }
    fireEvent.change(rate, { target: { value: '2,5' } });
    expect(saveBtn().disabled).toBe(false);

    const dep = screen.getByLabelText('Versements cumulés');
    for (const bad of ['-1000', '1.250', 'abc']) {
      fireEvent.focus(dep);
      fireEvent.change(dep, { target: { value: bad } });
      fireEvent.blur(dep);
      expect(saveBtn().disabled).toBe(true);
    }
    fireEvent.change(dep, { target: { value: '4 000' } });
    expect(saveBtn().disabled).toBe(false);
    fireEvent.click(saveBtn());
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0]).toMatchObject({ managementFee: 0.6, interestRate: 2.5, totalDeposits: 4000 });
  });
});
