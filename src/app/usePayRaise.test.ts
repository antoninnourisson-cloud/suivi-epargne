// @vitest-environment jsdom
// Hausse de salaire : une proposition par fiche de paie, pas une par ouverture de l'app (AUDIT-BUG-12).
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyData, migrate } from '../lib/schema';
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
