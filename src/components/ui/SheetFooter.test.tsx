// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SheetFooter } from './SheetFooter';

afterEach(cleanup);

describe('SheetFooter', () => {
  it('garde les boutons collés en bas, la raison juste au-dessus', () => {
    render(
      <SheetFooter note={<p>Indiquez un montant.</p>}>
        <button type="button">Ajouter</button>
      </SheetFooter>,
    );
    const footer = document.querySelector('[data-sheet-footer]')!;
    expect(footer.className).toMatch(/(^| )sticky /);
    expect(footer.textContent).toBe('Indiquez un montant.Ajouter');
    expect(screen.getByRole('button', { name: 'Ajouter' })).toBeTruthy();
  });
});
