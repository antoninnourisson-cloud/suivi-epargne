// @vitest-environment jsdom
// Carte et fiche du prêt étudiant : vide, saisie contrôlée avec sa raison, aperçu, modification à
// partir d'aujourd'hui, retrait annulable. Montants inventés.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lazy, Suspense, useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AccountType, type GlobalAppData, type StudentLoan } from '../../types';
import { emptyData } from '../../lib/schema';
import { ToastContext } from '../Toast';
import { readLoanDocument } from '../../services/captureReader';
import { LoanCard } from './LoanCard';
import { requestLoanSheet } from './loanSheetRequest';

vi.mock('../../services/captureReader', async original => ({
  ...(await original<typeof import('../../services/captureReader')>()),
  readLoanDocument: vi.fn(),
}));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 30, 12));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const loan: StudentLoan = { monthly: 310.45, nextOn: '2027-01-05', count: 10, parents: 4, reserve: 2000 };
const show = (
  l?: StudentLoan,
  suggestedReserve?: number,
  current: () => StudentLoan | undefined = () => l,
  owned = 5000,
) => {
  const onUpdate = vi.fn();
  const addToast = vi.fn();
  render(
    <ToastContext.Provider value={addToast}>
      <LoanCard loan={l} suggestedReserve={suggestedReserve} owned={owned} onUpdate={onUpdate} current={current} />
    </ToastContext.Provider>,
  );
  const field = (label: string | RegExp) => screen.getByLabelText(label) as HTMLInputElement;
  const type = (label: string | RegExp, value: string) => {
    fireEvent.focus(field(label));
    fireEvent.change(field(label), { target: { value } });
    fireEvent.blur(field(label));
  };
  return {
    onUpdate,
    addToast,
    field,
    type,
    click: (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name })),
  };
};

describe('mensualité à votre charge', () => {
  const data = (over: Partial<GlobalAppData> = {}): GlobalAppData => {
    const d = emptyData();
    const livret = {
      id: 'la',
      name: 'Livret A',
      type: AccountType.LIVRET_A,
      institution: 'B',
      totalAmount: 5000,
      ownedAmount: 5000,
      parentalCapital: 0,
      movements: [],
    };
    return {
      ...d,
      accounts: [livret],
      config: { ...d.config, paydayDay: 27, leisureBudget: 400 },
      pays: [{ id: 'p', receivedOn: '2026-12-24', savingsMonth: '2027-01', amount: 2000, lines: [], done: {} }],
      ...over,
    };
  };
  const mine: StudentLoan = { ...loan, parents: undefined };
  it('choix de la paie ou de la réserve, avec le conseil et le virement à faire', () => {
    const onUpdate = vi.fn();
    const { rerender } = render(
      <LoanCard loan={mine} owned={5000} onUpdate={onUpdate} current={() => undefined} data={data()} />,
    );
    const group = screen.getByRole('group', { name: 'Payer la mensualité de janvier 2027' });
    expect(within(group).getByRole('button', { name: 'Avec ma paie' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText(/^Votre paie peut la payer/)).toBeTruthy();
    fireEvent.click(within(group).getByRole('button', { name: 'Avec la réserve' }));
    const next = onUpdate.mock.lastCall![0] as StudentLoan;
    expect(next.fromReserve).toEqual(['2027-01']);
    rerender(<LoanCard loan={next} owned={5000} onUpdate={onUpdate} current={() => undefined} data={data()} />);
    expect(screen.getByText(/^Avant le 5 janvier, virez 310,45\s€ de votre réserve/)).toBeTruthy();
  });

  it("réserve plus petite qu'une mensualité : aucun choix à faire", () => {
    render(
      <LoanCard
        loan={{ ...mine, reserve: 100 }}
        owned={5000}
        onUpdate={vi.fn()}
        current={() => undefined}
        data={data()}
      />,
    );
    expect(screen.queryByRole('group')).toBeNull();
  });

  it('charge du même montant : prévient que le prêt serait compté deux fois', () => {
    render(
      <LoanCard
        loan={mine}
        owned={5000}
        onUpdate={vi.fn()}
        current={() => undefined}
        data={data({ expenses: [{ id: 'e', name: 'Banque', amount: 310.45 }] })}
      />,
    );
    expect(screen.getByText(/« Banque » a le même montant/)).toBeTruthy();
  });
});

describe('prêt étudiant', () => {
  it('aucun prêt : un bouton, puis une fiche qui dit ce qui manque', () => {
    const { onUpdate, click } = show();
    expect(screen.queryByTestId('loan')).toBeNull();
    click('Suivre un prêt étudiant');
    click('Ajouter le prêt');
    const dialog = screen.getByRole('dialog', { name: 'Votre prêt étudiant' });
    for (const why of [
      'Indiquez la mensualité prélevée.',
      'Indiquez le jour du prochain prélèvement.',
      'Un nombre entier, de 1 à 480.',
    ])
      expect(within(dialog).getByText(why)).toBeTruthy();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("saisie complète : l'aperçu dit la fin et le relais, puis tout est enregistré", () => {
    const { onUpdate, type, click, field } = show(undefined, 2000);
    click('Suivre un prêt étudiant');
    expect(field('Réservé au prêt (€)').value.replace(/\s/g, '')).toBe('2000');
    type('Mensualité (€)', '310,45');
    type('Prochain prélèvement', '2027-01-05');
    type('Mensualités restantes', '10');
    type('Dont payées par vos parents', '4');
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toMatch(/3\s104,50\s€ à prélever, jusqu'au 5 octobre 2027\./);
    expect(dialog.textContent).toMatch(/Vous prenez le relais en mai 2027\./);
    click('Ajouter le prêt');
    expect(onUpdate).toHaveBeenCalledWith(loan);
  });

  it("refus avec la raison : date passée, trop de mensualités aux parents, réserve plus grande que l'épargne, montant illisible", () => {
    const { onUpdate, type, click } = show(loan);
    click('Modifier');
    type('Prochain prélèvement', '2026-12-29');
    type('Dont payées par vos parents', '11');
    type('Réservé au prêt (€)', '5000,01');
    click('Enregistrer');
    for (const why of [
      'Ce jour est passé : indiquez le prélèvement suivant.',
      'Il ne reste que 10 mensualités.',
      /C'est plus que votre épargne \(5\s000\s€\)\./,
    ])
      expect(screen.getByText(why)).toBeTruthy();
    type('Mensualité (€)', '1.310');
    click('Enregistrer');
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('carte : ce qui reste, qui paie la prochaine, ce que la réserve couvre', () => {
    show(loan);
    const card = screen.getByTestId('loan');
    expect(card.textContent).toMatch(/3\s104,50\s€/);
    expect(card.textContent).toMatch(/10 mensualités, la dernière le 5 octobre 2027/);
    expect(card.textContent).toMatch(/Le 5 janvier 2027 : 310,45\s€, payés par vos parents\./);
    expect(card.textContent).toMatch(/Réservé au prêt : 2\s000\s€/);
    expect(card.textContent).toMatch(/il restera 137,30\s€/);
  });

  it("des mois plus tard : la fiche part d'aujourd'hui ; retirer s'annule", () => {
    vi.setSystemTime(new Date(2027, 5, 1, 12));
    const { onUpdate, addToast, click, field } = show(loan);
    expect(screen.getByTestId('loan').textContent).toMatch(
      /Le 5 juin 2027 : 310,45\s€, prélevés sur votre compte courant\./,
    );
    click('Modifier');
    expect([
      field('Prochain prélèvement').value,
      field('Mensualités restantes').value,
      field('Réservé au prêt (€)').value.replace(/\s/g, ''),
    ]).toEqual(['2027-06-05', '5', '1689,55']);
    click('Retirer');
    expect(onUpdate).toHaveBeenLastCalledWith(undefined);
    expect(addToast.mock.calls[0][0]).toMatchObject({ message: 'Prêt retiré', action: { label: 'Annuler' } });
    expect(onUpdate).toHaveBeenCalledTimes(1);
  });

  it("« Annuler » garde le choix fait depuis, et refuse d'effacer une autre modification", () => {
    let now: StudentLoan | undefined = loan;
    const { onUpdate, addToast, click, type } = show(loan, undefined, () => now);
    click('Modifier');
    type('Réservé au prêt (€)', '1500');
    click('Enregistrer');
    const saved = onUpdate.mock.lastCall![0] as StudentLoan;
    expect(saved.reserve).toBe(1500);
    const undo = (addToast.mock.calls[0][0] as { action: { onClick: () => void } }).action.onClick;
    // Entre-temps, une mensualité passée « avec la réserve » : elle reste après l'annulation.
    now = { ...saved, fromReserve: ['2027-05'] };
    undo();
    expect(onUpdate).toHaveBeenLastCalledWith({ ...loan, fromReserve: ['2027-05'] });
    now = { ...saved, monthly: 320 };
    const calls = onUpdate.mock.calls.length;
    undo();
    expect(onUpdate).toHaveBeenCalledTimes(calls);
    expect(addToast).toHaveBeenLastCalledWith({
      message: 'Le prêt a changé depuis : modifiez-le à la main.',
      kind: 'error',
    });
  });

  it('épargne passée sous la somme réservée : la carte le dit, avec quoi faire', () => {
    show(loan, undefined, undefined, 200);
    const card = screen.getByTestId('loan');
    expect(card.textContent).toMatch(
      /Vous aviez réservé 2\s000\s€, mais votre épargne disponible est de 200\s€\. Corrigez la somme avec « Modifier »\./,
    );
    expect(card.textContent).toMatch(/Réservé au prêt : 200\s€/);
  });

  it("ajouter puis retirer : la carte change de place, elle revient à l'écran avec le focus", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    // Comme au Pilotage : en bas sans prêt, plus haut avec un prêt.
    const Screen: React.FC = () => {
      const [l, setL] = useState<StudentLoan | undefined>();
      const slot = <LoanCard loan={l} owned={5000} onUpdate={setL} current={() => l} />;
      return (
        <>
          {l && <div>{slot}</div>}
          <p>Réglages</p>
          {!l && slot}
        </>
      );
    };
    render(<Screen />);
    const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    const type = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    click('Suivre un prêt étudiant');
    type('Mensualité (€)', '310,45');
    type('Prochain prélèvement', '2027-01-05');
    type('Mensualités restantes', '10');
    click('Ajouter le prêt');
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Prêt étudiant'));
    click('Modifier');
    click('Retirer');
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Suivre un prêt étudiant' })),
    );
  });

  it("capital et taux : facultatifs, jamais l'un sans l'autre, et ils doivent expliquer la mensualité", () => {
    const { onUpdate, type, click, field } = show({ monthly: 256.14, nextOn: '2027-01-05', count: 24 });
    click('Modifier');
    type('Capital restant dû (€)', '6000');
    click('Enregistrer');
    expect(screen.getByText('Indiquez aussi le taux, ou videz le capital.')).toBeTruthy();
    expect(onUpdate).not.toHaveBeenCalled();
    type('Taux du prêt (%)', '1,2');
    expect(screen.getByText(/^Assurance et frais : environ 3\s€ par mois\.$/)).toBeTruthy();
    type('Capital restant dû (€)', '60000');
    click('Enregistrer');
    expect(
      screen.getByText(/^Avec ce capital et ce taux, une mensualité ferait 2\s531,37\s€, pas 256,14\s€/),
    ).toBeTruthy();
    type('Capital restant dû (€)', '6000');
    click('Enregistrer');
    expect(onUpdate).toHaveBeenCalledWith({
      monthly: 256.14,
      nextOn: '2027-01-05',
      count: 24,
      capital: 6000,
      rate: 1.2,
    });
    expect(field).toBeTruthy();
  });

  it('vider le capital et le taux les retire du prêt', () => {
    const { onUpdate, type, click } = show({
      monthly: 256.14,
      nextOn: '2027-01-05',
      count: 24,
      capital: 6000,
      rate: 1.2,
    });
    click('Modifier');
    type('Capital restant dû (€)', '');
    type('Taux du prêt (%)', '');
    click('Enregistrer');
    expect(onUpdate).toHaveBeenCalledWith({ monthly: 256.14, nextOn: '2027-01-05', count: 24 });
  });

  it('des mois plus tard : les chiffres recalculés par Pécule ne se refusent pas eux-mêmes', () => {
    // 10 000 € à 1,4 % en 48 fois ; trois ans après, le capital recalculé s'écarte un peu de celui de la banque.
    const { onUpdate, click, type } = show({
      monthly: 213.49,
      nextOn: '2024-01-05',
      count: 48,
      capital: 10000,
      rate: 1.4,
    });
    click('Modifier');
    type('Réservé au prêt (€)', '1000');
    click('Enregistrer');
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ monthly: 213.49, rate: 1.4, reserve: 1000 }));
    cleanup();
    // Un chiffre changé à la main reste contrôlé.
    const again = show({ monthly: 213.49, nextOn: '2024-01-05', count: 48, capital: 10000, rate: 1.4 });
    again.click('Modifier');
    again.type('Taux du prêt (%)', '9');
    again.click('Enregistrer');
    expect(again.onUpdate).not.toHaveBeenCalled();
  });

  it('taux de 0 : il reste lisible dans le champ, et se retire du premier coup', () => {
    const { onUpdate, click, type, field } = show({
      monthly: 250,
      nextOn: '2027-01-05',
      count: 24,
      capital: 6000,
      rate: 0,
    });
    click('Modifier');
    fireEvent.focus(field('Taux du prêt (%)'));
    expect(field('Taux du prêt (%)').value).toBe('0');
    type('Taux du prêt (%)', '');
    type('Capital restant dû (€)', '');
    click('Enregistrer');
    expect(onUpdate).toHaveBeenCalledWith({ monthly: 250, nextOn: '2027-01-05', count: 24 });
  });

  it("tableau d'amortissement lu : la fiche se remplit, garde vos parents et la réserve, et dit quoi vérifier", async () => {
    vi.mocked(readLoanDocument)
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        borrowed: 6000,
        rate: 1.2,
        rows: Array.from({ length: 24 }, (_, i) => ({
          date: `${2027 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-05`,
          amount: 256.14,
          left: i === 23 ? 0 : 6000 - 250 * (i + 1),
        })).filter((_, i) => i !== 6),
      });
    const onUpdate = vi.fn();
    render(<LoanCard loan={loan} owned={5000} onUpdate={onUpdate} current={() => loan} geminiApiKey="cle-de-test" />);
    const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    click('Modifier');
    click("Lire le tableau d'amortissement");
    fireEvent.change(screen.getByTestId('capture-file'), {
      target: { files: [new File(['%PDF'], 'tableau.pdf', { type: 'application/pdf' })] },
    });
    click('Lire le document');
    // Rien de lisible : la raison, et la fiche n'est pas touchée.
    expect((await screen.findByRole('alert')).textContent).toMatch(/^Aucune échéance lisible/);
    click('Lire le document');
    const status = await screen.findByText(/Fiche remplie d'après le document/);
    expect(status.parentElement!.textContent).toMatch(/Des échéances semblent manquer/);
    const value = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;
    expect([
      value('Mensualité (€)'),
      value('Mensualités restantes'),
      value('Prochain prélèvement'),
      value('Dont payées par vos parents'),
      value('Réservé au prêt (€)').replace(/\s/g, ''),
    ]).toEqual(['256,14', '23', '2027-01-05', '4', '2000']);
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('prêt fini : dit quand, sans rien réclamer', () => {
    vi.setSystemTime(new Date(2027, 9, 6, 12));
    show(loan);
    expect(screen.getByTestId('loan').textContent).toMatch(
      /Dernière mensualité le 5 octobre 2027 : il ne reste rien à prélever\./,
    );
  });

  it("demande venue de « Comptes › Parents » : la fiche s'ouvre une seule fois, même si l'affichage recommence", async () => {
    // Un voisin encore en chargement : React jette ce premier affichage, puis recommence.
    let load: () => void = () => {};
    const Neighbour = lazy(
      () =>
        new Promise<{ default: React.FC }>(resolve => {
          load = () => resolve({ default: () => null });
        }),
    );
    requestLoanSheet();
    render(
      <Suspense fallback="Attente">
        <LoanCard suggestedReserve={950.3} owned={5000} onUpdate={vi.fn()} current={() => undefined} />
        <Neighbour />
      </Suspense>,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    await act(async () => load());
    expect(screen.getByRole('dialog', { name: 'Votre prêt étudiant' })).toBeTruthy();
    cleanup();
    show(undefined, 950.3);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
