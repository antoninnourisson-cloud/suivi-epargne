// @vitest-environment jsdom
// Feuille d'une envie : prix ambigu refusé, date du prix qui suit le prix, date choisie respectée.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Wish } from '../../types';
import { WishSheet } from './WishSheet';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 30, 12));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const vacuum: Wish = { id: 'w', name: 'Aspirateur', price: 899, priceDate: '2026-12-01', category: 'Maison' };
const open = (wish?: Wish) => {
  const onSave = vi.fn();
  render(<WishSheet wish={wish} categories={['Maison']} onSave={onSave} onClose={() => {}} />);
  const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
  const type = (label: string, value: string) => {
    fireEvent.focus(field(label));
    fireEvent.change(field(label), { target: { value } });
    fireEvent.blur(field(label));
  };
  return {
    onSave,
    field,
    type,
    save: () => fireEvent.click(screen.getByRole('button', { name: wish ? 'Enregistrer' : "Ajouter l'envie" })),
  };
};

describe('WishSheet', () => {
  it('« 1.049 » : le texte reste à l’écran, rien n’est enregistré, puis « 1 049 » passe avec la date du jour', () => {
    const { onSave, field, type, save } = open(vacuum);
    type('Prix', '1.049');
    expect(field('Prix').value).toBe('1.049');
    save();
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText('Corrigez ce prix pour enregistrer.')).toBeTruthy();
    type('Prix', '1 049');
    expect(screen.queryByText('Corrigez ce prix pour enregistrer.')).toBeNull();
    save();
    expect(onSave).toHaveBeenCalledWith({ ...vacuum, price: 1049, priceDate: '2026-12-30' });
  });

  it('prix remis comme avant : il garde sa date ; une date choisie à la main l’emporte', () => {
    const { onSave, field, type, save } = open(vacuum);
    type('Prix', '900');
    expect(field('Prix relevé le').value).toBe('2026-12-30');
    type('Prix', '899');
    expect(field('Prix relevé le').value).toBe('2026-12-01');
    fireEvent.change(field('Prix relevé le'), { target: { value: '2026-12-15' } });
    type('Prix', '850');
    save();
    expect(onSave).toHaveBeenCalledWith({ ...vacuum, price: 850, priceDate: '2026-12-15' });
  });

  it('nouvelle envie : nom et prix obligatoires', () => {
    const { onSave, type, save } = open();
    save();
    expect(screen.getByText("Donnez un nom à l'envie.")).toBeTruthy();
    expect(screen.getByText('Saisissez un prix supérieur à 0.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Roman' } });
    type('Prix', '12,5');
    save();
    expect(onSave).toHaveBeenCalledWith({
      id: expect.any(String),
      name: 'Roman',
      price: 12.5,
      priceDate: '2026-12-30',
      category: 'Maison',
    });
  });
});
