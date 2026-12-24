// « Ajouter à Google Agenda » : un lien par rendez-vous, ouvert déjà rempli dans Google Agenda.
// Un fichier .ics ne s'importe que depuis un ordinateur (support.google.com/calendar/answer/37118) :
// inutile sur un téléphone. Le lien n'emporte que le titre et la date, jamais un montant.
import type { GlobalAppData } from '../types';
import { buildAgenda, type AgendaKind } from './agenda';
import { formatISODay, parseISODate } from './dates';
import { effectivePayday } from './finance';
import { reviewSubscriptions } from './planning';

export interface CalendarDate {
  date: string; // 'YYYY-MM-DD'
  title: string;
  view?: string;
  /** Se répète chaque mois, ce jour-là (ou le dernier du mois). */
  everyMonthOn?: number;
}
/** Les vrais rendez-vous : ni prélèvements ni versements habituels, que Pécule rappelle déjà. */
const KINDS: AgendaKind[] = ['restitution', 'review', 'fiscal', 'maturity', 'lep', 'rates'];

export const calendarDates = (data: GlobalAppData, today: Date): CalendarDate[] => {
  const { events, later } = buildAgenda(data, today);
  const iso = formatISODay(today);
  const dates: CalendarDate[] = [...events, ...later].filter(e => KINDS.includes(e.kind)).map(e => ({ date: e.date, title: e.title, view: e.view }));
  for (const r of reviewSubscriptions(data.subscriptions ?? [], 0, today)) {
    if (r.cancelBy && r.cancelBy >= iso) dates.push({ date: r.cancelBy, title: `Dernier jour pour résilier : ${r.sub.name}`, view: 'subscriptions' });
  }
  dates.sort((a, b) => a.date.localeCompare(b.date));
  const payday = data.config?.paydayDay;
  if (payday) {
    const on = (k: number) => { const d = new Date(today.getFullYear(), today.getMonth() + k, 1); return new Date(d.getFullYear(), d.getMonth(), effectivePayday(payday, d.getFullYear(), d.getMonth())); };
    const next = formatISODay(on(0)) >= iso ? on(0) : on(1);
    dates.unshift({ date: formatISODay(next), title: 'Jour de paie', view: 'pilot', everyMonthOn: payday });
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
  const q = new URLSearchParams({ action: 'TEMPLATE', text: d.title, dates: `${compact(d.date)}/${compact(end)}`, details: `Ouvrir Pécule : https://pecule-app.com/${d.view ? `?view=${d.view}` : ''}` });
  if (d.everyMonthOn) q.set('recur', monthlyRule(d.everyMonthOn));
  return `https://calendar.google.com/calendar/render?${q}`;
};
