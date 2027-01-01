// @vitest-environment jsdom
// Ajout rapide : saisie protégée d'un toucher hors de la feuille, part des parents jamais
// retirable ni virée, virement entre deux comptes, libellés proposés, bouton d'ajout selon l'écran (téléphone / ordinateur).
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AccountType, type SavingsAccount } from '../types';
import { must } from '../lib/must';
import { QuickAddModal, type TransferRequest } from './QuickAddModal';
import { QuickAddFab, QuickAddNavButton, QuickAddPageButton, quickAddInPage, showQuickAddFab } from './QuickAddFab';
import { placeOf } from '../navigation';
import { Modal } from './Modal';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const accounts: SavingsAccount[] = [
  {
    id: 'la',
    name: 'Livret A',
    institution: 'B',
    type: AccountType.LIVRET_A,
    totalAmount: 15200,
    ownedAmount: 8200,
    parentalCapital: 7000,
    movements: [],
  },
  {
    id: 'ldds',
    name: 'LDDS',
    institution: 'B',
    type: AccountType.LDDS,
    totalAmount: 3000,
    ownedAmount: 3000,
    parentalCapital: 0,
    movements: [],
  },
];

const setup = () => {
  const onClose = vi.fn();
  const onSubmit = vi.fn();
  render(
    <QuickAddModal
      open
      fiscalConfig={DEFAULT_FISCAL_CONFIG}
      accounts={accounts}
      onClose={onClose}
      onSubmit={onSubmit}
    />,
  );
  const dialog = screen.getByRole('dialog', { name: 'Ajouter un mouvement' });
  const scrim = dialog.parentElement!;
  return { onClose, onSubmit, dialog, scrim };
};

describe('QuickAddModal', () => {
  it('formulaire vide : un toucher sur le voile ferme la feuille', () => {
    const { onClose, scrim } = setup();
    fireEvent.click(scrim);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('saisie commencée : le voile ne ferme plus, Échap et « Fermer » demandent d’abord', () => {
    const { onClose, scrim } = setup();
    fireEvent.change(screen.getByLabelText('Montant'), { target: { value: '42' } });
    fireEvent.click(scrim);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Continuer la saisie' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Abandonner' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('un libellé proposé suffit aussi à protéger la saisie', () => {
    const { onClose, scrim } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Cadeau' }));
    expect((screen.getByLabelText('Libellé (facultatif)') as HTMLInputElement).value).toBe('Cadeau');
    expect(screen.getByRole('button', { name: 'Cadeau' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(scrim);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('ajoute un dépôt (libellé par défaut) et retient le compte', () => {
    const { onSubmit, onClose } = setup();
    fireEvent.change(screen.getByLabelText('Compte'), { target: { value: 'ldds' } });
    fireEvent.change(screen.getByLabelText('Montant'), { target: { value: '123,5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    expect(onSubmit).toHaveBeenCalledWith('ldds', 123.5, 'IN', 'Dépôt', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
    expect(onClose).toHaveBeenCalled();
    expect(localStorage.getItem('quickadd_last_account')).toBe('ldds');
  });

  it('bouton « Ajouter » grisé : la raison est écrite et reliée au bouton', () => {
    setup();
    const add = screen.getByRole('button', { name: 'Ajouter' }) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    const why = () => document.getElementById(add.getAttribute('aria-describedby') ?? '')?.textContent;
    expect(why()).toMatch(/Indiquez un montant|Choisissez un compte/);
    fireEvent.change(screen.getByLabelText('Compte'), { target: { value: 'ldds' } });
    expect(why()).toBe('Indiquez un montant pour pouvoir ajouter.');
    fireEvent.change(screen.getByLabelText('Montant'), { target: { value: '10' } });
    expect(add.disabled).toBe(false);
    expect(add.getAttribute('aria-describedby')).toBeNull();
    expect(screen.queryByText(/pour pouvoir ajouter/)).toBeNull();

    // Date vidée (AUDIT-DATA-04) : bouton grisé et raison explicite « Choisissez une date… ».
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '' } });
    expect(add.disabled).toBe(true);
    expect(why()).toBe('Choisissez une date pour pouvoir ajouter.');
    expect(screen.getByRole('alert').textContent).toBe('Choisissez une date.');
  });

  it('une mise à jour des comptes reçue pendant la saisie ne vide ni le montant, ni le libellé, ni la date (AUDIT-BUG-19)', () => {
    const onSubmit = vi.fn();
    const { rerender } = render(
      <QuickAddModal
        open
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        accounts={accounts}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );
    fireEvent.change(screen.getByLabelText('Montant'), { target: { value: '300' } });
    fireEvent.change(screen.getByLabelText('Libellé (facultatif)'), { target: { value: 'Cadeau' } });
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-10-12' } });

    const syncedAccounts = accounts.map(a => ({
      ...a,
      ownedAmount: a.ownedAmount + 50,
      totalAmount: a.totalAmount + 50,
    }));
    rerender(
      <QuickAddModal
        open
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        accounts={syncedAccounts}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    expect((screen.getByLabelText('Montant') as HTMLInputElement).value.replace(/\s/g, ' ')).toBe('300');
    expect((screen.getByLabelText('Libellé (facultatif)') as HTMLInputElement).value).toBe('Cadeau');
    expect((screen.getByLabelText('Date') as HTMLInputElement).value).toBe('2026-10-12');
    const add = screen.getByRole('button', { name: 'Ajouter' }) as HTMLButtonElement;
    expect(add.disabled).toBe(false);
    fireEvent.click(add);
    expect(onSubmit).toHaveBeenCalledWith('la', 300, 'IN', 'Cadeau', '2026-10-12');
  });

  it('un retrait ne peut pas entamer la part des parents', () => {
    const { onSubmit } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Retrait' }));
    expect(screen.getByRole('group', { name: 'Type de mouvement' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Montant'), { target: { value: '9000' } });
    expect(screen.getByRole('alert').textContent).toMatch(/la part de vos parents ne peut pas être retirée/);
    const add = screen.getByRole('button', { name: 'Ajouter' }) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Montant'), { target: { value: '200' } });
    fireEvent.click(add);
    expect(onSubmit).toHaveBeenCalledWith('la', 200, 'OUT', 'Retrait', expect.any(String));
  });
});

describe('QuickAddModal, virement', () => {
  const setupTransfer = (props: Partial<Parameters<typeof QuickAddModal>[0]> = {}) => {
    const onClose = vi.fn();
    const onSubmit = vi.fn();
    const onTransfer = vi.fn<(r: TransferRequest) => string | null>(() => null);
    render(
      <QuickAddModal
        open
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        accounts={accounts}
        onClose={onClose}
        onSubmit={onSubmit}
        onTransfer={onTransfer}
        {...props}
      />,
    );
    return { onClose, onSubmit, onTransfer };
  };

  it('« Faire un virement » : la feuille s’ouvre sur Virement, compte d’arrivée à choisir (jamais le compte de départ)', () => {
    setupTransfer({ initialKind: 'TRANSFER' });
    expect(screen.getByRole('button', { name: 'Virement' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByLabelText('Libellé (facultatif)')).toBeNull();
    const from = screen.getByLabelText('Compte de départ') as HTMLSelectElement;
    const to = screen.getByLabelText("Compte d'arrivée") as HTMLSelectElement;
    expect(from.value).toBe('la');
    expect(to.value).toBe('');
    expect((to.querySelector('option[value="la"]') as HTMLOptionElement).disabled).toBe(true);
    const save = screen.getByRole('button', { name: 'Enregistrer le virement' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    expect(document.getElementById(save.getAttribute('aria-describedby') ?? '')?.textContent).toBe(
      "Choisissez le compte d'arrivée pour pouvoir enregistrer.",
    );
    // Le compte de départ choisi comme arrivée : l'arrivée est à rechoisir.
    fireEvent.change(to, { target: { value: 'ldds' } });
    fireEvent.change(from, { target: { value: 'ldds' } });
    expect(to.value).toBe('');
  });

  it('jamais au-delà de votre part ; enregistré : la feuille se ferme', () => {
    const { onTransfer, onClose, onSubmit } = setupTransfer();
    fireEvent.click(screen.getByRole('button', { name: 'Virement' }));
    fireEvent.change(screen.getByLabelText("Compte d'arrivée"), { target: { value: 'ldds' } });
    fireEvent.change(screen.getByLabelText('Montant'), { target: { value: '9000' } });
    expect(screen.getByRole('alert').textContent).toMatch(/la part de vos parents ne peut pas être retirée/);
    const save = screen.getByRole('button', { name: 'Enregistrer le virement' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Montant'), { target: { value: '500' } });
    fireEvent.click(save);
    expect(onTransfer).toHaveBeenCalledWith({
      sourceId: 'la',
      destId: 'ldds',
      amount: 500,
      date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('virement refusé par la commande : la raison est écrite, la feuille reste ouverte', () => {
    const { onTransfer, onClose } = setupTransfer({ initialKind: 'TRANSFER' });
    onTransfer.mockReturnValueOnce('Fonds insuffisants.');
    fireEvent.change(screen.getByLabelText("Compte d'arrivée"), { target: { value: 'ldds' } });
    fireEvent.change(screen.getByLabelText('Montant'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le virement' }));
    expect(screen.getByRole('alert').textContent).toMatch(/Fonds insuffisants/);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('un seul compte : pas de choix « Virement » (la feuille s’ouvre sur Dépôt)', () => {
    setupTransfer({ accounts: [accounts[0]], initialKind: 'TRANSFER' });
    expect(screen.queryByRole('button', { name: 'Virement' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Dépôt' }).getAttribute('aria-pressed')).toBe('true');
  });
});

describe('QuickAddModal, mode solo', () => {
  it('sans part des parents sur le compte, le refus ne parle pas des parents', () => {
    setup();
    fireEvent.change(screen.getByLabelText('Compte'), { target: { value: 'ldds' } });
    fireEvent.click(screen.getByRole('button', { name: 'Retrait' }));
    fireEvent.change(screen.getByLabelText('Montant'), { target: { value: '5000' } });
    const alert = screen.getByRole('alert').textContent ?? '';
    expect(alert).toMatch(/Le solde de ce compte est de 3\s000\s€ : impossible de retirer davantage\./);
    expect(alert).not.toMatch(/parents/);
  });
});

describe('Modal', () => {
  it('ferme au clic sur le voile par défaut, pas avec closeOnScrim={false}', () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <Modal open onClose={onClose} label="Boîte">
        <button type="button">Ok</button>
      </Modal>,
    );
    fireEvent.click(screen.getByRole('dialog', { name: 'Boîte' }).parentElement!);
    expect(onClose).toHaveBeenCalledTimes(1);
    rerender(
      <Modal open onClose={onClose} label="Boîte" closeOnScrim={false}>
        <button type="button">Ok</button>
      </Modal>,
    );
    fireEvent.click(screen.getByRole('dialog', { name: 'Boîte' }).parentElement!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('bouton d’ajout rapide', () => {
  it('flottant sur l’Accueil et les deux listes de Comptes ; nulle part où il cacherait un chiffre pour rien', () => {
    const views = ['update', 'subscriptions', 'donations', 'payslips', 'parental', 'settings'] as const;
    for (const v of [...views, 'pilot', 'wishes', 'history', 'yield', 'agenda', 'simulator', 'taxes'] as const)
      expect(showQuickAddFab(placeOf(v)), v).toBe(false);
    expect(showQuickAddFab({ screen: 'taxes', tab: 'calendar' })).toBe(false);
    for (const v of ['dashboard', 'accounts', 'journal', 'transfers'] as const)
      expect(showQuickAddFab(placeOf(v)), v).toBe(true);
    // Les deux listes ont le bouton dans leur en-tête ; l'Accueil n'a que celui qui flotte.
    expect(quickAddInPage(placeOf('accounts'))).toBe(true);
    expect(quickAddInPage(placeOf('journal'))).toBe(true);
    expect(quickAddInPage(placeOf('dashboard'))).toBe(false);
  });

  it('même nom partout : flottant et en-tête sur téléphone, menu sur ordinateur', () => {
    const onClick = vi.fn();
    render(
      <>
        <QuickAddFab scrollRef={{ current: document.body }} resetKey="dashboard" onClick={onClick} />
        <QuickAddPageButton onClick={onClick} />
        <QuickAddNavButton onClick={onClick} />
      </>,
    );
    const buttons = screen.getAllByRole('button', { name: 'Ajouter un mouvement' });
    expect(buttons.map(b => b.textContent?.trim())).toEqual(['', 'Mouvement', 'Ajouter un mouvement']);
    expect(buttons.map(b => b.className.includes('md:hidden'))).toEqual([true, true, false]);
    for (const b of buttons) fireEvent.click(b);
    expect(onClick).toHaveBeenCalledTimes(3);
  });
});

describe('QuickAddModal, « J’ai besoin d’argent »', () => {
  it('un lien sous Dépôt, Retrait et Virement (pas un quatrième choix) ouvre le retrait guidé', () => {
    const onOpenNeed = vi.fn();
    render(
      <QuickAddModal
        open
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        accounts={accounts}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        onTransfer={() => null}
        onOpenNeed={onOpenNeed}
      />,
    );
    expect(screen.getByRole('group', { name: 'Type de mouvement' }).querySelectorAll('button')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: "J'ai besoin d'argent : où le prendre ?" }));
    expect(onOpenNeed).toHaveBeenCalledTimes(1);
  });
  it('« J’ai avancé de l’argent » ouvre le pense-bête', () => {
    const onOpenAdvance = vi.fn();
    render(
      <QuickAddModal
        open
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        accounts={accounts}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        onOpenAdvance={onOpenAdvance}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: "J'ai avancé de l'argent : le noter" }));
    expect(onOpenAdvance).toHaveBeenCalledTimes(1);
  });
  it('absent sans gestionnaire', () => {
    render(
      <QuickAddModal
        open
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        accounts={accounts}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: /besoin d'argent|avancé/ })).toBeNull();
  });
});

describe('QuickAddModal : choix Envie', () => {
  const setupWish = (props: Partial<Parameters<typeof QuickAddModal>[0]> = {}) => {
    const onClose = vi.fn();
    const onSubmit = vi.fn();
    const onAddWish = vi.fn();
    render(
      <QuickAddModal
        open
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        accounts={accounts}
        onClose={onClose}
        onSubmit={onSubmit}
        onAddWish={onAddWish}
        wishCategories={['Maison', 'Livres']}
        {...props}
      />,
    );
    return { onClose, onSubmit, onAddWish };
  };
  const chooseWish = () => fireEvent.click(screen.getByRole('button', { name: 'Envie' }));

  it('sans gestionnaire : pas de choix « Envie »', () => {
    render(
      <QuickAddModal
        open
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        accounts={accounts}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Envie' })).toBeNull();
  });

  it('quatre choix ; Envie : nom (focus), prix, lien, catégories, ni compte, ni montant, ni date', () => {
    setupWish({ onTransfer: vi.fn(() => null) });
    expect(screen.getAllByRole('button', { name: /^(Dépôt|Retrait|Virement|Envie)$/ })).toHaveLength(4);
    expect(screen.getByRole('dialog', { name: 'Ajouter un mouvement' })).toBeTruthy();
    chooseWish();
    // Une envie n'est pas un mouvement : le titre le dit (AUDIT-UX-05).
    expect(screen.getByRole('dialog', { name: 'Ajouter une envie' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Ajouter une envie' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Envie' }).getAttribute('aria-pressed')).toBe('true');
    expect(document.activeElement).toBe(screen.getByLabelText('Nom'));
    expect((screen.getByLabelText('Prix (facultatif)') as HTMLInputElement).value).toBe('');
    expect(screen.getByLabelText('Lien (facultatif)')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Maison' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Livres' }).getAttribute('aria-pressed')).toBe('false');
    for (const l of ['Compte', 'Montant', 'Date', 'Libellé (facultatif)'])
      expect(screen.queryByLabelText(l)).toBeNull();
    expect(screen.queryByRole('button', { name: /besoin d'argent/ })).toBeNull();
  });

  it('prix « 1.049 » : « Ajouter » est inactif et dit pourquoi, l’envie ne part pas sans son prix', () => {
    const { onAddWish } = setupWish();
    chooseWish();
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Aspirateur' } });
    const price = screen.getByLabelText('Prix (facultatif)');
    fireEvent.focus(price);
    fireEvent.change(price, { target: { value: '1.049' } });
    fireEvent.blur(price);
    const add = screen.getByRole('button', { name: 'Ajouter' }) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    expect(screen.getByText("Corrigez le prix pour pouvoir l'ajouter.")).toBeTruthy();
    fireEvent.focus(price);
    fireEvent.change(price, { target: { value: '1 049' } });
    fireEvent.blur(price);
    fireEvent.click(add);
    expect(onAddWish).toHaveBeenCalledWith(expect.objectContaining({ name: 'Aspirateur', price: 1049 }));
  });

  it('ouverte sur Envie (?action=wish) : le focus est sur le nom', () => {
    setupWish({ initialKind: 'WISH' });
    expect(screen.getByRole('button', { name: 'Envie' }).getAttribute('aria-pressed')).toBe('true');
    expect(document.activeElement).toBe(screen.getByLabelText('Nom'));
  });

  it('le nom est obligatoire : bouton grisé avec sa raison', () => {
    const { onAddWish } = setupWish({ initialKind: 'WISH' });
    const add = screen.getByRole('button', { name: 'Ajouter' }) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    expect(document.getElementById(add.getAttribute('aria-describedby') ?? '')?.textContent).toBe(
      "Donnez un nom à l'envie pour pouvoir l'ajouter.",
    );
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: '   ' } });
    expect(add.disabled).toBe(true);
    fireEvent.click(add);
    expect(onAddWish).not.toHaveBeenCalled();
  });

  it('nom seul : envie sans prix ni date de prix, première catégorie, feuille fermée', () => {
    const { onAddWish, onClose, onSubmit } = setupWish({ initialKind: 'WISH' });
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: '  Valise cabine ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    expect(onAddWish).toHaveBeenCalledTimes(1);
    const w = onAddWish.mock.calls[0][0];
    expect(w).toEqual({ id: expect.any(String), name: 'Valise cabine', category: 'Maison' });
    expect('price' in w || 'priceDate' in w || 'url' in w).toBe(false);
    expect(onClose).toHaveBeenCalledOnce();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("avec prix, lien et catégorie : la date du prix est aujourd'hui, le lien est complété en https", () => {
    const { onAddWish } = setupWish({ initialKind: 'WISH' });
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Roman' } });
    fireEvent.change(screen.getByLabelText('Prix (facultatif)'), { target: { value: '12,5' } });
    fireEvent.change(screen.getByLabelText('Lien (facultatif)'), { target: { value: 'exemple.fr/roman' } });
    fireEvent.click(screen.getByRole('button', { name: 'Livres' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    expect(onAddWish).toHaveBeenCalledWith({
      id: expect.any(String),
      name: 'Roman',
      category: 'Livres',
      price: 12.5,
      url: 'https://exemple.fr/roman',
      priceDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
  });

  it("un lien qui n'est pas en http ou https est refusé : rien n'est enregistré", () => {
    const { onAddWish, onClose } = setupWish({ initialKind: 'WISH' });
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Roman' } });
    fireEvent.change(screen.getByLabelText('Lien (facultatif)'), { target: { value: 'javascript:alert(1)' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    expect(screen.getByText('Le lien doit commencer par http:// ou https://.')).toBeTruthy();
    expect(onAddWish).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('saisie commencée : le voile ne ferme plus la feuille', () => {
    const { onClose } = setupWish({ initialKind: 'WISH' });
    const scrim = screen.getByRole('dialog', { name: 'Ajouter une envie' }).parentElement!;
    fireEvent.click(scrim);
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Roman' } });
    fireEvent.click(scrim);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('les autres choix ne changent pas : un dépôt reste un dépôt, sans passer par les envies', () => {
    const { onSubmit, onAddWish } = setupWish();
    chooseWish();
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Roman' } });
    fireEvent.click(screen.getByRole('button', { name: 'Dépôt' }));
    expect(screen.queryByLabelText('Nom')).toBeNull();
    fireEvent.change(screen.getByLabelText('Montant'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    expect(onSubmit).toHaveBeenCalledWith('la', 20, 'IN', 'Dépôt', expect.any(String));
    expect(onAddWish).not.toHaveBeenCalled();
  });

  describe('retrait sur un PEA : la banque ferme un plan de moins de 5 ans (AUDIT-FIN-35)', () => {
    const CLOSES = /ce retrait le ferme/;
    const show = (openingDate?: string) => {
      const pea = { ...must(accounts[1], 'un compte'), id: 'pea', name: 'PEA', type: AccountType.PEA, openingDate };
      render(
        <QuickAddModal
          open
          fiscalConfig={DEFAULT_FISCAL_CONFIG}
          accounts={[pea, must(accounts[1], 'un compte')]}
          onClose={vi.fn()}
          onSubmit={vi.fn()}
          onTransfer={vi.fn()}
        />,
      );
      fireEvent.change(screen.getByLabelText('Montant'), { target: { value: '1000' } });
    };
    const choose = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    const yearsAgo = (n: number) => `${new Date().getFullYear() - n}-01-01`;

    it('moins de 5 ans : dit pour un retrait et un virement, jamais pour un dépôt ; tout le solde en un geste', () => {
      show(yearsAgo(2));
      expect(screen.queryByText(CLOSES)).toBeNull();
      choose('Virement');
      expect(screen.getByText(CLOSES)).toBeTruthy();
      choose('Retrait');
      expect(screen.getByText(CLOSES).textContent).toMatch(/^Ce PEA a moins de 5 ans/);
      fireEvent.click(screen.getByRole('button', { name: /^Retirer tout le solde/ }));
      expect((screen.getByLabelText('Montant') as HTMLInputElement).value.replace(/\s/g, '')).toMatch(/^3000/);
      expect(screen.queryByRole('button', { name: /^Retirer tout le solde/ })).toBeNull();
    });
    it('plus de 5 ans : rien à dire ; date d’ouverture inconnue : au conditionnel', () => {
      show(yearsAgo(6));
      choose('Retrait');
      expect(screen.queryByText(CLOSES)).toBeNull();
      cleanup();
      show();
      choose('Retrait');
      expect(screen.getByText(CLOSES).textContent).toMatch(/^Si ce PEA a moins de 5 ans/);
    });
  });
});
