// L'Accueil selon le moment du mois : la paie qui attend, la phrase de la première ouverture.
import { describe, it, expect } from 'vitest';
import { dailyBrief, isPayPending } from './homeMoment';

const T = '2026-12-24';
const nb = (s?: string) => s?.replace(/\s/g, ' ');

describe('isPayPending', () => {
  it('la paie attendue est arrivée, et pas encore notée', () => {
    const pay = { byPay: true, declared: false, start: T };
    expect(isPayPending(pay, T)).toBe(true);
    expect(isPayPending({ ...pay, start: '2026-12-22' }, T)).toBe(true);
    expect(isPayPending({ ...pay, start: '2026-12-27' }, T)).toBe(false);
    expect(isPayPending({ ...pay, declared: true }, T)).toBe(false);
    expect(isPayPending({ ...pay, byPay: false }, T)).toBe(false);
  });
});

describe('dailyBrief', () => {
  const brief = (over: Partial<Parameters<typeof dailyBrief>[0]> = {}) =>
    nb(dailyBrief({ savings: 14_620, weekDelta: 85, todos: [], today: T, ...over }));
  it('l’épargne, la semaine, et ce qu’il y a à faire', () => {
    expect(brief()).toBe("14 620 € à vous, +85 € cette semaine. Rien à faire aujourd'hui.");
    expect(brief({ weekDelta: 0.2 })).toBe("14 620 € à vous. Rien à faire aujourd'hui.");
    expect(brief({ todos: [{ due: '2027-01-01' }, {}, { due: '2027-03-01' }] })).toBe(
      "14 620 € à vous, +85 € cette semaine. Rien à faire aujourd'hui, prochaine échéance dans 8 jours.",
    );
    expect(brief({ todos: [{ due: '2026-12-20' }, { due: T }] })).toMatch(/2 choses à faire aujourd'hui\.$/);
  });
});
