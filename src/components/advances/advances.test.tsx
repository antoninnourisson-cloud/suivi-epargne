// @vitest-environment jsdom
// Feuille et carte « Argent avancé » : saisie, solde par personne, message, réglé et annulé.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import React, { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Advance } from '../../types';
import { ToastContext, type ToastItem } from '../Toast';
import { AdvanceSheet } from './AdvanceSheet';
import { AdvancesCard } from './AdvancesCard';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 24, 12));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const flat = (el: Element | null) => (el?.textContent ?? '').replace(/[\u00a0\u202f]/g, ' ');
const lea: Advance = { id: '1', kind: 'person', who: 'Léa', amount: 24, label: 'Courses', date: '2026-12-20' };

describe('AdvanceSheet', () => {
  it('pour le travail : montant et libellé suffisent', () => {
    const onSave = vi.fn();
    render(<AdvanceSheet people={[]} onSave={onSave} onClose={() => {}} />);
    // Entrer dans le champ et en sortir ne laisse pas un « 0 ».
    fireEvent.focus(screen.getByLabelText('Montant'));
    fireEvent.blur(screen.getByLabelText('Montant'));
    expect((screen.getByLabelText('Montant') as HTMLInputElement).value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Noter' }));
    expect(screen.getByText('Saisissez un montant supérieur à 0.')).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Montant'), { target: { value: '87' } });
    fireEvent.change(screen.getByLabelText('Pour quoi (facultatif)'), { target: { value: 'Train' } });
    fireEvent.click(screen.getByRole('button', { name: 'Noter' }));
    expect(onSave).toHaveBeenCalledWith({
      id: expect.any(String),
      kind: 'work',
      amount: 87,
      label: 'Train',
      date: '2026-12-24',
    });
  });

  it('« 1.250 » sur une avance de 100 € : refusé, l’ancien montant n’est pas réenregistré', () => {
    const onSave = vi.fn();
    render(<AdvanceSheet advance={{ ...lea, amount: 100 }} people={[]} onSave={onSave} onClose={() => {}} />);
    const amount = screen.getByLabelText('Montant dû (sa part)') as HTMLInputElement;
    fireEvent.focus(amount);
    fireEvent.change(amount, { target: { value: '1.250' } });
    fireEvent.blur(amount);
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(amount.value).toBe('1.250');
    expect(screen.getByText('Corrigez ce montant pour enregistrer.')).toBeTruthy();
    fireEvent.focus(amount);
    fireEvent.change(amount, { target: { value: '1 250' } });
    fireEvent.blur(amount);
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(onSave).toHaveBeenCalledWith({ ...lea, amount: 1250 });
  });

  it("pour quelqu'un : prénom proposé en puce, « Je dois »", () => {
    const onSave = vi.fn();
    render(<AdvanceSheet people={['Léa']} onSave={onSave} onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: "Quelqu'un" }));
    fireEvent.change(screen.getByLabelText('Montant dû (sa part)'), { target: { value: '12,5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Noter' }));
    expect(screen.getByText('Indiquez un prénom.')).toBeTruthy();
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Prénoms déjà notés' })).getByRole('button', { name: 'Léa' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Je dois' }));
    fireEvent.click(screen.getByRole('button', { name: 'Noter' }));
    expect(onSave).toHaveBeenCalledWith({
      id: expect.any(String),
      kind: 'person',
      who: 'Léa',
      iOwe: true,
      amount: 12.5,
      date: '2026-12-24',
    });
  });
});

describe('AdvancesCard', () => {
  const Harness: React.FC<{ initial: Advance[]; toasts?: Omit<ToastItem, 'id'>[] }> = ({ initial, toasts = [] }) => {
    const [list, setList] = useState(initial);
    return (
      <ToastContext.Provider
        value={t => {
          toasts.push(t);
          return '';
        }}
      >
        <AdvancesCard advances={list} pays={[]} onUpdate={setList} />
      </ToastContext.Provider>
    );
  };

  it('un solde par personne ; « Réglé » le retire, « Annuler » le remet', () => {
    const toasts: Omit<ToastItem, 'id'>[] = [];
    render(
      <Harness
        toasts={toasts}
        initial={[
          lea,
          { ...lea, id: '2', amount: 4, iOwe: true, label: 'Café' },
          { id: '3', kind: 'work', amount: 87, date: '2026-12-10', label: 'Train' },
        ]}
      />,
    );
    expect(flat(screen.getByRole('region', { name: 'Léa' }))).toContain('Léa vous doit 20 €');
    expect(flat(screen.getByRole('region', { name: 'Pour votre travail' }))).toContain('Votre travail vous doit 87 €');
    fireEvent.click(screen.getByRole('button', { name: 'Réglé' }));
    expect(screen.queryByRole('region', { name: 'Léa' })).toBeNull();
    React.act(() => toasts[0].action!.onClick());
    expect(screen.getByRole('region', { name: 'Léa' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer Café' }));
    expect(flat(screen.getByRole('region', { name: 'Léa' }))).toContain('Léa vous doit 24 €');
  });

  it('message prêt à envoyer : partage du téléphone, sinon copie', async () => {
    const toasts: Omit<ToastItem, 'id'>[] = [];
    const share = vi.fn().mockResolvedValue(undefined);
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, share, clipboard: { writeText } });
    render(<Harness toasts={toasts} initial={[lea]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer un message' }));
    expect(share.mock.calls[0][0].text.replace(/[\u00a0\u202f]/g, ' ')).toBe(
      'On est quittes si tu me fais 24 € (Courses).',
    );
    vi.stubGlobal('navigator', { ...navigator, share: undefined, clipboard: { writeText } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer un message' }));
    await waitFor(() => expect(toasts.at(-1)?.message).toBe('Message copié'));
    expect(writeText).toHaveBeenCalledTimes(1);
  });

  it('modifier une ligne ; plus rien à régler : la carte disparaît', () => {
    const { container } = render(<Harness initial={[lea]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Modifier Courses' }));
    const dialog = screen.getByRole('dialog', { name: 'Modifier la ligne' });
    fireEvent.change(within(dialog).getByLabelText('Montant dû (sa part)'), { target: { value: '30' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    expect(flat(screen.getByRole('region', { name: 'Léa' }))).toContain('Léa vous doit 30 €');
    fireEvent.click(screen.getByRole('button', { name: 'Réglé' }));
    expect(container.textContent).toBe('');
  });
});
