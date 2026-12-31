// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_FISCAL_CONFIG } from '../../constants';
import type { WordContext } from '../../lib/glossary';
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

describe('un mot de finance expliqué', () => {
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
