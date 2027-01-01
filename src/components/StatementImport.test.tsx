// @vitest-environment jsdom
// « Lire un relevé » : clé manquante, lecture, relecture (compte proposé, doublon décoché,
// contrôle du relevé), refus montré avant de valider, import par la commande.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StatementImport, type StatementImportProps } from './StatementImport';
import { AccountType, type SavingsAccount } from '../types';
import type { StatementData } from '../lib/statementImport';
import { StatementReadError } from '../services/statementReader';
import { localTodayISO } from '../lib/dates';

afterEach(cleanup);

const today = localTodayISO();
const livretA: SavingsAccount = {
  id: 'la',
  name: 'Livret A',
  institution: 'Banque',
  type: AccountType.LIVRET_A,
  totalAmount: 15200,
  ownedAmount: 8200,
  parentalCapital: 7000,
  balanceCheckedAt: '2020-01-01',
  movements: [{ id: 'e', date: today, amount: 320, label: 'Épargne du mois', type: 'IN' }],
};
const courant: SavingsAccount = {
  id: 'cc',
  name: 'Compte courant',
  institution: 'Banque',
  type: AccountType.COMPTE_COURANT,
  totalAmount: 3900,
  ownedAmount: 3900,
  parentalCapital: 0,
  movements: [],
};

const statement = (over: Partial<StatementData['accounts'][number]> = {}): StatementData => ({
  bank: 'Banque',
  periodStart: '2026-09-01',
  periodEnd: today,
  accounts: [
    {
      name: 'Livret A ···1234',
      openingBalance: 14880,
      closingBalance: 15350,
      closingDate: today,
      ignored: 1,
      movements: [
        { date: today, label: 'VIR EPARGNE DU MOIS', amount: 320, type: 'IN' },
        { date: today, label: 'VIR RECU PRIME', amount: 150, type: 'IN' },
      ],
      ...over,
    },
  ],
});

const setup = (props: Partial<StatementImportProps> = {}) => {
  const onClose = vi.fn();
  const onImport = vi.fn<StatementImportProps['onImport']>(() => null);
  const onOpenKeys = vi.fn();
  render(
    <StatementImport
      accounts={[livretA, courant]}
      geminiApiKey="k"
      onClose={onClose}
      onImport={onImport}
      onOpenKeys={onOpenKeys}
      {...props}
    />,
  );
  return { onClose, onImport, onOpenKeys };
};
const pickFile = () =>
  fireEvent.change(screen.getByTestId('statement-file'), {
    target: { files: [new File(['%PDF'], 'releve.pdf', { type: 'application/pdf' })] },
  });

describe('StatementImport', () => {
  it('« Noter ma paie ensuite » sans rien d autre à importer : la feuille se ferme, puis la suite s ouvre', async () => {
    const run = vi.fn();
    const { onClose, onImport } = setup({
      read: vi.fn(async () => statement({ name: 'Compte inconnu', closingBalance: undefined })),
      insights: (_data, { after, setAfter, onApplied }) => (
        <>
          <button
            type="button"
            onClick={() => setAfter(after ? null : { pay: { date: today, amount: 1, label: 'l' }, run })}
          >
            paie
          </button>
          <button type="button" onClick={() => onApplied(true)}>
            suivre
          </button>
        </>
      ),
    });
    pickFile();
    fireEvent.click(await screen.findByRole('button', { name: 'suivre' }));
    // Une ligne est déjà appliquée : on ferme, on n'annule plus.
    expect(screen.queryByRole('button', { name: 'Annuler' })).toBeNull();
    expect((screen.getByRole('button', { name: 'Importer' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'paie' }));
    fireEvent.click(screen.getByRole('button', { name: 'Noter la paie' }));
    expect(onImport).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
    expect(run).toHaveBeenCalled();
  });

  it('sans clé Gemini : un PDF le dit et mène aux Paramètres', async () => {
    const { onClose, onOpenKeys } = setup({ geminiApiKey: '' });
    expect(screen.getByText(/demande une clé Gemini/)).toBeTruthy();
    expect(screen.getByTestId('statement-file')).toBeTruthy();
    pickFile();
    await screen.findByRole('alert');
    fireEvent.click(screen.getAllByRole('button', { name: /Ajouter la clé Gemini/ })[0]);
    expect(onClose).toHaveBeenCalled();
    expect(onOpenKeys).toHaveBeenCalled();
  });

  it('sans clé Gemini : un fichier .ofx mène à la relecture, lu sur l appareil', async () => {
    const read = vi.fn();
    const { onImport } = setup({ geminiApiKey: '', read });
    const ofx = `<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>EUR<BANKACCTFROM><ACCTID>0001234567<ACCTTYPE>SAVINGS</BANKACCTFROM>
<BANKTRANLIST><STMTTRN><DTPOSTED>${today.replaceAll('-', '')}<TRNAMT>150.00<FITID>1<NAME>VIR RECU PRIME</STMTTRN></BANKTRANLIST>
<LEDGERBAL><BALAMT>15350.00<DTASOF>${today.replaceAll('-', '')}</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
    fireEvent.change(screen.getByTestId('statement-file'), { target: { files: [new File([ofx], 'releve.ofx')] } });
    await screen.findByRole('heading', { name: 'Relecture du relevé' });
    expect(read).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Compte dans Pécule'), { target: { value: 'la' } });
    expect((screen.getByRole('checkbox', { name: /VIR RECU PRIME/ }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Importer' }));
    expect(onImport).toHaveBeenCalledWith([
      {
        accountId: 'la',
        date: today,
        closingBalance: 15350,
        movements: [{ date: today, label: 'VIR RECU PRIME', amount: 150, type: 'IN' }],
      },
    ]);
  });

  it('CSV aux colonnes ambiguës : étape « Colonnes du fichier », puis relecture sans solde', async () => {
    const { onImport } = setup({ geminiApiKey: '' });
    const csv = `Date;Libellé;Total
${today.split('-').reverse().join('/')};VIR RECU PRIME;150,00
`;
    fireEvent.change(screen.getByTestId('statement-file'), {
      target: { files: [new File([csv], 'compte.csv', { type: 'text/csv' })] },
    });
    await screen.findByRole('heading', { name: 'Colonnes du fichier' });
    expect(screen.getByRole('region', { name: /Aperçu des trois premières lignes/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Choisissez');
    fireEvent.change(screen.getByLabelText('Montant'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    await screen.findByRole('heading', { name: 'Relecture du relevé' });
    expect(screen.getByText(/Nouveau solde non lu/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Compte dans Pécule'), { target: { value: 'cc' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /VIR RECU PRIME/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Importer' }));
    expect(onImport).toHaveBeenCalledWith([
      { accountId: 'cc', date: today, movements: [{ date: today, label: 'VIR RECU PRIME', amount: 150, type: 'IN' }] },
    ]);
  });

  it('solde qui ne s’additionne pas : dit une fois, case décochée ; solde juste : rien à vérifier, case cochée', async () => {
    const open = async (rows: string[]) => {
      setup({ geminiApiKey: '' });
      const csv = `Date;Libellé;Montant;Solde\n${rows.join('\n')}\n`;
      fireEvent.change(screen.getByTestId('statement-file'), {
        target: { files: [new File([csv], 'livret A.csv', { type: 'text/csv' })] },
      });
      await screen.findByLabelText('Compte dans Pécule');
      fireEvent.change(screen.getByLabelText('Compte dans Pécule'), { target: { value: 'la' } });
    };
    const day = (n: number) => `0${n}/12/2019`;
    const balanceBox = () => screen.getByRole('checkbox', { name: /Mettre le solde à jour/ }) as HTMLInputElement;
    await open([`${day(1)};A;-10,00;580,00`, `${day(5)};B;-20,00;500,00`]);
    expect(screen.getAllByText(/ne s'additionnent pas avec les opérations/)).toHaveLength(1);
    expect(balanceBox().checked).toBe(false);
    cleanup();
    await open([`${day(1)};A;-10,00;`, `${day(1)};B;-20,00;970,00`, `${day(5)};C;-20,00;950,00`]);
    expect(screen.queryByText(/ne s'additionnent pas/)).toBeNull();
    expect(balanceBox().parentElement!.textContent!.replace(/\s/g, ' ')).toContain('950,00 €');
  });

  it('fichier illisible : message en clair, sans quitter le choix', async () => {
    setup({ geminiApiKey: '' });
    fireEvent.change(screen.getByTestId('statement-file'), {
      target: { files: [new File(['bonjour'], 'releve.ofx')] },
    });
    expect((await screen.findByRole('alert')).textContent).toContain("n'est pas un relevé OFX");
    expect(screen.getByRole('button', { name: /Choisir le relevé/ })).toBeTruthy();
  });

  it('propose le compte, décoche le doublon, vérifie le relevé, puis importe', async () => {
    const read = vi.fn(async () => statement());
    const { onImport, onClose } = setup({ read });
    // Ce qui reste ici et ce qui part chez Google, avant de choisir (AUDIT-UX-05).
    expect(screen.getByText("Lu sur cet appareil, rien n'est envoyé.")).toBeTruthy();
    expect(screen.getByText(/^Envoyé à Google/).textContent).toMatch(/avec votre nom et vos numéros de compte\.$/);
    expect(screen.getByText(/jamais vers le serveur de Pécule/)).toBeTruthy();
    pickFile();
    await screen.findByRole('heading', { name: 'Relecture du relevé' });
    expect((screen.getByLabelText('Compte dans Pécule') as HTMLSelectElement).value).toBe('la');
    const dup = screen.getByRole('checkbox', { name: /VIR EPARGNE DU MOIS.*Déjà enregistrée/ }) as HTMLInputElement;
    const fresh = screen.getByRole('checkbox', { name: /VIR RECU PRIME/ }) as HTMLInputElement;
    expect(dup.checked).toBe(false);
    expect(fresh.checked).toBe(true);
    expect(screen.getByText(/Relevé complet/)).toBeTruthy();
    expect(screen.getByText(/1 ligne illisible écartée/)).toBeTruthy();
    expect(screen.getByText(/identique au relevé/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Importer' }));
    expect(onImport).toHaveBeenCalledWith([
      {
        accountId: 'la',
        date: today,
        closingBalance: 15350,
        movements: [{ date: today, label: 'VIR RECU PRIME', amount: 150, type: 'IN' }],
      },
    ]);
    expect(onClose).toHaveBeenCalled();
  });

  it('écart restant, « Tout décocher », relevé qui ne tombe pas juste', async () => {
    setup({ read: async () => statement({ openingBalance: 14000 }) });
    pickFile();
    await screen.findByRole('heading', { name: 'Relecture du relevé' });
    expect(screen.getByText(/ne tombe pas juste/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tout décocher' }));
    expect((screen.getByRole('checkbox', { name: /VIR RECU PRIME/ }) as HTMLInputElement).checked).toBe(false);
    expect(screen.getByText(/L'écart restant/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Cocher les nouvelles \(1\)/ }));
    expect((screen.getByRole('checkbox', { name: /VIR RECU PRIME/ }) as HTMLInputElement).checked).toBe(true);
    // Solde non repris : seules les opérations cochées.
    fireEvent.click(screen.getByRole('checkbox', { name: /Mettre le solde à jour/ }));
    expect(screen.getByText("Solde non repris : seule l'opération cochée est ajoutée.")).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: /VIR RECU PRIME/ }));
    expect(screen.getByText('Rien à importer pour ce compte.')).toBeTruthy();
  });

  it('montre le refus avant de valider : solde sous la part des parents', async () => {
    setup({ read: async () => statement({ closingBalance: 5000, openingBalance: undefined, movements: [] }) });
    pickFile();
    expect((await screen.findByRole('alert')).textContent).toContain('part de vos parents');
    expect((screen.getByRole('button', { name: 'Importer' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('« Ne pas importer » : rien à valider ; un compte choisi deux fois est signalé', async () => {
    const two: StatementData = {
      accounts: [...statement().accounts, { name: 'Livret A bis', closingBalance: 1, movements: [], ignored: 0 }],
    };
    setup({ read: async () => two });
    pickFile();
    await screen.findByRole('heading', { name: 'Relecture du relevé' });
    const selects = screen.getAllByLabelText('Compte dans Pécule') as HTMLSelectElement[];
    fireEvent.change(selects[1], { target: { value: 'la' } });
    expect(screen.getByText(/déjà choisi plus haut/)).toBeTruthy();
    fireEvent.change(selects[0], { target: { value: '' } });
    fireEvent.change(selects[1], { target: { value: '' } });
    expect((screen.getByRole('button', { name: 'Importer' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Choisissez au moins un compte/)).toBeTruthy();
    // Compte courant : rien de coché par défaut, solde repris.
    fireEvent.change(selects[0], { target: { value: 'cc' } });
    expect(screen.getByText(/Compte courant : par défaut/)).toBeTruthy();
    expect((screen.getByRole('checkbox', { name: /VIR RECU PRIME/ }) as HTMLInputElement).checked).toBe(false);
  });

  it('relevé plus ancien que le dernier solde vérifié : solde non repris par défaut, choix explicite possible', async () => {
    const checked: SavingsAccount = { ...livretA, balanceCheckedAt: '2021-07-15', movements: [] };
    const { onImport } = setup({
      accounts: [checked, courant],
      read: async () => ({
        periodEnd: '2021-06-30',
        accounts: [{ name: 'Livret A', closingBalance: 15000, closingDate: '2021-06-30', movements: [], ignored: 0 }],
      }),
    });
    expect(screen.getByText(/améliorer ses modèles/)).toBeTruthy();
    pickFile();
    await screen.findByRole('heading', { name: 'Relecture du relevé' });
    const box = screen.getByRole('checkbox', { name: /Mettre le solde à jour/ }) as HTMLInputElement;
    expect(box.checked).toBe(false);
    expect(screen.getByText(/avant votre dernier solde vérifié \(15\/07\/2021\)/)).toBeTruthy();
    expect(box.getAttribute('aria-describedby')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Importer' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(box);
    fireEvent.click(screen.getByRole('button', { name: 'Importer' }));
    expect(onImport).toHaveBeenCalledWith([
      { accountId: 'la', date: '2021-06-30', closingBalance: 15000, allowOlder: true, movements: [] },
    ]);
  });

  it("autre compte choisi : l'avertissement du compte d'avant disparaît", async () => {
    const checked: SavingsAccount = { ...livretA, balanceCheckedAt: '2021-07-15', movements: [] };
    setup({
      accounts: [checked, courant],
      read: async () => ({
        periodEnd: '2021-06-30',
        accounts: [{ name: 'Livret A', closingBalance: 15000, closingDate: '2021-06-30', movements: [], ignored: 0 }],
      }),
    });
    pickFile();
    await screen.findByRole('heading', { name: 'Relecture du relevé' });
    expect(screen.getByText(/avant votre dernier solde vérifié/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Compte dans Pécule'), { target: { value: 'cc' } });
    expect(screen.queryByText(/avant votre dernier solde vérifié/)).toBeNull();
    expect((screen.getByRole('checkbox', { name: /Mettre le solde à jour/ }) as HTMLInputElement).checked).toBe(true);
  });

  it('placement : opérations décochées par défaut, avec une explication', async () => {
    const pea: SavingsAccount = {
      id: 'pea',
      name: 'PEA',
      institution: 'Banque',
      type: AccountType.PEA,
      totalAmount: 10000,
      ownedAmount: 10000,
      parentalCapital: 0,
      totalDeposits: 9000,
      movements: [],
    };
    setup({
      accounts: [pea],
      read: async () => ({
        accounts: [
          {
            name: 'PEA',
            closingBalance: 10050,
            closingDate: today,
            ignored: 0,
            movements: [{ date: today, label: 'ACHAT 10 MSCI WORLD', amount: 1000, type: 'OUT' }],
          },
        ],
      }),
    });
    pickFile();
    await screen.findByRole('heading', { name: 'Relecture du relevé' });
    expect(screen.getByText(/Placement : par défaut, seul le solde est mis à jour/)).toBeTruthy();
    expect((screen.getByRole('checkbox', { name: /ACHAT 10 MSCI WORLD/ }) as HTMLInputElement).checked).toBe(false);
    expect(screen.getByText(/variation de valeur\)/)).toBeTruthy();
  });

  it("document illisible, erreur de clé, refus à l'enregistrement, « Autre relevé »", async () => {
    const read = vi
      .fn<(f: File) => Promise<StatementData>>()
      .mockResolvedValueOnce({ accounts: [] })
      .mockRejectedValueOnce(new StatementReadError('Gemini refuse la clé', 'key'))
      .mockResolvedValue(statement());
    const { onImport, onOpenKeys } = setup({ read });
    pickFile();
    expect((await screen.findByRole('alert')).textContent).toContain('Aucun compte lisible');
    pickFile();
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Gemini refuse la clé'));
    fireEvent.click(screen.getByRole('button', { name: /Ajouter la clé Gemini/ }));
    expect(onOpenKeys).toHaveBeenCalled();
    pickFile();
    await screen.findByRole('heading', { name: 'Relecture du relevé' });
    onImport.mockReturnValueOnce('Refusé par la commande');
    fireEvent.click(screen.getByRole('button', { name: 'Importer' }));
    expect(screen.getByRole('alert').textContent).toBe('Refusé par la commande');
    fireEvent.click(screen.getByRole('button', { name: 'Autre relevé' }));
    fireEvent.click(screen.getByRole('button', { name: 'Abandonner' }));
    expect(screen.getByRole('button', { name: /Choisir le relevé/ })).toBeTruthy();
  });

  it('fichier partagé vers Pécule : lu dès l’ouverture, une seule fois', async () => {
    const shared = new File(['%PDF'], 'releve-partage.pdf', { type: 'application/pdf' });
    const read = vi.fn(async () => statement());
    setup({ read, initialFile: shared });
    expect(await screen.findByRole('heading', { name: 'Relecture du relevé' })).toBeTruthy();
    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith(shared);
  });
});
