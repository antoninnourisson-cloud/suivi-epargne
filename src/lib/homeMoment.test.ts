// L'Accueil selon le moment du mois : phrase, ordre des blocs, phrase de la première ouverture.
import { describe, it, expect } from 'vitest';
import { dailyBrief, homeMoment, homeOrder, isPayPending } from './homeMoment';

const T = '2026-12-24';
const nb = (s?: string) => s?.replace(/\s/g, ' ');
const period = { byPay: true, declared: true, start: '2026-11-27', saved: 305 };
const gauge = { hasPlan: true, plan: 500, done: false, daysLeft: 3, until: 'la paie' };

describe('homeMoment', () => {
  it('paie arrivée et pas notée : deux minutes pour la répartir', () => {
    expect(homeMoment({ ...period, declared: false, start: T }, gauge, T)).toBe(
      'Jour de paie : 2 minutes pour la répartir.',
    );
    expect(homeMoment({ ...period, declared: false, start: '2026-12-22' }, gauge, T)).toBe(
      'Paie du 22 décembre : 2 minutes pour la répartir.',
    );
    expect(isPayPending({ ...period, declared: false, start: '2026-12-27' }, T)).toBe(false);
    expect(isPayPending({ byPay: false, declared: false, start: '2026-12-01' }, T)).toBe(false);
  });
  it('en cours de mois : où en est l’objectif ; rien sans objectif', () => {
    expect(homeMoment(period, gauge, T)).toBe("61 % de l'objectif du mois, 3 jours avant la paie.");
    expect(homeMoment({ ...period, saved: -40 }, { ...gauge, daysLeft: 1 }, T)).toBe(
      "0 % de l'objectif du mois, 1 jour avant la paie.",
    );
    expect(homeMoment(period, { ...gauge, done: true }, T)).toBe('Objectif du mois atteint.');
    expect(homeMoment(period, { ...gauge, hasPlan: false, plan: 0 }, T)).toBeUndefined();
  });
});

describe('homeOrder', () => {
  it('chaque bloc une seule fois, la paie puis l’urgent en tête', () => {
    for (const payPending of [true, false])
      for (const urgent of [true, false]) {
        expect([...homeOrder({ payPending, urgent })].sort()).toEqual([
          'ask',
          'month',
          'rest',
          'review',
          'routine',
          'todo',
        ]);
      }
    expect(homeOrder({ payPending: true, urgent: true }).slice(0, 2)).toEqual(['month', 'todo']);
    expect(homeOrder({ payPending: false, urgent: true })[0]).toBe('todo');
    expect(homeOrder({ payPending: false, urgent: false })).toEqual([
      'ask',
      'routine',
      'review',
      'todo',
      'month',
      'rest',
    ]);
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
