// « Ajouter à Google Agenda » : un lien par rendez-vous, ouvert déjà rempli dans Google Agenda.
// Un fichier .ics ne s'importe que depuis un ordinateur (support.google.com/calendar/answer/37118) :
// inutile sur un téléphone. Le lien n'emporte que le titre et la date, jamais un montant.
import type { GlobalAppData } from '../types';
import { buildAgenda, type AgendaKind } from './agenda';
import { formatISODay, localMonthKey, parseISODate, shiftMonth } from './dates';
import { expectedPayDate, usualPayDate, validPayday } from './payCalendar';
import { reviewSubscriptions } from './subscriptionReview';

export interface CalendarDate {
  date: string; // 'YYYY-MM-DD'
  title: string;
  view?: string;
  /** Se répète chaque mois, ce jour-là (ou le dernier du mois). */
  everyMonthOn?: number;
  /** Prochaine fois, avancée par un week-end ou un jour férié. */
  nextOn?: string;
}
/** Les vrais rendez-vous : ni prélèvements ni versements habituels, que Pécule rappelle déjà. */
const KINDS: AgendaKind[] = ['restitution', 'review', 'fiscal', 'maturity', 'lep', 'rates'];

export const calendarDates = (data: GlobalAppData, today: Date): CalendarDate[] => {
  const { events, later } = buildAgenda(data, today);
  const iso = formatISODay(today);
  const dates: CalendarDate[] = [...events, ...later]
    .filter(e => KINDS.includes(e.kind))
    .map(e => ({ date: e.date, title: e.title, view: e.view }));
  for (const r of reviewSubscriptions(data.subscriptions ?? [], 0, today)) {
    if (r.cancel)
      dates.push({ date: r.cancel.by, title: `Dernier jour pour résilier : ${r.sub.name}`, view: 'subscriptions' });
  }
  dates.sort((a, b) => a.date.localeCompare(b.date));
  const payday = validPayday(data.config?.paydayDay);
  if (payday) {
    // Un 27 dimanche est payé le 24 : passé le 24, le prochain jour de paie est celui du mois suivant.
    const thisMonth = localMonthKey(today);
    const month = expectedPayDate(payday, thisMonth) >= iso ? thisMonth : shiftMonth(thisMonth, 1);
    const usual = usualPayDate(payday, month),
      next = expectedPayDate(payday, month);
    dates.unshift({
      date: usual,
      title: 'Jour de paie',
      view: 'pilot',
      everyMonthOn: payday,
      ...(next !== usual ? { nextOn: next } : {}),
    });
  }
  return dates;
};

const compact = (iso: string) => iso.replaceAll('-', '');
/** Le 30 : aussi le 28 ou le 29 des mois plus courts (dernier jour possible de chaque mois). */
const monthlyRule = (day: number) =>
  `RRULE:FREQ=MONTHLY;BYMONTHDAY=${day <= 28 ? day : `${Array.from({ length: day - 27 }, (_, i) => 28 + i).join(',')};BYSETPOS=-1`}`;

export const googleCalendarUrl = (d: CalendarDate): string => {
  const start = parseISODate(d.date);
  const end = formatISODay(new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1));
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: d.title,
    dates: `${compact(d.date)}/${compact(end)}`,
    details: `Ouvrir Pécule : https://pecule-app.com/${d.view ? `?view=${d.view}` : ''}`,
  });
  if (d.everyMonthOn) q.set('recur', monthlyRule(d.everyMonthOn));
  return `https://calendar.google.com/calendar/render?${q}`;
};
