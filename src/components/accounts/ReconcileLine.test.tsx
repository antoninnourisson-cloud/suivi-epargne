// @vitest-environment jsdom
// Fiche d'un compte : « Expliqué au centime », ou l'écart et ses réponses (AUDIT-PROD-03).
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { CommandState } from '../../lib/commands';
import { applyPatch } from '../../lib/commands/testHelpers';
import { makeAccount, makeMovement } from '../../test/factories';
import { ReconcileLine } from './ReconcileLine';

const reading = (id: string, date: string, amount: number, type: 'IN' | 'OUT') =>
  makeMovement({ id, date, amount, type, label: 'Actualisation', tag: 'reading' });
const Host = () => {
  const [state, setState] = useState<CommandState>({
    accounts: [
      makeAccount({
        id: 'la',
        ownedAmount: 1009.4,
        totalAmount: 1009.4,
        balanceCheckedAt: '2026-10-24',
        movements: [
          makeMovement({ id: 'i', date: '2026-01-01', amount: 1000, label: 'Solde initial', tag: 'initial' }),
          reading('a', '2026-10-02', 3, 'OUT'),
          reading('b', '2026-10-24', 12.4, 'IN'),
        ],
      }),
    ],
  });
  const account = state.accounts[0];
  return (
    account && (
      <ReconcileLine
        account={account}
        onExplain={explain => {
          const r = explain(state);
          if (r.ok) setState(applyPatch(state, r.next));
          return r.ok;
        }}
      />
    )
  );
};
const text = () => document.body.textContent.replace(/\s/g, ' ');

afterEach(cleanup);

describe('rapprochement dans la fiche du compte', () => {
  it('une question à la fois, puis « Expliqué au centime » ; la lecture ne se perd pas', () => {
    const { container } = render(<Host />);
    expect(text()).toContain('12,40 € sans explication');
    expect(text()).toContain('Le 24 octobre 2026, la banque affichait 12,40 € de plus');
    fireEvent.click(screen.getByRole('button', { name: 'Des intérêts' }));
    expect(text()).toContain('3,00 € sans explication');
    expect(screen.queryByRole('button', { name: 'Des intérêts' })).toBeNull();
    expect(document.activeElement).toBe(container.firstElementChild);
    fireEvent.click(screen.getByRole('button', { name: 'Un retrait oublié' }));
    expect(text()).toBe('Expliqué au centime jusqu’au 24 octobre 2026');
  });

  it('une réponse pour tous', () => {
    render(<Host />);
    fireEvent.click(screen.getByRole('button', { name: 'Tous des versements ou retraits (2)' }));
    expect(text()).toContain('Expliqué au centime');
  });
});
