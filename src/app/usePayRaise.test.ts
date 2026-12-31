// @vitest-environment jsdom
// Hausse de salaire : la différence ajoutée une seule fois, une proposition par fiche de paie (AUDIT-BUG-12, TEST-03).
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyData, migrate } from '../lib/schema';
import { MARK, setMark } from '../lib/storageKeys';
import { usePayRaise } from './usePayRaise';

const slip = (period: string, netPaid: number) => ({
  id: period,
  fileId: period,
  fileName: period,
  period,
  extracted: { period, netPaid },
});
const docWith = (...payslips: ReturnType<typeof slip>[]) => migrate({ ...emptyData(), payslips });

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  cleanup();
});

describe('usePayRaise', () => {
  it('hausse de novembre écartée, puis fiche de décembre avec une autre hausse : proposée dans la même session', () => {
    const setters = { patchConfig: vi.fn(), setActivePayslipId: vi.fn() };
    const october = slip('2026-10', 2000),
      november = slip('2026-11', 2100);
    const { result, rerender } = renderHook(
      ({ doc }) =>
        usePayRaise(
          doc,
          setters,
          vi.fn(() => 'id'),
        ),
      { initialProps: { doc: docWith(october, november) } },
    );
    expect(result.current.payRaise).toMatchObject({ delta: 100, period: '2026-11' });
    act(() => {
      result.current.dismiss();
    });
    expect(result.current.payRaise).toBeNull();
    rerender({ doc: docWith(october, november, slip('2026-12', 2250)) });
    expect(result.current.payRaise).toMatchObject({ delta: 150, period: '2026-12' });
    act(() => {
      result.current.accept();
    });
    expect(result.current.payRaise).toBeNull();
    expect(setters.setActivePayslipId).toHaveBeenCalledWith('2026-12');
  });
});

describe("« Épargner la différence » : ce qui s'enregistre (AUDIT-TEST-03)", () => {
  const october = slip('2026-10', 2000);
  const november = slip('2026-11', 2100);
  const docFixed = (config: { paydayAmount?: number; payRaiseSeen?: string }, activePayslipId?: string) => {
    const doc = docWith(october, november);
    return { ...doc, config: { ...doc.config, ...config }, activePayslipId };
  };
  const setup = (doc: ReturnType<typeof docFixed>) => {
    const setters = { patchConfig: vi.fn(), setActivePayslipId: vi.fn() };
    const addToast = vi.fn((_toast: { message: string; kind?: string }) => 'id');
    const view = renderHook(({ d }) => usePayRaise(d, setters, addToast), { initialProps: { d: doc } });
    const accept = () =>
      act(() => {
        view.result.current.accept();
      });
    return { ...view, setters, addToast, accept };
  };
  /** La phrase sans ses espaces insécables. */
  const said = (addToast: ReturnType<typeof setup>['addToast']) =>
    addToast.mock.calls.map(([t]) => t.message.replace(/\s/g, ' '));

  it("460 € d'épargne fixe et 100 € de hausse : 560 €, une seule écriture", () => {
    const { result, setters, addToast, accept, rerender } = setup(docFixed({ paydayAmount: 460 }));
    expect(result.current.payRaise).toEqual({ delta: 100, period: '2026-11', hasFixedAmount: true });
    accept();
    expect(setters.patchConfig).toHaveBeenCalledTimes(1);
    expect(setters.patchConfig).toHaveBeenCalledWith({ paydayAmount: 560, payRaiseSeen: '2026-11' });
    expect(said(addToast)).toEqual(['Épargne mensuelle portée à 560 €']);
    // Le document revient avec 560 € : plus rien à proposer.
    rerender({ d: docFixed({ paydayAmount: 560, payRaiseSeen: '2026-11' }, '2026-11') });
    expect(result.current.payRaise).toBeNull();
    expect(setters.patchConfig).toHaveBeenCalledTimes(1);
  });

  it('sans montant fixe : la nouvelle fiche devient la référence, aucun montant écrit', () => {
    const { result, setters, addToast, accept } = setup(docFixed({}));
    expect(result.current.payRaise).toMatchObject({ hasFixedAmount: false });
    accept();
    expect(setters.patchConfig.mock.calls).toEqual([[{ payRaiseSeen: '2026-11' }]]);
    expect(setters.setActivePayslipId).toHaveBeenCalledWith('2026-11');
    expect(said(addToast)).toEqual(['Pilotage basé sur votre nouvelle fiche de paie']);
  });

  it("fiche déjà en référence : elle n'est pas choisie une seconde fois", () => {
    const { setters, accept } = setup(docFixed({ paydayAmount: 460 }, '2026-11'));
    accept();
    expect(setters.setActivePayslipId).not.toHaveBeenCalled();
  });

  it.each(['acceptée', 'écartée'] as const)(
    'hausse %s puis fichier rouvert sur un autre appareil : ni reproposée, ni ajoutée une seconde fois',
    choice => {
      const doc = docFixed({ paydayAmount: 460 });
      const first = setup(doc);
      act(() => {
        if (choice === 'acceptée') first.result.current.accept();
        else first.result.current.dismiss();
      });
      first.unmount();
      // L'autre appareil n'a que le fichier : rien de ce que celui-ci garde pour lui.
      localStorage.clear();
      const saved = Object.assign({}, doc.config, ...first.setters.patchConfig.mock.calls.map(([patch]) => patch));
      expect(saved.paydayAmount).toBe(choice === 'acceptée' ? 560 : 460);
      const again = setup(docFixed(saved));
      expect(again.result.current.payRaise).toBeNull();
      again.accept();
      act(() => {
        again.result.current.dismiss();
      });
      expect(again.setters.patchConfig).not.toHaveBeenCalled();
      expect(again.addToast).not.toHaveBeenCalled();
    },
  );
});

describe('repère laissé par une version précédente', () => {
  it("la fiche déjà traitée sur cet appareil n'est pas reproposée", () => {
    setMark(MARK.payRaiseSeen('2026-11'), '2026-11-28');
    const { result } = renderHook(() =>
      usePayRaise(
        docWith(slip('2026-10', 2000), slip('2026-11', 2100)),
        { patchConfig: vi.fn(), setActivePayslipId: vi.fn() },
        vi.fn(() => 'id'),
      ),
    );
    expect(result.current.payRaise).toBeNull();
  });
});
