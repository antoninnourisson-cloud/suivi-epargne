// @vitest-environment jsdom
// Carte et fiche du prêt étudiant : vide, saisie contrôlée avec sa raison, aperçu, modification à
// partir d'aujourd'hui, retrait annulable. Montants inventés.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lazy, Suspense } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { StudentLoan } from '../../types';
import { ToastContext } from '../Toast';
import { LoanCard } from './LoanCard';
import { requestLoanSheet } from './loanSheetRequest';

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 11, 30, 12)); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

const loan: StudentLoan = { monthly: 310.45, nextOn: '2027-01-05', count: 10, parents: 4, reserve: 2000 };
const show = (l?: StudentLoan, suggestedReserve?: number) => {
  const onUpdate = vi.fn();
  const addToast = vi.fn();
  render(<ToastContext.Provider value={addToast}><LoanCard loan={l} suggestedReserve={suggestedReserve} owned={5000} onUpdate={onUpdate} /></ToastContext.Provider>);
  const field = (label: string | RegExp) => screen.getByLabelText(label) as HTMLInputElement;
  const type = (label: string | RegExp, value: string) => { fireEvent.focus(field(label)); fireEvent.change(field(label), { target: { value } }); fireEvent.blur(field(label)); };
  return { onUpdate, addToast, field, type, click: (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name })) };
};

describe('prêt étudiant', () => {
  it('aucun prêt : un bouton, puis une fiche qui dit ce qui manque', () => {
    const { onUpdate, click } = show();
    expect(screen.queryByTestId('loan')).toBeNull();
    click('Suivre un prêt étudiant');
    click('Ajouter le prêt');
    const dialog = screen.getByRole('dialog', { name: 'Votre prêt étudiant' });
    for (const why of ['Indiquez la mensualité prélevée.', 'Indiquez le jour du prochain prélèvement.', 'Un nombre entier, de 1 à 480.']) expect(within(dialog).getByText(why)).toBeTruthy();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('saisie complète : l\'aperçu dit la fin et le relais, puis tout est enregistré', () => {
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

  it('refus avec la raison : date passée, trop de mensualités aux parents, réserve plus grande que l\'épargne, montant illisible', () => {
    const { onUpdate, type, click } = show(loan);
    click('Modifier');
    type('Prochain prélèvement', '2026-12-29');
    type('Dont payées par vos parents', '11');
    type('Réservé au prêt (€)', '5000,01');
    click('Enregistrer');
    for (const why of ['Ce jour est passé : indiquez le prélèvement suivant.', 'Il ne reste que 10 mensualités.', /C'est plus que votre épargne \(5\s000\s€\)\./]) expect(screen.getByText(why)).toBeTruthy();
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

  it('des mois plus tard : la fiche part d\'aujourd\'hui ; retirer s\'annule', () => {
    vi.setSystemTime(new Date(2027, 5, 1, 12));
    const { onUpdate, addToast, click, field } = show(loan);
    expect(screen.getByTestId('loan').textContent).toMatch(/Le 5 juin 2027 : 310,45\s€, à votre charge\./);
    click('Modifier');
    expect([field('Prochain prélèvement').value, field('Mensualités restantes').value, field('Réservé au prêt (€)').value.replace(/\s/g, '')]).toEqual(['2027-06-05', '5', '1689,55']);
    click('Retirer');
    expect(onUpdate).toHaveBeenLastCalledWith(undefined);
    const toast = addToast.mock.calls[0][0] as { message: string; action: { onClick: () => void } };
    expect(toast.message).toBe('Prêt retiré');
    toast.action.onClick();
    expect(onUpdate).toHaveBeenLastCalledWith(loan);
  });

  it('prêt fini : dit quand, sans rien réclamer', () => {
    vi.setSystemTime(new Date(2027, 9, 6, 12));
    show(loan);
    expect(screen.getByTestId('loan').textContent).toMatch(/Dernière mensualité le 5 octobre 2027 : il ne reste rien à prélever\./);
  });

  it('demande venue de « Comptes › Parents » : la fiche s\'ouvre une seule fois, même si l\'affichage recommence', async () => {
    // Un voisin encore en chargement : React jette ce premier affichage, puis recommence.
    let load: () => void = () => {};
    const Neighbour = lazy(() => new Promise<{ default: React.FC }>(resolve => { load = () => resolve({ default: () => null }); }));
    requestLoanSheet();
    render(<Suspense fallback="Attente"><LoanCard suggestedReserve={950.3} owned={5000} onUpdate={vi.fn()} /><Neighbour /></Suspense>);
    expect(screen.queryByRole('dialog')).toBeNull();
    await act(async () => load());
    expect(screen.getByRole('dialog', { name: 'Votre prêt étudiant' })).toBeTruthy();
    cleanup();
    show(undefined, 950.3);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
