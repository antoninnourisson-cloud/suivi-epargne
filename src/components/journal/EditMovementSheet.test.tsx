// @vitest-environment jsdom
// « Corriger un mouvement » : ce qui va changer est écrit avant d'enregistrer (AUDIT-PROD-04).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { must } from '../../lib/must';
import { makeAccount, makeMovement } from '../../test/factories';
import { EditMovementSheet } from './EditMovementSheet';

const livret = makeAccount({
  id: 'la',
  name: 'Livret A',
  ownedAmount: 1150,
  totalAmount: 1150,
  balanceCheckedAt: '2026-10-20',
  movements: [
    makeMovement({ id: 'i', date: '2026-01-01', amount: 1000, label: 'Solde initial', tag: 'initial' }),
    makeMovement({ id: 'm', date: '2026-10-01', amount: 150, label: 'Épargne du mois' }),
  ],
});
const show = (id: string, onSave = vi.fn((): string | null => null)) => {
  const onClose = vi.fn();
  const movement = must(
    livret.movements.find(m => m.id === id),
    id,
  );
  render(
    <EditMovementSheet
      state={{ accounts: [livret] }}
      account={livret}
      movement={movement}
      onClose={onClose}
      onSave={onSave}
    />,
  );
  return { onSave, onClose };
};
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const text = () => screen.getByRole('dialog').textContent.replace(/\s/g, ' ');
const save = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Enregistrer' });

afterEach(cleanup);

describe('corriger un mouvement', () => {
  it('105 € au lieu de 150 € : le solde d’avant et d’après, et le rappel du solde déjà vérifié', () => {
    const { onSave, onClose } = show('m');
    expect(save().disabled).toBe(true);
    expect(text()).toContain('Rien n’a changé.');
    type('Montant', '105');
    expect(text()).toContain('Livret A : 1 150 € → 1 105 €');
    expect(text()).toContain('vérifié à la banque le 20 octobre');
    fireEvent.click(save());
    expect(onSave).toHaveBeenCalledWith({
      accountId: 'la',
      movementId: 'm',
      amount: 105,
      date: '2026-10-01',
      label: 'Épargne du mois',
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('libellé vidé, puis refus à l’enregistrement : la feuille reste ouverte et dit pourquoi', () => {
    const { onSave, onClose } = show(
      'm',
      vi.fn(() => 'Mouvement introuvable.'),
    );
    type('Libellé', ' ');
    expect(save().disabled).toBe(true);
    expect(text()).toContain('Donnez un libellé');
    type('Libellé', 'Prime');
    fireEvent.click(save());
    expect(onSave).toHaveBeenCalledOnce();
    expect(text()).toContain('Mouvement introuvable.');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('solde de départ : seul le libellé se change, et la feuille dit pourquoi', () => {
    show('i');
    expect(screen.queryByLabelText('Montant')).toBeNull();
    expect(screen.queryByLabelText('Date')).toBeNull();
    expect(text()).toContain('Un solde de départ ne se corrige pas ici');
    type('Libellé', 'Ouverture');
    expect(save().disabled).toBe(false);
  });
});
