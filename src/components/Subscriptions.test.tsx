// @vitest-environment jsdom
// Abonnements : après une suppression, le focus va sur l'abonnement voisin, puis sur le champ
// « Nom de l'abonnement » quand la liste est vide (WCAG 2.4.3), jamais sur <body>.
import { describe, it, expect, afterEach, vi } from 'vitest';
import React, { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Subscription } from '../types';
import { Subscriptions } from './Subscriptions';

afterEach(cleanup);

const sub = (id: string, name: string, amount: number): Subscription => ({
  id,
  name,
  amount,
  debitAccount: '',
  frequency: 'monthly',
  anchorDate: '2026-01-05',
  active: true,
});

const Harness: React.FC<{ initial: Subscription[] }> = ({ initial }) => {
  const [list, setList] = useState(initial);
  return <Subscriptions subscriptions={list} onUpdate={setList} />;
};

describe('Abonnements', () => {
  it('suppression : focus sur l’abonnement voisin, puis sur le champ du nom', async () => {
    render(<Harness initial={[sub('a', 'Musique', 10), sub('b', 'Vidéo', 12)]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer Musique' }));
    expect(screen.queryByText('Musique')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Modifier Vidéo' })));
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer Vidéo' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Nom de l'abonnement")));
  });
});

describe('Abonnement partagé et paiement en plusieurs fois', () => {
  const flat = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ');
  const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const submit = () => fireEvent.click(screen.getByRole('button', { name: "Ajouter l'abonnement" }));

  it('un loyer à trois : le prélèvement entier dans la liste, ma part dans le budget', () => {
    render(<Harness initial={[]} />);
    fill("Nom de l'abonnement", 'Loyer');
    fill('Montant', '1050');
    fill("Votre part, si c'est partagé (facultatif)", '1200');
    submit();
    expect(screen.getByRole('alert').textContent).toMatch(/plus petite que le montant prélevé/);
    fill("Votre part, si c'est partagé (facultatif)", '350');
    submit();
    const row = screen.getAllByRole('listitem')[0];
    expect(flat(row.textContent)).toMatch(/Loyer.*votre part : 350/);
    expect(flat(row.textContent)).toMatch(/1 050/);
    expect(flat(screen.getByText('Mensuels').parentElement!.textContent)).toMatch(/^Mensuels350 € \/mois/);
  });

  it('quatre fois : ce qui reste et la date de fin ; un nombre impossible est refusé', () => {
    render(<Harness initial={[]} />);
    fill("Nom de l'abonnement", 'Téléphone');
    fill('Montant', '62');
    fill('Payé en plusieurs fois (facultatif)', '1');
    submit();
    expect(screen.getByRole('alert').textContent).toMatch(/entre 2 et 60/);
    fill('Payé en plusieurs fois (facultatif)', '4');
    expect(screen.getByLabelText('Date du premier prélèvement')).toBeTruthy();
    submit();
    expect(flat(screen.getAllByRole('listitem')[0].textContent)).toMatch(
      /4 fois, encore 4, fini le \d{2}\/\d{2}\/\d{4}/,
    );
  });

  it('fini : « Terminé », hors du budget', () => {
    render(<Harness initial={[{ ...sub('t', 'Vélo', 50), anchorDate: '2025-01-05', payments: 3 }]} />);
    expect(screen.getByText('Terminé')).toBeTruthy();
    expect(screen.queryByText('Mensuels')).toBeNull();
  });
});

describe('Abonnements : app ouverte plusieurs jours, préavis', () => {
  const flat = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ');
  const yearly = (over: Partial<Subscription>): Subscription => ({
    ...sub('a', 'Assurance', 300),
    frequency: 'yearly',
    ...over,
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('trois jours plus tard : la liste et la date préremplie suivent, une date choisie reste (AUDIT-TIME-07)', () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 24, 12) });
    render(<Harness initial={[{ ...sub('a', 'Musique', 10), anchorDate: '2026-11-29' }]} />);
    const date = () => (screen.getByLabelText("Date d'un prélèvement") as HTMLInputElement).value;
    const row = () => flat(screen.getAllByRole('listitem')[0].textContent);
    const wake = (day: number) =>
      act(() => {
        vi.setSystemTime(new Date(2026, 11, day, 9));
        window.dispatchEvent(new Event('focus'));
      });
    expect(row()).toContain('dans 5 jours');
    expect(date()).toBe('2026-12-24');
    wake(27);
    expect(row()).toContain('dans 2 jours');
    expect(date()).toBe('2026-12-27');
    fireEvent.change(screen.getByLabelText("Date d'un prélèvement"), { target: { value: '2026-12-15' } });
    wake(28);
    expect(date()).toBe('2026-12-15');
  });

  it('dernier jour pour résilier ; préavis passé : trop tard, et le suivant (AUDIT-TIME-04)', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 11, 12) });
    const { unmount } = render(<Harness initial={[yearly({ anchorDate: '2026-01-10', noticeDays: 30 })]} />);
    expect(flat(document.body.textContent)).toContain('Pour ne pas renouveler : résiliez au plus tard le 11/12/2026.');
    unmount();
    vi.setSystemTime(new Date(2026, 11, 12, 12));
    render(<Harness initial={[yearly({ anchorDate: '2026-01-10', noticeDays: 30 })]} />);
    expect(flat(document.body.textContent)).toContain(
      'Trop tard pour le prélèvement du 10/01/2027. Pour éviter le suivant : résiliez au plus tard le 11/12/2027.',
    );
  });

  it('un préavis illisible est refusé, pas oublié', () => {
    const onUpdate = vi.fn();
    render(<Subscriptions subscriptions={[]} onUpdate={onUpdate} />);
    const fill = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fill("Nom de l'abonnement", 'Assurance');
    fill('Montant', '300');
    fill('Régularité', 'yearly');
    for (const bad of ['un mois', '0', '30,5', '3000']) {
      fill('Préavis de résiliation (jours, facultatif)', bad);
      fireEvent.click(screen.getByRole('button', { name: "Ajouter l'abonnement" }));
      expect(screen.getByRole('alert').textContent, bad).toMatch(
        /Préavis : indiquez un nombre de jours entre 1 et 365/,
      );
    }
    expect(onUpdate).not.toHaveBeenCalled();
    fill('Préavis de résiliation (jours, facultatif)', '30');
    fireEvent.click(screen.getByRole('button', { name: "Ajouter l'abonnement" }));
    expect(onUpdate.mock.calls[0][0][0]).toMatchObject({ name: 'Assurance', noticeDays: 30 });
  });
});
