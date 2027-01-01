// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_FISCAL_CONFIG } from '../../constants';
import type { WordContext } from '../../lib/glossary';
import { makeAccount } from '../../test/factories';
import { Modal } from '../Modal';
import { GlossaryContext } from './glossaryContext';
import { GlossarySheet } from './GlossarySheet';
import { Term } from './Term';

afterEach(cleanup);
const data = {
  accounts: [],
  payslips: [],
  fiscalConfig: DEFAULT_FISCAL_CONFIG,
  config: {},
} as unknown as WordContext['data'];

/** La souris entre sur le mot (jsdom n'a ni PointerEvent complet ni survol). */
const hover = (word: HTMLElement) => {
  const wrap = word.parentElement;
  if (!wrap) throw new Error('mot sans enveloppe');
  vi.spyOn(wrap, 'matches').mockImplementation(s => s === ':hover');
  const enter = new MouseEvent('pointerover', { bubbles: true });
  Object.defineProperty(enter, 'pointerType', { value: 'mouse' });
  fireEvent(wrap, enter);
  return wrap;
};

describe('un mot expliqué', () => {
  it('à la souris : la règle au survol, sans rien ouvrir ; Échap la ferme, et elle seule', async () => {
    const open = vi.fn();
    const onEscape = vi.fn();
    render(
      <GlossaryContext.Provider value={open}>
        <Modal open onClose={onEscape} label="Relevé">
          <p>
            Un fichier <Term id="ofx">OFX</Term>.
          </p>
        </Modal>
      </GlossaryContext.Provider>,
    );
    const word = screen.getByRole('button', { name: 'OFX' });
    hover(word);
    const tip = await screen.findByRole('tooltip');
    expect(tip.textContent).toContain('sans rien envoyer');
    expect(word.getAttribute('aria-describedby')).toBe(tip.id);
    expect(open).not.toHaveBeenCalled();
    fireEvent.keyDown(word, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(onEscape).not.toHaveBeenCalled();
    // Bulle fermée : Échap ferme de nouveau la feuille.
    fireEvent.keyDown(word, { key: 'Escape' });
    expect(onEscape).toHaveBeenCalledTimes(1);
  });

  it('la souris repart avant la bulle : rien ne s’affiche', async () => {
    render(
      <GlossaryContext.Provider value={vi.fn()}>
        <Term id="ofx">OFX</Term>
      </GlossaryContext.Provider>,
    );
    const wrap = hover(screen.getByRole('button', { name: 'OFX' }));
    fireEvent(wrap, new MouseEvent('pointerout', { bubbles: true, relatedTarget: document.body }));
    await new Promise(done => setTimeout(done, 400));
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('un mot de Pécule montre d’abord ceux de sa famille, et votre part au centime', () => {
    const parents = { ...data, accounts: [makeAccount({ ownedAmount: 0.1, parentalCapital: 0.2, totalAmount: 0.3 })] };
    render(<GlossarySheet wordId="part" onClose={vi.fn()} data={parents} />);
    expect(screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent)).toEqual([
      'Les mots de Pécule',
      "Les mots de l'argent et de l'impôt",
    ]);
    expect(screen.getByText(/^Votre part :/).textContent?.replace(/\s/g, ' ')).toBe(
      'Votre part : 0,10 €. Capital de vos parents : 0,20 €.',
    );
  });

  it('dans une phrase : un bouton qui ouvre le mot ; un simple texte sans la feuille', () => {
    const open = vi.fn();
    const { unmount } = render(
      <GlossaryContext.Provider value={open}>
        <p>
          Avec la <Term id="decote">décote</Term>.
        </p>
      </GlossaryContext.Provider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'décote' }));
    expect(open).toHaveBeenCalledWith('decote');
    unmount();
    const { container } = render(
      <p>
        Avec la <Term id="decote">décote</Term>.
      </p>,
    );
    expect(container.textContent).toBe('Avec la décote.');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('la règle, vos chiffres s’il y en a, puis un autre mot sans refermer', () => {
    const onClose = vi.fn();
    render(<GlossarySheet wordId="pfu" onClose={onClose} data={data} />);
    expect(screen.getByRole('heading', { name: 'Prélèvement forfaitaire (flat tax)' })).toBeTruthy();
    expect(screen.getByText('Chez vous')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Décote' }));
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Décote' }));
    expect(screen.queryByText('Chez vous')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
