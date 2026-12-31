// @vitest-environment jsdom
// Tracé de « Et si… » : échelle en euros, découvert compris, et infobulle qui dit plan, scénario et fourchette.
import { cloneElement, type ReactElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { SimulatorChart, type SimChartRow } from './SimulatorChart';
import { formatEUR } from '../../lib/format';
import { must } from '../../lib/must';

// jsdom ne mesure rien : on donne une taille au tracé pour qu'il soit réellement dessiné.
vi.mock('recharts', async importOriginal => ({
  ...(await importOriginal<typeof import('recharts')>()),
  ResponsiveContainer: ({ children }: { children: ReactNode }) =>
    cloneElement(children as ReactElement<{ width: number; height: number }>, { width: 800, height: 320 }),
}));

afterEach(cleanup);

const flat = (s: string | null) => (s ?? '').replace(/\s/g, ' ');
const text = () => flat(document.body.textContent);
const euros = (n: number) => flat(formatEUR(n, 0));
const row = (label: string, baseline: number, scenario: number, band?: [number, number]): SimChartRow => ({
  label,
  title: `Mois ${label}`,
  baseline,
  scenario,
  band,
});
const hover = () => {
  const wrapper = must(document.querySelector('.recharts-wrapper'), 'tracé dessiné');
  fireEvent.mouseMove(wrapper, { clientX: 780, clientY: 100 });
};

describe('Tracé du simulateur', () => {
  it('les mois sont en abscisse et l’échelle part de 0 ; à partir de 10 000 € elle passe en k€', () => {
    const { rerender } = render(
      <SimulatorChart data={[row('janv.', 1000, 1000), row('févr.', 2000, 2000)]} showScenario={false} />,
    );
    expect(text()).toContain('janv.');
    expect(text()).toContain(euros(0));
    expect(text()).not.toContain('k€');
    rerender(<SimulatorChart data={[row('janv.', 1000, 1000), row('févr.', 1_234_567, 2000)]} showScenario={false} />);
    expect(text()).toContain('k€');
  });

  it('scénario sous zéro : l’échelle descend sous zéro au lieu de le couper', () => {
    render(<SimulatorChart data={[row('janv.', 1000, -800), row('févr.', 2000, -900)]} showScenario />);
    expect(text()).toMatch(/[-−]\d/);
  });

  it('infobulle : scénario, plan actuel et fourchette ; sans scénario, pas de ligne « Scénario »', async () => {
    const data = [row('janv.', 1000, 800, [700, 900]), row('févr.', 2000, 1600, [1500, 1700])];
    const { rerender } = render(<SimulatorChart data={data} showScenario />);
    hover();
    await vi.waitFor(() => expect(text()).toContain('Mois févr.'));
    expect(text()).toContain(`Scénario`);
    expect(text()).toContain(euros(1600));
    expect(text()).toContain(euros(2000));
    expect(text()).toContain(`${euros(1500)} à ${euros(1700)}`);
    rerender(<SimulatorChart data={data} showScenario={false} />);
    hover();
    await vi.waitFor(() => expect(text()).toContain('Mois févr.'));
    expect(text()).not.toContain('Scénario');
  });
});
