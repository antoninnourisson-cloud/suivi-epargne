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
  id: 'a1', name: 'Compte', type: AccountType.COMPTE_COURANT, institution: 'Banque', totalAmount: 100, ownedAmount: 100, parentalCapital: 0, movements: [], ...over,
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

describe('AccountForm : la part des parents ne sert jamais de variable d\'ajustement', () => {
  const open = (initialData: SavingsAccount, showParental = true) => {
    const onSave = vi.fn();
    render(<AccountForm onSave={onSave} initialData={initialData} fiscalConfig={DEFAULT_FISCAL_CONFIG} showParental={showParental} />);
    const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
    return {
      field, type: (label: string, value: string) => fireEvent.change(field(label), { target: { value } }),
      saved: (): SavingsAccount => { fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' })); return onSave.mock.calls.at(-1)![0]; },
    };
  };
  const livret = (owned: number, parental: number) => existing({ type: AccountType.LIVRET_A, ownedAmount: owned, parentalCapital: parental, totalAmount: owned + parental });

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

  it('total inférieur à la part des parents : entrer puis sortir de « Votre part » sans rien taper n\'efface pas l\'alerte', () => {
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
    fc.assert(fc.property(fc.array(fc.tuple(fc.constantFrom('Votre part', 'Solde total'), fc.integer({ min: 30000, max: 9_000_000 })), { minLength: 1, maxLength: 4 }), edits => {
      const f = open(livret(700, 300));
      for (const [label, cents] of edits) f.type(label, (cents / 100).toFixed(2).replace('.', ','));
      const a = f.saved();
      cleanup();
      expect(a.parentalCapital).toBe(300);
      expect(Math.round(a.totalAmount * 100)).toBe(Math.round(a.ownedAmount * 100) + 30000);
    }), { numRuns: 20 });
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
    const lines = buildTaxReturnChecklist({ accounts: [created], payslips: [], donations: [] }, new Date().getFullYear());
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
