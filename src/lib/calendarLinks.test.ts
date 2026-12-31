import { describe, expect, it } from 'vitest';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { AccountType, type GlobalAppData } from '../types';
import { calendarDates, googleCalendarUrl } from './calendarLinks';

const data = (over: Record<string, unknown> = {}) =>
  ({
    accounts: [
      {
        id: 'a',
        name: 'Livret A',
        institution: 'B',
        type: AccountType.LIVRET_A,
        totalAmount: 9500,
        ownedAmount: 0,
        parentalCapital: 9500,
        movements: [],
      },
    ],
    fiscalConfig: DEFAULT_FISCAL_CONFIG,
    config: { paydayDay: 27, grossAnnual: 0 },
    payslips: [],
    pays: [],
    expenses: [],
    history: [],
    recurringMovements: [],
    donations: [],
    parentalRestitution: { plannedDate: '2027-01-01' },
    subscriptions: [
      {
        id: 's',
        name: 'Assurance',
        amount: 120,
        debitAccount: '',
        frequency: 'yearly',
        anchorDate: '2026-06-30',
        active: true,
        noticeDays: 30,
      },
      {
        id: 'm',
        name: 'Musique',
        amount: 11,
        debitAccount: '',
        frequency: 'monthly',
        anchorDate: '2026-06-10',
        active: true,
      },
    ],
    ...over,
  }) as unknown as GlobalAppData;
const TODAY = new Date(2026, 11, 24);

describe('rendez-vous pour Google Agenda', () => {
  it('paie chaque mois, restitution, déclaration, préavis ; jamais les prélèvements', () => {
    const list = calendarDates(data(), TODAY);
    expect(list[0]).toMatchObject({
      title: 'Jour de paie',
      date: '2026-12-27',
      everyMonthOn: 27,
      nextOn: '2026-12-24',
    });
    const titles = list.map(d => d.title);
    expect(titles).toContain('Restitution du capital de vos parents');
    expect(titles).toContain('Déclaration des revenus 2026');
    expect(list.find(d => d.title.startsWith('Dernier jour'))).toMatchObject({
      title: 'Dernier jour pour résilier : Assurance',
      date: '2027-05-31',
    });
    expect(titles.join()).not.toContain('Musique');
    const rest = list.slice(1).map(d => d.date);
    expect(rest).toEqual([...rest].sort());
  });

  it('jour de paie déjà passé ce mois-ci : le mois suivant ; sans jour de paie : rien', () => {
    expect(calendarDates(data(), new Date(2026, 11, 28))[0].date).toBe('2027-01-27');
    expect(calendarDates(data({ config: {} }), TODAY).some(d => d.everyMonthOn)).toBe(false);
  });

  it('paie du 27 décembre versée le 24 : passé le 24, le rendez-vous est celui de janvier (AUDIT-TIME-06)', () => {
    expect(calendarDates(data(), new Date(2026, 11, 25))[0]).toEqual({
      date: '2027-01-27',
      title: 'Jour de paie',
      view: 'pilot',
      everyMonthOn: 27,
    });
  });

  it('préavis déjà passé : le prochain dernier jour, pas un abonnement oublié (AUDIT-TIME-04)', () => {
    const subscriptions = [
      {
        id: 's',
        name: 'Assurance',
        amount: 120,
        debitAccount: '',
        frequency: 'yearly',
        anchorDate: '2026-01-10',
        active: true,
        noticeDays: 30,
      },
    ];
    expect(calendarDates(data({ subscriptions }), TODAY).find(d => d.title.startsWith('Dernier jour'))).toMatchObject({
      date: '2027-12-11',
    });
  });

  it('le lien porte le titre et le jour entier, jamais un montant', () => {
    for (const d of calendarDates(data(), TODAY))
      expect(decodeURIComponent(googleCalendarUrl(d)), d.title).not.toMatch(/€|9.?500|120/);
    const q = new URL(googleCalendarUrl({ date: '2026-12-31', title: 'Clôture & bilan', view: 'history' }))
      .searchParams;
    expect(q.get('text')).toBe('Clôture & bilan');
    expect(q.get('dates')).toBe('20261231/20270101');
    expect(q.get('details')).toBe('Ouvrir Pécule : https://pecule-app.com/?view=history');
    expect(q.get('recur')).toBeNull();
  });

  it('paie le 27, ou le 30 : le dernier jour possible des mois courts', () => {
    const rule = (everyMonthOn: number) =>
      new URL(googleCalendarUrl({ date: '2027-01-27', title: 'Jour de paie', everyMonthOn })).searchParams.get('recur');
    expect(rule(27)).toBe('RRULE:FREQ=MONTHLY;BYMONTHDAY=27');
    expect(rule(30)).toBe('RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30;BYSETPOS=-1');
  });
});
