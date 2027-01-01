// @vitest-environment jsdom
// Accueil : deux endroits qui parlent du même livret donnent le même mois.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Dashboard } from './Dashboard';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { AccountType, type SavingsAccount } from '../types';
import { resetCountUp } from '../hooks/useCountUp';
import { makeAccount } from '../test/factories';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 30, 10) });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

// Témoin : ce qui entoure le grand chiffre note chaque fois qu'il est redessiné.
const redraws = vi.hoisted(() => ({ n: 0 }));
vi.mock('./dashboard/AvailabilityBar', () => ({
  AvailabilityBar: () => {
    redraws.n += 1;
    return null;
  },
}));

const plain = () => document.body.textContent!.replace(/\s/g, ' ');

describe('Accueil', () => {
  it("livret vidé par virement puis supprimé : l'Accueil dit la même épargne et la même série (AUDIT-FIN-16)", () => {
    const moved = { date: '2026-12-28', amount: 1700, label: 'Regroupement', linkId: 'v' };
    const base = { institution: 'B', parentalCapital: 0, interestRate: 0 };
    const emptied: SavingsAccount = {
      ...base,
      id: 'la',
      name: 'Livret A',
      type: AccountType.LIVRET_A,
      ownedAmount: 0,
      totalAmount: 0,
      movements: [
        { id: 'a', date: '2026-11-03', amount: 600, label: 'x', type: 'IN' },
        { id: 'b', date: '2026-12-02', amount: 500, label: 'x', type: 'IN' },
        { id: 'c', date: '2026-12-26', amount: 600, label: 'x', type: 'IN' },
        { ...moved, id: 'out', type: 'OUT' },
      ],
    };
    const ldds: SavingsAccount = {
      ...base,
      id: 'ldds',
      name: 'LDDS',
      type: AccountType.LDDS,
      ownedAmount: 1700,
      totalAmount: 1700,
      movements: [{ ...moved, id: 'in', type: 'IN' }],
    };
    const seen = (accounts: SavingsAccount[], closedAccounts?: SavingsAccount[]) => {
      const { unmount } = render(
        <Dashboard
          doc={{
            accounts,
            closedAccounts,
            history: [],
            fiscalConfig: DEFAULT_FISCAL_CONFIG,
            config: { paydayDay: 27 },
          }}
          derived={{ monthPlan: 500 }}
          actions={{ deleteAccount: () => undefined }}
        />,
      );
      const text = plain();
      unmount();
      return [/Épargne de janvier.{0,40}/.exec(text)?.[0], /\d+ d'affilée · record \d+/.exec(text)?.[0]];
    };
    const before = seen([emptied, ldds]);
    expect(before[0]).toContain('600 €');
    expect(before[1]).toBe("3 d'affilée · record 3");
    expect(seen([ldds], [emptied])).toEqual(before);
    // Sans la trace du compte supprimé : 1 700 € d'épargne qui n'ont jamais existé.
    expect(seen([ldds])).not.toEqual(before);
  });

  it("restitution pas encore datée : l'alerte et « Vos jalons » prévoient le même mois pour le livret plein", () => {
    const accounts: SavingsAccount[] = [
      {
        id: 'la',
        name: 'Livret A',
        type: AccountType.LIVRET_A,
        institution: 'B',
        ownedAmount: 14000,
        parentalCapital: 8000,
        totalAmount: 22000,
        interestRate: 0,
        ceiling: 22950,
        movements: [{ id: 'm', date: '2026-12-02', amount: 600, label: 'Versement', type: 'IN' }],
      },
    ];
    render(
      <Dashboard
        doc={{ accounts, history: [], fiscalConfig: DEFAULT_FISCAL_CONFIG }}
        derived={{ monthPlan: 1500 }}
        actions={{ deleteAccount: () => undefined }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /^Voir tout/ }));
    const month = /Votre Livret A sera plein vers ([a-zéû]+ \d{4})/.exec(plain())?.[1];
    expect(month).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: /^Plus de détails/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Voir vos jalons' }));
    expect(screen.getByRole('dialog').textContent!.replace(/\s/g, ' ')).toContain(month);
  });
});

describe('le grand chiffre qui monte (AUDIT-PERF-02)', () => {
  it('après une hausse de 700 €, seul le montant défile : le reste de l’Accueil n’est redessiné qu’une fois', () => {
    vi.useFakeTimers({
      toFake: ['Date', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'],
      now: new Date(2026, 11, 30, 10),
    });
    resetCountUp();
    const home = (amount: number) => (
      <Dashboard
        doc={{
          accounts: [makeAccount({ ownedAmount: amount, totalAmount: amount })],
          history: [],
          fiscalConfig: DEFAULT_FISCAL_CONFIG,
          config: {},
        }}
      />
    );
    const { rerender } = render(home(1000));
    rerender(home(1700));
    const drawn = redraws.n;
    const shown = new Set<string>();
    for (let i = 0; i < 40; i++) {
      act(() => {
        vi.advanceTimersByTime(30);
      });
      shown.add(/1\s?\d{3}\s€/.exec(plain())?.[0] ?? '');
    }
    expect(shown.size).toBeGreaterThan(10);
    expect(plain()).toContain('1 700 €');
    expect(redraws.n).toBe(drawn);
  });
});
