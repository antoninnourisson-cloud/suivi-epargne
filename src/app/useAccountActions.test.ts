// @vitest-environment jsdom
// Actions des écrans sur les données (useAccountActions) : chemins de refus, confirmations et
// annulations que les tests d'app.test.tsx ne couvrent pas. Les règles elles-mêmes sont dans
// src/lib/commands (testées à part) : ici, ce que l'interface en fait (toast, fenêtre, écriture).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { repairGaps } from '../lib/commands/repair';
import { emptyData } from '../lib/schema';
import { AccountType, type AppDoc, type PayslipRecord, type SavingsAccount } from '../types';
import type { FiscalProposal } from '../lib/fiscalWatch';
import { useAccountActions } from './useAccountActions';
import type { AddToast, DialogApi } from './UiProviders';

const account = (id: string, extra: Partial<SavingsAccount> = {}): SavingsAccount => ({
  id,
  name: id,
  institution: 'Banque',
  type: AccountType.LIVRET_A,
  totalAmount: 100,
  ownedAmount: 100,
  parentalCapital: 0,
  movements: [],
  ...extra,
});
const withAccounts = (...accounts: SavingsAccount[]): AppDoc => ({ ...emptyData(), accounts });

type ToastArg = Parameters<AddToast>[0] & { action?: { label: string; onClick: () => void } };

const setup = (doc: AppDoc) => {
  const setters = {
    setAccounts: vi.fn(),
    setClosedAccounts: vi.fn(),
    setPays: vi.fn(),
    setParentalRestitution: vi.fn(),
    setActivePayslipId: vi.fn(),
    setFiscalConfig: vi.fn(),
    patchConfig: vi.fn(),
    exportData: vi.fn(),
  };
  const addToast = vi.fn<AddToast>(() => 'id');
  const dialog = { open: vi.fn<DialogApi['open']>(), confirm: vi.fn<DialogApi['confirm']>() };
  const hook = renderHook(({ d }) => useAccountActions(d, setters, addToast, dialog), { initialProps: { d: doc } });
  const lastToast = () => addToast.mock.calls.at(-1)![0] as ToastArg;
  const accountsWritten = (i: number) => setters.setAccounts.mock.calls[i][0] as SavingsAccount[];
  return { ...hook, setters, addToast, dialog, lastToast, accountsWritten };
};

describe('refus des commandes', () => {
  it('ajout rapide refusé : message d’erreur, rien d’écrit, pas d’id', () => {
    const { result, setters, lastToast } = setup(
      withAccounts(account('a', { totalAmount: 150, ownedAmount: 50, parentalCapital: 100 })),
    );
    let id: string | undefined = 'x';
    // Retrait plus grand que votre part : la part des parents ne se retire pas.
    act(() => {
      id = result.current.quickAdd('a', 80, 'OUT', 'Achat', '2026-10-01');
    });
    expect(id).toBeUndefined();
    expect(setters.setAccounts).not.toHaveBeenCalled();
    expect(lastToast()).toMatchObject({ kind: 'error', message: expect.stringContaining('Retrait impossible') });
  });

  it('compte disparu entre-temps : rien à signaler (ni toast ni écriture)', () => {
    const { result, setters, addToast } = setup(withAccounts(account('a')));
    act(() => {
      result.current.quickAdd('disparu', 10, 'IN', 'x', '2026-10-01');
    });
    act(() =>
      result.current.uncheckPayLine({ key: 's:disparu', label: 'x', amount: 1, kind: 'saving', accountId: 'disparu' }),
    );
    act(() => result.current.revertRate('disparu', '2026-08-01'));
    act(() => result.current.deleteMovement('a', 'disparu'));
    expect(addToast).not.toHaveBeenCalled();
    expect(setters.setAccounts).not.toHaveBeenCalled();
  });

  it('supprimer un mouvement qui rendrait un solde négatif : refus affiché, aucune fenêtre', () => {
    const doc = withAccounts(
      account('a', {
        totalAmount: 0,
        ownedAmount: 0,
        movements: [
          { id: 'in', date: '2026-10-01', amount: 50, label: 'Versement', type: 'IN' },
          { id: 'out', date: '2026-10-02', amount: 50, label: 'Retrait', type: 'OUT' },
        ],
      }),
    );
    const { result, dialog, lastToast } = setup(doc);
    act(() => result.current.deleteMovement('a', 'in'));
    expect(dialog.open).not.toHaveBeenCalled();
    expect(lastToast()).toMatchObject({ kind: 'error' });
  });

  it('un mouvement simple se supprime tout de suite, et « Annuler » le rend (AUDIT-PROD-01)', () => {
    const doc = withAccounts(
      account('a', {
        totalAmount: 150,
        ownedAmount: 150,
        movements: [{ id: 'm', date: '2026-10-01', amount: 50, label: 'Versement', type: 'IN' }],
      }),
    );
    const { result, dialog, lastToast, accountsWritten } = setup(doc);
    act(() => result.current.deleteMovement('a', 'm'));
    expect(dialog.open).not.toHaveBeenCalled();
    expect(accountsWritten(0)[0]).toMatchObject({ totalAmount: 100, movements: [] });
    act(() => lastToast().action!.onClick());
    expect(accountsWritten(1)[0]).toMatchObject({ totalAmount: 150, movements: [{ id: 'm' }] });
  });

  it('confirmation tardive sur un virement déjà supprimé ailleurs : rien ne se passe', () => {
    const leg = { id: 'm', date: '2026-10-01', amount: 50, label: 'Virement', type: 'IN' as const, linkId: 'l' };
    const doc = withAccounts(
      account('a', { totalAmount: 150, ownedAmount: 150, movements: [leg] }),
      account('b', { totalAmount: 150, ownedAmount: 150, movements: [{ ...leg, id: 'n', type: 'OUT' }] }),
    );
    const { result, rerender, setters, addToast, dialog } = setup(doc);
    act(() => result.current.deleteMovement('a', 'm'));
    // Entre l'ouverture de la fenêtre et la confirmation, l'état a changé (autre appareil...).
    rerender({ d: withAccounts(account('a')) });
    act(() => dialog.open.mock.calls[0][0].onConfirm!());
    expect(setters.setAccounts).not.toHaveBeenCalled();
    expect(addToast).not.toHaveBeenCalled();
  });
});

describe('comptes', () => {
  it('premier compte : le parcours guidé est proposé, une seule fois ; jamais aux comptes suivants (AUDIT-PROD-07)', () => {
    const first = setup(withAccounts());
    act(() => void first.result.current.saveAccount(account('a', { totalAmount: 10, ownedAmount: 10 })));
    expect(first.setters.patchConfig).toHaveBeenCalledWith({ guidedTour: { step: 0 } });
    const second = setup(withAccounts(account('a')));
    act(() => void second.result.current.saveAccount(account('b', { totalAmount: 10, ownedAmount: 10 })));
    expect(second.setters.patchConfig).not.toHaveBeenCalled();
    const seen = withAccounts();
    const again = setup({ ...seen, config: { ...seen.config, guidedTour: { step: 1, done: true } } });
    act(() => void again.result.current.saveAccount(account('a', { totalAmount: 10, ownedAmount: 10 })));
    expect(again.setters.patchConfig).not.toHaveBeenCalled();
  });

  it('enregistrer : true et écrit ; refusé : false, message, rien d’écrit', () => {
    const { result, setters, lastToast } = setup(withAccounts(account('a')));
    let ok = false;
    act(() => {
      ok = result.current.saveAccount(account('b', { totalAmount: 10, ownedAmount: 10 }));
    });
    expect(ok).toBe(true);
    expect(setters.setAccounts).toHaveBeenCalledTimes(1);
    // Une fiche enregistrée s'annule, comme les autres opérations.
    expect(lastToast()).toMatchObject({ kind: 'success', message: '« b » ajouté', action: { label: 'Annuler' } });
    act(() => {
      ok = result.current.saveAccount(account('c', { totalAmount: 10, ownedAmount: 10, parentalCapital: -5 }));
    });
    expect(ok).toBe(false);
    expect(setters.setAccounts).toHaveBeenCalledTimes(1);
    expect(lastToast()).toMatchObject({ kind: 'error' });
  });

  it('supprimer un compte vide ou non : message adapté, puis « Annuler » le remet à sa place', () => {
    const doc = withAccounts(account('a'), account('vide', { totalAmount: 0, ownedAmount: 0 }), account('c'));
    const { result, dialog, lastToast, accountsWritten } = setup(doc);
    act(() => result.current.deleteAccount(doc.accounts[1]));
    expect(dialog.open.mock.calls[0][0]).toMatchObject({
      danger: true,
      title: 'Supprimer « vide »',
      message: 'Ce compte est vide : il disparaît de vos écrans.',
    });
    act(() => result.current.deleteAccount(doc.accounts[0]));
    expect(dialog.open.mock.calls[1][0].message).toMatch(/^a : 100 € seront effacés/);
    const withMoves = account('m', {
      totalAmount: 4200,
      ownedAmount: 4200,
      name: 'Livret A',
      movements: Array.from({ length: 37 }, (_, i) => ({
        id: `m${i}`,
        date: '2026-10-01',
        amount: 10,
        label: 'V',
        type: 'IN' as const,
      })),
    });
    const full = setup(withAccounts(withMoves));
    act(() => full.result.current.deleteAccount(withMoves));
    expect(full.dialog.open.mock.calls[0][0].message).toMatch(
      /^Livret A : 4.200 € et 37 mouvements seront effacés de Pécule, bilans compris\. Compte fermé à la banque \? Notez d'abord /,
    );

    act(() => dialog.open.mock.calls[0][0].onConfirm!());
    expect(accountsWritten(0).map(a => a.id)).toEqual(['a', 'c']);
    expect(lastToast().action?.label).toBe('Annuler');
    act(() => lastToast().action!.onClick());
    expect(accountsWritten(1).map(a => a.id)).toEqual(['a', 'vide', 'c']);
  });

  it('supprimer un livret vidé : ses mouvements restent dans les bilans, et « Annuler » les en retire', () => {
    const moves = [
      { id: 'i', date: '2026-10-01', amount: 100, label: 'x', type: 'IN' as const },
      { id: 'o', date: '2026-10-02', amount: 100, label: 'x', type: 'OUT' as const },
    ];
    const doc = withAccounts(account('a'), account('vide', { totalAmount: 0, ownedAmount: 0, movements: moves }));
    const { result, dialog, lastToast, setters } = setup(doc);
    act(() => result.current.deleteAccount(doc.accounts[1]));
    expect(dialog.open.mock.calls[0][0].message).toBe(
      'Ce compte est vide : il disparaît de vos écrans. Ses mouvements passés restent comptés dans vos bilans.',
    );
    act(() => dialog.open.mock.calls[0][0].onConfirm!());
    expect(setters.setClosedAccounts).toHaveBeenLastCalledWith([doc.accounts[1]]);
    act(() => lastToast().action!.onClick());
    expect(setters.setClosedAccounts).toHaveBeenLastCalledWith(undefined);
  });

  it('mouvement à venir sur un compte vidé : la raison du refus, sans ouvrir de confirmation', () => {
    const moves = [
      { id: 'i', date: '2026-10-01', amount: 100, label: 'x', type: 'IN' as const },
      { id: 'o', date: '2099-01-05', amount: 100, label: 'x', type: 'OUT' as const },
    ];
    const doc = withAccounts(account('vide', { totalAmount: 0, ownedAmount: 0, movements: moves }));
    const { result, dialog, lastToast } = setup(doc);
    act(() => result.current.deleteAccount(doc.accounts[0]));
    expect(dialog.open).not.toHaveBeenCalled();
    expect(lastToast()).toMatchObject({
      kind: 'error',
      message: expect.stringMatching(/a un mouvement daté du 5 janvier 2099/),
    });
  });

  it('confirmation de suppression d’un compte déjà disparu : sans effet', () => {
    const doc = withAccounts(account('a'));
    const { result, rerender, setters, dialog } = setup(doc);
    act(() => result.current.deleteAccount(doc.accounts[0]));
    rerender({ d: withAccounts() });
    act(() => dialog.open.mock.calls[0][0].onConfirm!());
    expect(setters.setAccounts).not.toHaveBeenCalled();
  });
});

describe('vérifier mes données', () => {
  it('corrige l’historique, garde le solde, et « Annuler » le rend ; un écart disparu est dit', () => {
    const la = account('la', {
      movements: [{ id: 'i', date: '2026-01-05', amount: 90, label: 'Solde initial', type: 'IN', tag: 'initial' }],
    });
    const { result, accountsWritten, lastToast, setters } = setup(withAccounts(la));
    let done = false;
    act(() => {
      done = result.current.repairData(now => repairGaps(now, { keys: ['balance:la:own'] }));
    });
    expect(done).toBe(true);
    expect(accountsWritten(0)[0]).toMatchObject({
      ownedAmount: 100,
      totalAmount: 100,
      movements: [{ id: 'i', amount: 100 }],
    });
    expect(lastToast().message).toBe("Écart corrigé, vos soldes n'ont pas bougé");
    act(() => {
      lastToast().action?.onClick();
    });
    expect(accountsWritten(1)).toEqual([la]);
    act(() => {
      done = result.current.repairData(now => repairGaps(now, { keys: ['balance:disparu:own'] }));
    });
    expect(done).toBe(false);
    expect(lastToast()).toMatchObject({ kind: 'error', message: "Cet écart n'existe plus : rien à corriger." });
    expect(setters.setAccounts).toHaveBeenCalledTimes(2);
  });
});

describe('mouvements', () => {
  it('virement (bouton « Mouvement » › Virement) : jamais au-delà de votre part ; enregistré avec « Annuler »', () => {
    const la = account('la', { name: 'Livret A', totalAmount: 15200, ownedAmount: 8200, parentalCapital: 7000 });
    const ldds = account('ldds', { name: 'LDDS', type: AccountType.LDDS, totalAmount: 3000, ownedAmount: 3000 });
    const { result, setters, lastToast, accountsWritten, addToast } = setup(withAccounts(la, ldds));
    let refused: string | null = null;
    // Le capital des parents n'est pas mobilisable : refus renvoyé à la feuille, rien d'écrit.
    act(() => {
      refused = result.current.transfer({ sourceId: 'la', destId: 'ldds', amount: 9000, date: '2026-10-02' });
    });
    expect(refused).toMatch(/Fonds insuffisants : votre part sur Livret A/);
    act(() => {
      refused = result.current.transfer({ sourceId: 'disparu', destId: 'ldds', amount: 10, date: '2026-10-02' });
    });
    expect(refused).toMatch(/introuvable/);
    expect(setters.setAccounts).not.toHaveBeenCalled();
    expect(addToast).not.toHaveBeenCalled();
    act(() => {
      refused = result.current.transfer({ sourceId: 'la', destId: 'ldds', amount: 500, date: '2026-10-02' });
    });
    expect(refused).toBeNull();
    // 500 € quittent votre part du Livret A (le capital des parents reste) et arrivent sur le LDDS.
    expect(accountsWritten(0).find(a => a.id === 'la')).toMatchObject({
      ownedAmount: 7700,
      parentalCapital: 7000,
      totalAmount: 14700,
    });
    expect(accountsWritten(0).find(a => a.id === 'ldds')).toMatchObject({ ownedAmount: 3500, totalAmount: 3500 });
    expect(lastToast().message).toMatch(/^Virement de 500,00\s€ : Livret A → LDDS$/);
    act(() => lastToast().action!.onClick());
    expect(accountsWritten(1)).toEqual([la, ldds]);
  });

  it('virement interne : la fenêtre annonce les lignes liées, supprimées ensemble', () => {
    const doc = withAccounts(
      account('a', {
        totalAmount: 70,
        ownedAmount: 70,
        movements: [{ id: 'o', date: '2026-10-01', amount: 30, label: 'Virement', type: 'OUT', linkId: 'L' }],
      }),
      account('b', {
        totalAmount: 130,
        ownedAmount: 130,
        movements: [{ id: 'i', date: '2026-10-01', amount: 30, label: 'Virement', type: 'IN', linkId: 'L' }],
      }),
    );
    const { result, dialog, accountsWritten } = setup(doc);
    act(() => result.current.deleteMovement('a', 'o'));
    const asked = dialog.open.mock.calls[0][0];
    expect(asked).toMatchObject({
      title: 'Supprimer le virement',
      message: expect.stringContaining('les 2 lignes liées'),
    });
    act(() => asked.onConfirm!());
    expect(accountsWritten(0).map(a => [a.totalAmount, a.movements?.length])).toEqual([
      [100, 0],
      [100, 0],
    ]);
  });

  it('retrait dont l’effet sur les versements cumulés est introuvable : la confirmation le dit', () => {
    const emptied = (depositsDelta?: number) =>
      withAccounts(
        account('PEA', {
          type: AccountType.PEA,
          totalAmount: 0,
          ownedAmount: 0,
          totalDeposits: 0,
          movements: [
            {
              id: 'r',
              date: '2026-10-01',
              amount: 1000,
              label: 'Retrait',
              type: 'OUT',
              ...(depositsDelta !== undefined ? { depositsDelta } : {}),
            },
          ],
        }),
      );
    const asked = (doc: AppDoc) => {
      const { result, dialog } = setup(doc);
      act(() => result.current.deleteMovement('PEA', 'r'));
      return dialog.open.mock.calls[0][0].message;
    };
    expect(asked(emptied())).toBe(
      "« Retrait » sera supprimé. Pécule ne peut pas retrouver les versements cumulés d'avant ce retrait sur PEA : vous les ressaisirez dans sa fiche, d'après votre relevé.",
    );
  });

  it('corriger un mouvement : écrit, annoncé, et « Annuler » remet tout ; un refus revient à la feuille (AUDIT-PROD-04)', () => {
    const doc = withAccounts(
      account('a', {
        ownedAmount: 150,
        totalAmount: 150,
        movements: [{ id: 'm', date: '2026-10-01', amount: 150, label: 'Épargne', type: 'IN' }],
      }),
    );
    const { result, lastToast, accountsWritten, setters } = setup(doc);
    const edit = { accountId: 'a', movementId: 'm', amount: 105, date: '2026-10-01', label: 'Épargne' };
    let refused: string | null = '';
    act(() => void (refused = result.current.editMovement({ ...edit, amount: 0 })));
    expect(refused).toBe('Montant invalide.');
    expect(setters.setAccounts).not.toHaveBeenCalled();
    act(() => void (refused = result.current.editMovement(edit)));
    expect(refused).toBeNull();
    expect(accountsWritten(0)[0]).toMatchObject({ ownedAmount: 105, totalAmount: 105 });
    expect(lastToast().message).toMatch(/« Épargne » corrigé/);
    act(() => lastToast().action!.onClick());
    expect(accountsWritten(1)[0].totalAmount).toBe(150);
  });

  it('ne pas compter comme épargne : écrit, annoncé, et « Annuler » remet tout (AUDIT-UX-09)', () => {
    const doc = withAccounts(
      account('a', { movements: [{ id: 'm', date: '2026-10-01', amount: 5, label: 'Remboursement', type: 'IN' }] }),
    );
    const { result, lastToast, accountsWritten } = setup(doc);
    act(() => result.current.setNature('a', 'm', 'aside'));
    expect(accountsWritten(0)[0].movements[0].kind).toBe('adjustment');
    expect(lastToast().message).toMatch(/Remboursement.*ne compte plus dans votre épargne/);
    act(() => lastToast().action!.onClick());
    expect(accountsWritten(1)[0].movements).toEqual(doc.accounts[0].movements);
  });

  it('mouvements qui s’annulent : retirés avec « Annuler » ; refus si leur somme n’est pas nulle', () => {
    const movements = [
      { id: 'x', date: '2026-10-01', amount: 20, label: 'Aller', type: 'IN' as const },
      { id: 'y', date: '2026-10-01', amount: 20, label: 'Retour', type: 'OUT' as const },
    ];
    const doc = withAccounts(account('a', { movements }));
    const { result, lastToast, accountsWritten } = setup(doc);
    act(() => result.current.removeCancelling([{ accountId: 'a', accountName: 'a', date: '2026-10-01', movements }]));
    expect(accountsWritten(0)[0]).toMatchObject({ totalAmount: 100, movements: [] });
    expect(lastToast()).toMatchObject({ kind: 'success', action: { label: 'Annuler' } });
    act(() => lastToast().action!.onClick());
    expect(accountsWritten(1)[0].movements).toHaveLength(2);

    act(() =>
      result.current.removeCancelling([
        { accountId: 'a', accountName: 'a', date: '2026-10-01', movements: [movements[0]] },
      ]),
    );
    expect(lastToast()).toMatchObject({ kind: 'error', message: expect.stringContaining("ne s'annulent pas") });
  });
});

describe('restitution du capital des parents', () => {
  const doc = withAccounts(account('a', { totalAmount: 1100, ownedAmount: 100, parentalCapital: 1000 }));
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 2, 10) });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('retrait daté de demain : refusé, rien d’écrit, et l’écran le sait (il garde la saisie)', () => {
    const { result, setters, lastToast } = setup(doc);
    let ok = true;
    act(() => {
      ok = result.current.restitute('2027-01-03');
    });
    expect(ok).toBe(false);
    expect(lastToast()).toMatchObject({ kind: 'error' });
    expect(setters.setAccounts).not.toHaveBeenCalled();
    expect(setters.setParentalRestitution).not.toHaveBeenCalled();
  });

  it('date prévue enregistrée, sans toucher au reste', () => {
    const { result, setters } = setup(doc);
    act(() => result.current.planRestitution('2027-01-01'));
    const update = setters.setParentalRestitution.mock.calls[0][0] as (p: object | undefined) => object;
    expect(update({ note: 'x' })).toEqual({ note: 'x', plannedDate: '2027-01-01' });
  });

  it('restituer puis annuler, avec « Rétablir »', () => {
    const { result, setters, lastToast, accountsWritten } = setup(doc);
    act(() => {
      result.current.restitute('2027-01-01');
    });
    expect(accountsWritten(0)[0]).toMatchObject({ parentalCapital: 0, ownedAmount: 100, totalAmount: 100 });
    expect(setters.setParentalRestitution).toHaveBeenCalledWith(
      expect.objectContaining({ done: expect.objectContaining({ date: '2027-01-01' }) }),
    );
    expect(lastToast()).toMatchObject({ kind: 'success', action: { label: 'Annuler' } });

    // Annulation après coup (l'état de la commande suit les écritures, sans attendre un rendu).
    act(() => result.current.undoRestitution());
    expect(accountsWritten(1)[0]).toMatchObject({ parentalCapital: 1000, totalAmount: 1100 });
    expect(lastToast().action?.label).toBe('Rétablir');
    act(() => lastToast().action!.onClick());
    expect(accountsWritten(2)[0]).toMatchObject({ parentalCapital: 0 });
  });

  it('garder l’argent des parents : leur part devient la vôtre, « Annuler » la rend ; plus rien à garder ensuite', () => {
    const { result, setters, lastToast, accountsWritten } = setup(doc);
    act(() => result.current.keepParentalMoney());
    expect(accountsWritten(0)[0]).toMatchObject({ parentalCapital: 0, ownedAmount: 1100, totalAmount: 1100 });
    expect(lastToast()).toMatchObject({ kind: 'success', action: { label: 'Annuler' } });
    const undo = lastToast().action!.onClick;
    act(() => result.current.keepParentalMoney());
    expect(lastToast()).toMatchObject({ kind: 'error' });
    expect(setters.setAccounts).toHaveBeenCalledTimes(1);
    act(() => undo());
    expect(accountsWritten(1)[0]).toMatchObject({ parentalCapital: 1000, ownedAmount: 100, totalAmount: 1100 });
  });

  it('argent gardé puis dépensé : l’annulation est refusée avec sa raison, rien n’est écrit', () => {
    const { result, setters, lastToast } = setup(doc);
    act(() => result.current.keepParentalMoney());
    act(() => {
      result.current.quickAdd('a', 800, 'OUT', 'Achat', '2027-01-02');
    });
    const writes = setters.setAccounts.mock.calls.length;
    act(() => result.current.undoRestitution());
    expect(lastToast()).toMatchObject({ kind: 'error' });
    expect(setters.setAccounts).toHaveBeenCalledTimes(writes);
  });

  it('rien à rendre : refus affiché ; rien à annuler : silence', () => {
    const { result, setters, addToast, lastToast } = setup(withAccounts(account('a')));
    act(() => {
      result.current.restitute('2027-01-01');
    });
    expect(lastToast()).toMatchObject({ kind: 'error' });
    addToast.mockClear();
    act(() => result.current.undoRestitution());
    expect(addToast).not.toHaveBeenCalled();
    expect(setters.setAccounts).not.toHaveBeenCalled();
  });
});

describe('Pilotage, veille fiscale, relevés', () => {
  it('point de départ retiré : message dédié, « Annuler » remet l’ancien', () => {
    const doc = { ...emptyData(), config: { ...emptyData().config, trackingStartDate: '2026-01-01' } };
    const { result, setters, lastToast } = setup(doc);
    act(() => result.current.setTrackingStart(undefined));
    expect(setters.patchConfig).toHaveBeenCalledWith({ trackingStartDate: undefined });
    expect(lastToast().message).toBe('Point de départ retiré');
    act(() => lastToast().action!.onClick());
    expect(setters.patchConfig).toHaveBeenLastCalledWith({ trackingStartDate: '2026-01-01' });
  });

  it('fiche sans brut lisible : rien proposé ; fiche sans période : libellé générique', () => {
    const { result, dialog } = setup(emptyData());
    act(() => result.current.applyPayslip({ id: 'p', fileName: 'f.pdf', extracted: {} } as never));
    expect(dialog.open).not.toHaveBeenCalled();
    act(() => result.current.applyPayslip({ id: 'p', fileName: 'f.pdf', extracted: { grossAmount: 2000 } } as never));
    expect(dialog.open.mock.calls[0][0].message).toContain('de cette fiche');
    // Le mois en toutes lettres, avec l'élision, jamais son code (AUDIT-UX-28).
    const dated = { id: 'p', fileName: 'f.pdf', extracted: { grossAmount: 2000, period: '2026-08' } };
    act(() => result.current.applyPayslip(dated as never));
    expect(dialog.open.mock.calls[1][0].message).toContain("de la fiche d'août 2026");
    expect(dialog.open.mock.calls[1][0].message).not.toContain('2026-08');
  });

  it('retour à l’estimation théorique', () => {
    const { result, setters, lastToast } = setup(emptyData());
    act(() => result.current.clearActivePayslip());
    expect(setters.setActivePayslipId).toHaveBeenCalledWith(undefined);
    expect(lastToast()).toMatchObject({ kind: 'success', message: "Retour à l'estimation théorique" });
  });

  it('plafond légal accepté : « Annuler » le remet, ou dit pourquoi c’est impossible', () => {
    const doc = withAccounts(account('a', {}));
    const raised = { ...doc.fiscalConfig, ceilings: { ...doc.fiscalConfig.ceilings, livretA: 25000 } };
    const p: FiscalProposal = {
      key: 'ceilings.livretA',
      label: 'Plafond du Livret A',
      current: '1',
      proposed: '2',
      apply: s => ({ ...s, fiscal: raised }),
    };
    const first = setup(doc);
    act(() => first.result.current.applyFiscalProposal(p));
    first.rerender({ d: { ...doc, fiscalConfig: raised } });
    act(() => first.lastToast().action?.onClick());
    expect(first.setters.setFiscalConfig).toHaveBeenLastCalledWith(doc.fiscalConfig);
    first.rerender({ d: { ...doc, fiscalConfig: { ...raised, ceilings: { ...raised.ceilings, livretA: 26000 } } } });
    first.setters.setFiscalConfig.mockClear();
    act(() => first.result.current.applyFiscalProposal(p));
    act(() => first.lastToast().action?.onClick());
    expect(first.setters.setFiscalConfig).toHaveBeenCalledTimes(1);
    expect(first.lastToast()).toMatchObject({
      kind: 'error',
      message: 'Annulation impossible : ce réglage a changé depuis. Corrigez-le dans Paramètres.',
    });
  });

  it('proposition de la veille fiscale : paramètres écrits, comptes seulement s’ils changent', () => {
    const doc = withAccounts(account('a', { interestRate: 1.7 }));
    const { result, setters, lastToast } = setup(doc);
    const fiscalOnly: FiscalProposal = {
      key: 'k',
      label: 'Plafond',
      current: '1',
      proposed: '2',
      apply: ({ fiscal, accounts }) => ({ fiscal: { ...fiscal }, accounts }),
    };
    act(() => result.current.applyFiscalProposal(fiscalOnly));
    expect(setters.setFiscalConfig).toHaveBeenCalledTimes(1);
    expect(setters.setAccounts).not.toHaveBeenCalled();
    expect(lastToast().message).toBe('Plafond mis à jour');

    const withRate: FiscalProposal = {
      ...fiscalOnly,
      label: 'Taux du Livret A',
      apply: ({ fiscal, accounts }) => ({ fiscal, accounts: accounts.map(a => ({ ...a, interestRate: 1.5 })) }),
    };
    act(() => result.current.applyFiscalProposal(withRate));
    expect((setters.setAccounts.mock.calls[0][0] as SavingsAccount[])[0].interestRate).toBe(1.5);
  });

  it('relevé importé : « Annuler » ; refus renvoyé à la fenêtre (compte disparu : rien à importer)', () => {
    const doc = withAccounts(account('a'));
    const { result, lastToast, accountsWritten } = setup(doc);
    let refusal: string | null = 'x';
    act(() => {
      refusal = result.current.importStatement([
        {
          accountId: 'a',
          date: '2026-10-15',
          movements: [{ date: '2026-10-10', label: 'Versement', amount: 25, type: 'IN' }],
        },
      ]);
    });
    expect(refusal).toBeNull();
    expect(accountsWritten(0)[0].totalAmount).toBe(125);
    expect(lastToast()).toMatchObject({ kind: 'success', action: { label: 'Annuler' } });
    act(() => lastToast().action!.onClick());
    expect(accountsWritten(1)[0].totalAmount).toBe(100);

    act(() => {
      refusal = result.current.importStatement([{ accountId: 'a', date: 'pas une date', movements: [] }]);
    });
    expect(refusal).toMatch(/date du relevé invalide/);
    act(() => {
      refusal = result.current.importStatement([
        {
          accountId: 'disparu',
          date: '2026-10-15',
          movements: [{ date: '2026-10-10', label: 'V', amount: 5, type: 'IN' }],
        },
      ]);
    });
    expect(refusal).toBe('Rien à importer.');
  });
});

describe('paie reçue (commandes de la paie)', () => {
  const line = (id: string, amount = 30) => ({
    key: `s:${id}`,
    label: id,
    amount,
    kind: 'saving' as const,
    accountId: id,
  });
  const paysWritten = (setters: { setPays: ReturnType<typeof vi.fn> }, i: number) =>
    setters.setPays.mock.calls[i][0] as AppDoc['pays'];

  it('cocher une ligne d’un compte supprimé : rien d’écrit, rien à signaler, false', () => {
    const { result, setters, addToast } = setup(withAccounts(account('a')));
    let ok = true;
    act(() => {
      ok = result.current.checkPayLine([line('disparu')], line('disparu'), 30);
    });
    expect(ok).toBe(false);
    expect(setters.setPays).not.toHaveBeenCalled();
    expect(addToast).not.toHaveBeenCalled();
  });

  it('cocher un virement de la paie : la paie est enregistrée, sans toast ; « Recalculer » défige', () => {
    const doc = withAccounts(account('a'));
    const { result, rerender, setters, addToast } = setup(doc);
    const loyer = { key: 't:loyer', label: 'Loyer', amount: 800, kind: 'transfer' as const };
    act(() => {
      result.current.checkPayLine([loyer, line('a')], loyer, 800);
    });
    expect(setters.setAccounts).not.toHaveBeenCalled();
    expect(addToast).not.toHaveBeenCalled();
    const pays = paysWritten(setters, 0);
    expect(pays[0]).toMatchObject({ lines: [loyer, line('a')], done: { 't:loyer': { amount: 800 } } });
    // Rien n'est fait tant que la coche reste : « Recalculer » ne fait rien ; décochée, il défige.
    rerender({ d: { ...doc, pays } });
    act(() => result.current.resetPayPlan());
    expect(setters.setPays).toHaveBeenCalledTimes(1);
    act(() => result.current.uncheckPayLine(loyer));
    rerender({ d: { ...doc, pays: paysWritten(setters, 1) } });
    act(() => result.current.resetPayPlan());
    expect(paysWritten(setters, 2)[0]).toMatchObject({ lines: [], done: {} });
  });

  it('solde du compte courant noté ce matin, virement coché ce soir : la coche garde son instant (AUDIT-FIN-18)', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 9, 28, 20) });
    const loyer = { key: 't:loyer', label: 'Loyer', amount: 800, kind: 'transfer' as const };
    const current = (checked: string): SavingsAccount => ({
      ...account('cc'),
      type: AccountType.COMPTE_COURANT,
      totalAmount: 1900,
      ownedAmount: 1900,
      balanceCheckedAt: checked,
    });
    const record = (checked: string, how: 'coche' | 'rituel' | 'hier') => {
      const { result, setters } = setup(withAccounts(current(checked)));
      act(() => {
        if (how === 'coche') result.current.checkPayLine([loyer], loyer, 800);
        else
          result.current.recordPay({
            pay: { receivedOn: '2026-10-27', amount: 2000 },
            lines: [loyer],
            done: [{ key: loyer.key, amount: 800 }],
            transferDate: how === 'hier' ? '2026-10-27' : '2026-10-28',
          });
      });
      return paysWritten(setters, 0)![0].done['t:loyer'];
    };
    const at = new Date(2026, 9, 28, 20).toISOString();
    expect(record('2026-10-28', 'coche')).toEqual({ amount: 800, on: '2026-10-28', at });
    expect(record('2026-10-28', 'rituel')).toEqual({ amount: 800, on: '2026-10-28', at });
    // Virement daté d'hier : l'instant de la coche ne dit rien de lui.
    expect(record('2026-10-28', 'hier')).toEqual({ amount: 800, on: '2026-10-27' });
    vi.useRealTimers();
  });

  it('décocher après avoir relu le compte courant : il n’est pas ajusté, et c’est dit', () => {
    // Paie « tout est fait » le 28 octobre, compte courant relu à la banque le 30.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 10, 2, 10) });
    const cc: SavingsAccount = { ...account('cc'), type: AccountType.COMPTE_COURANT, balanceCheckedAt: '2026-10-30' };
    const loyer = { key: 't:loyer', label: 'Loyer', amount: 800, kind: 'transfer' as const };
    const doc: AppDoc = {
      ...withAccounts(cc),
      pays: [
        {
          id: 'pay-2026-11',
          receivedOn: '2026-10-27',
          savingsMonth: '2026-11',
          amount: 2500,
          lines: [loyer],
          done: { 't:loyer': { amount: 800 } },
          currentReading: { accountId: 'cc', date: '2026-10-28', stays: 1700 },
        },
      ],
    };
    const { result, setters, lastToast } = setup(doc);
    act(() => result.current.uncheckPayLine(loyer));
    expect(setters.setAccounts).not.toHaveBeenCalled();
    expect(paysWritten(setters, 0)[0].done).toEqual({});
    expect(lastToast().message).toContain('Vérifiez le solde du compte courant.');
    vi.useRealTimers();
  });

  it('enregistrer la paie : toast avec « Annuler » qui remet paies et soldes ; refus renvoyé à la feuille', () => {
    const doc = withAccounts(account('a'));
    const { result, setters, lastToast, accountsWritten } = setup(doc);
    let refusal: string | null = 'x';
    act(() => {
      refusal = result.current.recordPay({
        pay: { receivedOn: '2026-10-27', amount: 2500 },
        lines: [line('a', 300)],
        done: [{ key: 's:a', amount: 300 }],
        transferDate: '2026-10-28',
      });
    });
    expect(refusal).toBeNull();
    expect(accountsWritten(0)[0].totalAmount).toBe(400);
    expect(paysWritten(setters, 0)).toHaveLength(1);
    expect(lastToast()).toMatchObject({ kind: 'success', action: { label: 'Annuler' } });
    act(() => lastToast().action!.onClick());
    expect(accountsWritten(1)[0].totalAmount).toBe(100);
    expect(paysWritten(setters, 1)).toEqual([]);
    act(() => {
      refusal = result.current.recordPay({
        pay: { receivedOn: '2026-10-27', amount: 2500 },
        lines: [line('b')],
        done: [{ key: 's:b', amount: 30 }],
        transferDate: '2026-10-28',
      });
    });
    expect(refusal).toMatch(/n'existe plus/);
  });

  it('modifier la paie : « Annuler » ; paie disparue : refus renvoyé', () => {
    const pay = { id: 'p', receivedOn: '2026-10-27', savingsMonth: '2026-11', amount: 2500, lines: [], done: {} };
    const { result, setters, lastToast } = setup({ ...withAccounts(account('a')), pays: [pay] });
    let refusal: string | null = 'x';
    act(() => {
      refusal = result.current.updatePay({ payId: 'p', amount: 2600 });
    });
    expect(refusal).toBeNull();
    expect(paysWritten(setters, 0)[0].amount).toBe(2600);
    act(() => lastToast().action!.onClick());
    expect(paysWritten(setters, 1)).toEqual([pay]);
    act(() => {
      refusal = result.current.updatePay({ payId: 'autre' });
    });
    expect(refusal).toBe('Paie introuvable.');
  });

  it('fiche au net différent : la paie est ajustée après accord, son plan pas encore figé suit, « Annuler » remet tout', () => {
    const pay = {
      id: 'p',
      receivedOn: '2026-10-27',
      savingsMonth: '2026-11',
      amount: 2500,
      lines: [line('a', 2500)],
      done: {},
    };
    const { result, setters, dialog, lastToast } = setup({ ...withAccounts(account('a')), pays: [pay] });
    const slip = (netPaid?: number, over: Partial<PayslipRecord> = {}): PayslipRecord => ({
      id: 's',
      fileId: '',
      fileName: 'fiche.pdf',
      addedAt: '2026-10-28',
      reviewed: true,
      extracted: { period: '2026-10', ...(netPaid === undefined ? {} : { netPaid }) },
      ...over,
    });
    // Rappel d'un autre employeur, fiche d'un autre mois, net absent ou égal : aucune question.
    act(() => result.current.attachPayslip(slip(2400, { addsToPeriod: true })));
    act(() => result.current.attachPayslip(slip(2400, { extracted: { period: '2026-08', netPaid: 2400 } })));
    act(() => result.current.attachPayslip(slip()));
    act(() => result.current.attachPayslip(slip(2500)));
    expect(dialog.open).not.toHaveBeenCalled();
    act(() => result.current.attachPayslip(slip(2400)));
    const asked = dialog.open.mock.calls[0][0];
    expect(asked).toMatchObject({ title: 'Ajuster la paie reçue ?' });
    act(() => asked.onConfirm!());
    const written = paysWritten(setters, setters.setPays.mock.calls.length - 1)![0];
    expect(written).toMatchObject({ amount: 2400, payslipId: 's' });
    expect(written.lines.reduce((s, l) => s + l.amount, 0)).toBe(2400);
    act(() => lastToast().action!.onClick());
    expect(paysWritten(setters, setters.setPays.mock.calls.length - 1)![0]).toMatchObject({
      amount: 2500,
      lines: [line('a', 2500)],
    });
    // Paie supprimée entre la question et la réponse : rien à ajuster.
    act(() => result.current.attachPayslip(slip(2300)));
    const late = dialog.open.mock.calls[1][0];
    act(() => result.current.deletePay('p'));
    act(() => dialog.open.mock.calls[2][0].onConfirm!());
    const calls = setters.setPays.mock.calls.length;
    act(() => late.onConfirm!());
    expect(setters.setPays).toHaveBeenCalledTimes(calls);
  });

  it('paie ajustée après coup : la mensualité du prêt retirée est celle de son mois, pas du mois en cours', () => {
    const pay = {
      id: 'p',
      receivedOn: '2026-10-27',
      savingsMonth: '2026-11',
      amount: 2500,
      lines: [line('a', 2500)],
      done: {},
    };
    const adjusted = (nextOn: string) => {
      const doc = { ...withAccounts(account('a')), pays: [pay], loan: { monthly: 310.45, nextOn, count: 1 } };
      const { result, setters, dialog } = setup({ ...doc, config: { ...doc.config, paydayDay: 27 } });
      act(() =>
        result.current.attachPayslip({
          id: 's',
          fileId: '',
          fileName: 'fiche.pdf',
          addedAt: '2026-10-28',
          reviewed: true,
          extracted: { period: '2026-10', netPaid: 2400 },
        }),
      );
      act(() => dialog.open.mock.calls[0][0].onConfirm!());
      const { lines } = paysWritten(setters, setters.setPays.mock.calls.length - 1)![0];
      expect(lines.some(l => l.key === 't:loan')).toBe(false);
      return Math.round(lines.reduce((s, l) => s + l.amount * 100, 0)) / 100;
    };
    expect(adjusted('2026-11-05')).toBe(2089.55);
    expect(adjusted('2027-01-05')).toBe(2400);
  });

  it('supprimer une paie sans versement : simple confirmation', () => {
    const pay = { id: 'p', receivedOn: '2026-10-27', savingsMonth: '2026-11', amount: 2500, lines: [], done: {} };
    const { result, setters, dialog, lastToast } = setup({ ...withAccounts(account('a')), pays: [pay] });
    act(() => result.current.deletePay('inconnue'));
    expect(dialog.open).not.toHaveBeenCalled();
    act(() => result.current.deletePay('p'));
    const asked = dialog.open.mock.calls[0][0];
    expect(asked).toMatchObject({ title: 'Supprimer cette paie', danger: true, confirmLabel: 'Supprimer' });
    expect(asked.alternative).toBeUndefined();
    act(() => asked.onConfirm!());
    expect(paysWritten(setters, 0)).toEqual([]);
    expect(lastToast()).toMatchObject({ message: 'Paie supprimée', action: { label: 'Annuler' } });
  });

  it('supprimer une paie qui a créé des versements : supprimer aussi, ou les garder', () => {
    const a = account('a', {
      totalAmount: 130,
      ownedAmount: 130,
      movements: [{ id: 'm', date: '2026-10-28', amount: 30, label: 'Virement de paie', type: 'IN', payId: 'p' }],
    });
    const pay = {
      id: 'p',
      receivedOn: '2026-10-27',
      savingsMonth: '2026-11',
      amount: 2500,
      lines: [line('a')],
      done: { 's:a': { amount: 30, movementId: 'm' } },
    };
    const { result, setters, dialog, lastToast, accountsWritten } = setup({ ...withAccounts(a), pays: [pay] });
    act(() => result.current.deletePay('p'));
    const asked = dialog.open.mock.calls[0][0];
    expect(asked).toMatchObject({
      confirmLabel: 'Supprimer aussi le versement',
      alternative: { label: 'Garder le versement' },
    });
    expect(asked.message).toMatch(/Elle a créé un versement sur vos comptes\. Supprimer aussi le versement enregistré/);
    act(() => asked.onConfirm!());
    expect(accountsWritten(0)[0]).toMatchObject({ totalAmount: 100, movements: [] });
    expect(lastToast().message).toBe('Paie supprimée, avec son versement');
    act(() => lastToast().action!.onClick());
    expect(accountsWritten(1)[0].totalAmount).toBe(130);
    expect(paysWritten(setters, 1)).toEqual([pay]);
    act(() => asked.alternative!.onClick());
    expect(accountsWritten(2)[0]).toMatchObject({ totalAmount: 130 });
    expect(accountsWritten(2)[0].movements[0].payId).toBeUndefined();
  });
});

describe('rituels : retraits prévus, taux, clôture de l’année', () => {
  const plan = { id: 'p1', date: '2026-11-16', needDate: '2026-11-20', lines: [{ accountId: 'a', amount: 40 }] };
  const withPlans = (...plans: (typeof plan)[]): AppDoc => ({
    ...withAccounts(account('a')),
    config: { ...emptyData().config, plannedWithdrawals: plans },
  });

  it('besoin d’aujourd’hui refusé : le message revient, rien d’écrit', () => {
    const { result, setters } = setup(withAccounts(account('a')));
    let err: string | null = null;
    act(() => {
      err = result.current.recordNeed([{ accountId: 'a', amount: 0 }], '2026-11-04');
    });
    expect(err).toBe('Aucun montant à retirer.');
    expect(setters.setAccounts).not.toHaveBeenCalled();
  });

  it('besoin d’aujourd’hui sans compte courant : simple retrait, « Annuler » remet le solde', () => {
    const { result, accountsWritten, lastToast } = setup(withAccounts(account('a')));
    let err: string | null = 'x';
    act(() => {
      err = result.current.recordNeed([{ accountId: 'a', amount: 40 }], '2026-11-04');
    });
    expect(err).toBeNull();
    expect(accountsWritten(0)[0]).toMatchObject({ totalAmount: 60 });
    act(() => lastToast().action!.onClick());
    expect(accountsWritten(1)[0]).toMatchObject({ totalAmount: 100 });
  });

  it('besoin futur : le retrait prévu est gardé, « Annuler » le retire', () => {
    const { result, setters, lastToast } = setup(withAccounts(account('a')));
    act(() => result.current.planNeed(plan));
    expect(setters.patchConfig).toHaveBeenLastCalledWith({ plannedWithdrawals: [plan] });
    act(() => lastToast().action!.onClick());
    expect(setters.patchConfig).toHaveBeenLastCalledWith({ plannedWithdrawals: undefined });
  });

  it('tâche du retrait prévu : inconnue, rien ; enregistrée puis annulée, le retrait revient', () => {
    const { result, setters, lastToast, accountsWritten, addToast } = setup(withPlans(plan));
    act(() => result.current.recordPlannedWithdrawal('inconnu'));
    act(() => result.current.deletePlannedWithdrawal('inconnu'));
    expect(addToast).not.toHaveBeenCalled();
    act(() => result.current.recordPlannedWithdrawal('p1'));
    expect(accountsWritten(0)[0]).toMatchObject({ totalAmount: 60 });
    expect(setters.patchConfig).toHaveBeenLastCalledWith({ plannedWithdrawals: undefined });
    act(() => lastToast().action!.onClick());
    expect(accountsWritten(1)[0]).toMatchObject({ totalAmount: 100 });
    // Le document du test n'a pas changé : le retrait prévu y est encore, rien à remettre.
    expect(setters.patchConfig).toHaveBeenCalledTimes(1);
  });

  it('tâche du retrait prévu refusée : message d’erreur, la tâche reste', () => {
    const big = { ...plan, lines: [{ accountId: 'a', amount: 500 }] };
    const { result, setters, lastToast } = setup(withPlans(big));
    act(() => result.current.recordPlannedWithdrawal('p1'));
    expect(lastToast()).toMatchObject({ kind: 'error' });
    expect(setters.patchConfig).not.toHaveBeenCalled();
  });

  it('tâche du retrait prévu dont le compte a été supprimé : message clair, la tâche reste', () => {
    const gone = { ...plan, lines: [{ accountId: 'parti', amount: 10 }] };
    const { result, setters, lastToast } = setup(withPlans(gone));
    act(() => result.current.recordPlannedWithdrawal('p1'));
    expect(lastToast()).toMatchObject({
      kind: 'error',
      message: "Ce compte n'existe plus : supprimez ce retrait prévu.",
    });
    expect(setters.patchConfig).not.toHaveBeenCalled();
  });

  it('retrait prévu supprimé, puis remis par « Annuler »', () => {
    const { result, setters, lastToast, rerender } = setup(withPlans(plan));
    act(() => result.current.deletePlannedWithdrawal('p1'));
    expect(setters.patchConfig).toHaveBeenLastCalledWith({ plannedWithdrawals: undefined });
    rerender({ d: withAccounts(account('a')) });
    act(() => lastToast().action!.onClick());
    expect(setters.patchConfig).toHaveBeenLastCalledWith({ plannedWithdrawals: [plan] });
  });

  it('taux : refus renvoyé ; appliqués puis annulés, avec le rappel de l’écran', () => {
    const av = account('av', { type: AccountType.ASSURANCE_VIE, interestRate: 2.6 });
    const { result, setters, lastToast, accountsWritten } = setup(withAccounts(av));
    let err: string | null = null;
    act(() => {
      err = result.current.applyRates({ groups: [], accounts: [{ accountId: 'av', rate: 99, date: '2026-11-04' }] });
    });
    expect(err).toEqual(expect.any(String));
    expect(setters.setAccounts).not.toHaveBeenCalled();
    const onUndo = vi.fn();
    act(() => {
      err = result.current.applyRates(
        { groups: [], accounts: [{ accountId: 'av', rate: 3, date: '2026-11-04' }] },
        onUndo,
      );
    });
    expect(err).toBeNull();
    expect(accountsWritten(0)[0]).toMatchObject({ interestRate: 3 });
    act(() => lastToast().action!.onClick());
    expect(accountsWritten(1)[0]).toMatchObject({ interestRate: 2.6 });
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  describe('clôture de l’année', () => {
    const av = account('av', { type: AccountType.ASSURANCE_VIE, interestRate: 2.6 });
    const noInput = { updates: [], rates: [], date: '2027-01-10' };

    it('rien saisi et pas d’objectif : « Rien à enregistrer. »', () => {
      const { result, addToast } = setup(withAccounts(av));
      let err: string | null = null;
      act(() => {
        err = result.current.recordYearClosing(noInput, null);
      });
      expect(err).toBe('Rien à enregistrer.');
      expect(addToast).not.toHaveBeenCalled();
    });

    it('taux illisible : le refus revient', () => {
      const { result, setters } = setup(withAccounts(av));
      let err: string | null = null;
      act(() => {
        err = result.current.recordYearClosing(
          { ...noInput, rates: [{ accountId: 'av', rate: 50 }] },
          { year: 2027, amount: 9000 },
        );
      });
      expect(err).toBe('Un taux doit être compris entre 0 et 20 %.');
      expect(setters.setAccounts).not.toHaveBeenCalled();
      expect(setters.patchConfig).not.toHaveBeenCalled();
    });

    it('objectif seul : enregistré, puis « Annuler » remet les objectifs d’avant', () => {
      const doc = { ...withAccounts(av), config: { ...emptyData().config, yearGoals: { '2026': 8000 } } };
      const { result, setters, lastToast } = setup(doc);
      let err: string | null = 'x';
      act(() => {
        err = result.current.recordYearClosing(noInput, { year: 2027, amount: 9000 });
      });
      expect(err).toBeNull();
      expect(setters.patchConfig).toHaveBeenLastCalledWith({ yearGoals: { '2026': 8000, '2027': 9000 } });
      expect(lastToast().message).toMatch(/^Objectif 2027 : 9\s000 €$/);
      act(() => lastToast().action!.onClick());
      expect(setters.patchConfig).toHaveBeenLastCalledWith({ yearGoals: { '2026': 8000 } });
      expect(setters.setAccounts).not.toHaveBeenCalled();
    });

    it('« Taux inchangé » et objectif retiré : une seule annonce, un seul « Annuler »', () => {
      const doc = { ...withAccounts(av), config: { ...emptyData().config, yearGoals: { '2027': 9000 } } };
      const { result, setters, lastToast, accountsWritten } = setup(doc);
      act(() => {
        result.current.recordYearClosing(
          { ...noInput, rates: [{ accountId: 'av', rate: 2.6 }] },
          { year: 2027, amount: null },
        );
      });
      expect(accountsWritten(0)[0]).toMatchObject({ rateReviewedAt: '2027-01-10' });
      expect(setters.patchConfig).toHaveBeenLastCalledWith({ yearGoals: undefined });
      expect(lastToast().message).toContain('Objectif 2027 retiré');
      act(() => lastToast().action!.onClick());
      expect(accountsWritten(1)[0].rateReviewedAt).toBeUndefined();
      expect(setters.patchConfig).toHaveBeenLastCalledWith({ yearGoals: { '2027': 9000 } });
    });

    it('0 € crédité seul : la réponse est gardée ; « Annuler » ne retire qu’elle', () => {
      const doc = {
        ...withAccounts(account('la')),
        config: { ...emptyData().config, yearClosings: { '2026': { checked: ['review'] } } },
      };
      const { result, setters, lastToast, rerender } = setup(doc);
      let err: string | null = 'x';
      act(() => {
        err = result.current.recordYearClosing({ ...noInput, noInterest: { year: 2026, accountIds: ['la'] } }, null);
      });
      expect(err).toBeNull();
      expect(setters.setAccounts).not.toHaveBeenCalled();
      expect(setters.patchConfig).toHaveBeenLastCalledWith({
        yearClosings: { '2026': { checked: ['review', 'no-interest:la'] } },
      });
      expect(lastToast().message).toBe('Aucun intérêt crédité sur 1 compte');
      // Une autre étape est cochée avant « Annuler » : elle reste.
      rerender({
        d: {
          ...doc,
          config: { ...doc.config, yearClosings: { '2026': { checked: ['review', 'no-interest:la', 'tax-return'] } } },
        },
      });
      act(() => lastToast().action!.onClick());
      expect(setters.patchConfig).toHaveBeenLastCalledWith({
        yearClosings: { '2026': { checked: ['review', 'tax-return'] } },
      });
    });

    it("solde déjà à jour, retapé à l'identique : accepté, rien à annuler", () => {
      const same = account('la', { balanceCheckedAt: '2027-01-05' });
      const { result, setters, lastToast } = setup(withAccounts(same));
      let err: string | null = 'x';
      act(() => {
        err = result.current.recordYearClosing(
          { ...noInput, updates: [{ accountId: 'la', date: '2026-12-31', owned: 100, parental: 0, confirm: true }] },
          null,
        );
      });
      expect(err).toBeNull();
      expect(setters.setAccounts).not.toHaveBeenCalled();
      expect(lastToast()).toMatchObject({ message: 'Solde déjà à jour', kind: 'success' });
      expect(lastToast().action).toBeUndefined();
    });

    it('supprimer un solde relu que la clôture a complété : la fenêtre annonce le nouveau solde', () => {
      const la = account('Livret A', {
        totalAmount: 290,
        ownedAmount: 290,
        movements: [
          { id: 'i', date: '2020-01-01', amount: 100, label: 'Solde initial', type: 'IN', tag: 'initial' },
          {
            id: 'c',
            date: '2026-12-31',
            amount: 150,
            label: 'Intérêts 2026',
            type: 'IN',
            kind: 'adjustment',
            tag: 'interest',
            groupId: 'g',
          },
          { id: 'r', date: '2027-01-05', amount: 190, label: 'Actualisation (+)', type: 'IN', tag: 'reading' },
          {
            id: 'b',
            date: '2027-01-05',
            amount: 150,
            label: 'Reprise sur le solde relu (-)',
            type: 'OUT',
            tag: 'reread',
            groupId: 'g',
            rereadOf: ['r'],
          },
        ],
      });
      const { result, dialog, lastToast, accountsWritten } = setup(withAccounts(la));
      act(() => result.current.deleteMovement('Livret A', 'r'));
      const asked = dialog.open.mock.calls[0][0];
      expect(asked.message).toMatch(
        /^« Actualisation \(\+\) » est un solde relu, que la clôture a complété le même jour : les deux lignes seront supprimées ensemble\. Le solde de Livret A passera à 250,00\s€\.$/,
      );
      act(() => asked.onConfirm!());
      expect(accountsWritten(0)[0]).toMatchObject({ totalAmount: 250 });
      expect(lastToast().message).toMatch(/^Mouvement supprimé \(2 lignes, solde : 250,00\s€\)$/);
      act(() => result.current.deleteMovement('Livret A', 'b'));
      expect(dialog.open.mock.calls).toHaveLength(1);
    });

    it('saisies sans objectif : le message de la commande seul', () => {
      const { result, setters, lastToast } = setup(withAccounts(av));
      act(() => {
        result.current.recordYearClosing({ ...noInput, rates: [{ accountId: 'av', rate: 3 }] }, null);
      });
      expect(lastToast().message).not.toContain('Objectif');
      expect(setters.patchConfig).not.toHaveBeenCalled();
    });
  });
});
