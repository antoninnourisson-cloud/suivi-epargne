// @vitest-environment jsdom
// Le modèle de l'Accueil : ce que l'écran montre, sans l'écran.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_FISCAL_CONFIG } from '../../constants';
import { must } from '../../lib/must';
import { makeAccount, makeMovement } from '../../test/factories';
import type { DashboardProps, HomeDoc } from './homeProps';
import { useHomeModel } from './useHomeModel';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 15, 10) });
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const docOf = (over: Partial<HomeDoc> = {}): HomeDoc => ({
  accounts: [makeAccount({ id: 'la', ownedAmount: 4000 })],
  history: [],
  fiscalConfig: DEFAULT_FISCAL_CONFIG,
  ...over,
});
const model = (props: Partial<Omit<DashboardProps, 'askSlot'>> = {}) =>
  renderHook((p: Omit<DashboardProps, 'askSlot'>) => useHomeModel(p), { initialProps: { doc: docOf(), ...props } });

describe('useHomeModel', () => {
  it('sans compte : rien à montrer, mais les jalons du premier passage sont notés comme vus', () => {
    const markMilestonesSeen = vi.fn();
    const { result } = model({ doc: docOf({ accounts: [] }), actions: { markMilestonesSeen } });
    expect(result.current).toBeNull();
    expect(markMilestonesSeen).toHaveBeenCalledWith([]);
  });

  it('une tâche dont le geste manque n’a pas de bouton ; avec le geste, elle en a un', () => {
    const old = docOf({
      accounts: [
        makeAccount({
          id: 'la',
          ownedAmount: 100,
          movements: [makeMovement({ id: 'm', date: '2026-10-01', amount: 100 })],
        }),
      ],
    });
    const withButtons = (props: Parameters<typeof model>[0]) =>
      must(model(props).result.current, 'modèle').todos.filter(t => t.primary?.action.type === 'navigate').length;
    expect(withButtons({ doc: old })).toBe(0);
    expect(withButtons({ doc: old, actions: { navigate: vi.fn() } })).toBeGreaterThan(0);
  });

  it('la paie ne s’annonce qu’une fois : dans « À faire » le jour même, jamais aussi dans « Bientôt »', () => {
    const doc = docOf({ config: { paydayDay: 15 } });
    const pay = { date: '2027-02-15', kind: 'payday' as const, title: 'Paie attendue' };
    const { current } = model({
      doc,
      derived: { monthlyPay: 2000, agendaNext: [pay, { date: '2027-02-16', kind: 'review', title: 'Révision' }] },
      actions: { navigate: vi.fn() },
    }).result;
    const home = must(current, 'modèle');
    expect(home.todos.filter(t => t.lead).map(t => t.text)).toEqual(['Jour de paie : 2 minutes pour la répartir.']);
    expect(home.agenda.map(e => e.title)).toEqual(['Révision']);
  });

  it('les lignes du bilan ne sont calculées qu’une fois le bilan ouvert', () => {
    const { result } = model({
      doc: docOf({
        accounts: [
          makeAccount({
            id: 'la',
            ownedAmount: 900,
            movements: [makeMovement({ id: 'm', date: '2026-12-05', amount: 900 })],
          }),
        ],
      }),
    });
    const before = must(result.current, 'modèle');
    expect(before.motivation.showPayReview).toBe(true);
    expect(before.reviewLines).toBeUndefined();
    act(() => before.openReview());
    expect(must(result.current, 'modèle').reviewLines).toBeDefined();
  });

  it('carte de l’objectif : absente sans paie, sans plan, sans motivation ni objectif de l’année', () => {
    const quiet = docOf({ config: { gamification: false } });
    expect(must(model({ doc: quiet }).result.current, 'modèle').showSavingsCard).toBe(false);
    expect(must(model({ doc: quiet, derived: { monthPlan: 100 } }).result.current, 'modèle').showSavingsCard).toBe(
      true,
    );
    expect(must(model({ doc: quiet, derived: { monthlyPay: 1 } }).result.current, 'modèle').showSavingsCard).toBe(true);
  });
});
