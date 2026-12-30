// @vitest-environment jsdom
// Carte de la veille fiscale : un barème relevé puis écarté se dit, d'où qu'il vienne.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { FiscalWatchCard } from './FiscalWatchCard';

afterEach(cleanup);
const watch = (over = {}) => ({ proposals: [], running: false, checkedAt: '2027-01-04T08:00:00.000Z', hasKey: true, source: 'gemini' as const, dismiss: vi.fn(), run: vi.fn(), ...over });

describe('barème écarté', () => {
  it('la raison est écrite, et le vôtre ne change pas', () => {
    render(<FiscalWatchCard watch={watch({ refusedScale: 'barème de 2025, plus ancien que celui de 2026' })} onApply={vi.fn()} />);
    expect(screen.getByText("Barème de l'impôt relevé, mais écarté : barème de 2025, plus ancien que celui de 2026. Le vôtre ne change pas.")).toBeTruthy();
  });

  it('rien d’écarté : rien de plus à lire', () => {
    render(<FiscalWatchCard watch={watch()} onApply={vi.fn()} />);
    expect(screen.queryByText(/écarté/)).toBeNull();
  });
});
