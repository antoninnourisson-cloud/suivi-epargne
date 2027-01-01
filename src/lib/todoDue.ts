// « À faire » rangé par échéance : groupes (« D'ici le 31 décembre », « En janvier », « Quand vous
// voulez »), date en clair (« dans 8 jours ») et choix de « Plus tard ». Fonctions pures.
import { daysBetween, formatISODay, parseISODate } from './dates';
import { sortAlerts, type AlertGain } from './alerts';
import { SNOOZE_DEFAULT_MS, snoozeEndMs } from './homeTodos';
import { frenchDay, formatMonth } from './format';

interface Sortable {
  tone: 'action' | 'info';
  gain?: AlertGain;
  pinned?: boolean;
  lead?: boolean;
  due?: string;
}

/** À ce nombre de jours ou moins, une tâche est urgente : « À faire » passe en tête de l'Accueil. */
export const URGENT_DAYS = 10;

const daysUntil = (due: string, today: string) => daysBetween(parseISODate(today), parseISODate(due));

/** « dans 8 jours », « demain », « prévu il y a 3 jours » ; au-delà de deux mois, la date. */
export const dueLabel = (due: string, today: string): string => {
  const n = daysUntil(due, today);
  if (n === 0) return "aujourd'hui";
  if (n === 1) return 'demain';
  if (n < 0) return n === -1 ? 'prévu hier' : `prévu il y a ${-n} jours`;
  return n <= 60 ? `dans ${n} jours` : `le ${frenchDay(parseISODate(due))}`;
};

/** Échéance passée ou à dix jours au plus. */
export const isUrgent = (item: { due?: string }, today: string): boolean =>
  !!item.due && daysUntil(item.due, today) <= URGENT_DAYS;

export interface TodoGroup<T> {
  key: string;
  title: string;
  items: T[];
}

/** Groupes non vides, du plus proche au sans date ; dans chacun, la date, puis l'ordre habituel (sortAlerts). */
export const groupTodos = <T extends Sortable>(items: T[], today: string): TodoGroup<T>[] => {
  const now = parseISODate(today);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const nextEnd = new Date(now.getFullYear(), now.getMonth() + 2, 0);
  const nextMonth = formatMonth(formatISODay(nextEnd).slice(0, 7));
  const groups: [TodoGroup<T>, TodoGroup<T>, TodoGroup<T>, TodoGroup<T>] = [
    { key: 'month', title: `D'ici le ${frenchDay(monthEnd)}`, items: [] },
    { key: 'next', title: `En ${nextMonth}`, items: [] },
    { key: 'later', title: `Après ${nextMonth}`, items: [] },
    { key: 'free', title: 'Quand vous voulez', items: [] },
  ];
  const [end1, end2] = [formatISODay(monthEnd), formatISODay(nextEnd)];
  for (const item of sortAlerts(items))
    groups[!item.due ? 3 : item.due <= end1 ? 0 : item.due <= end2 ? 1 : 2].items.push(item);
  for (const g of groups.slice(0, 3)) g.items.sort((a, b) => (a.due! < b.due! ? -1 : a.due! > b.due! ? 1 : 0)); // tri stable : à date égale, l'ordre habituel
  // La paie à répartir ouvre la liste, même devant une échéance plus ancienne.
  for (const g of groups) {
    const lead = g.items.filter(x => x.lead);
    if (lead.length === 0) continue;
    g.items = g.items.filter(x => !x.lead);
    groups[0].items.unshift(...lead);
  }
  return groups.filter(g => g.items.length > 0);
};

export interface SnoozeChoice {
  label: string;
  until: number;
}

/**
 * Choix de « Plus tard » : demain, la semaine prochaine, le mois prochain, et la date de retour
 * propre à la tâche s'il y en a une. Un report qui ferait dépasser l'échéance n'est pas proposé ;
 * « Demain » l'est toujours.
 */
export const snoozeChoices = (item: { due?: string; snoozeUntil?: string }, nowMs: number): SnoozeChoice[] => {
  const now = new Date(nowMs);
  const own = item.snoozeUntil ? snoozeEndMs(item.snoozeUntil, nowMs) : undefined;
  const choices: SnoozeChoice[] = [
    { label: 'Demain', until: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() },
    { label: 'La semaine prochaine', until: nowMs + SNOOZE_DEFAULT_MS },
    { label: 'Le mois prochain', until: new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime() },
  ];
  if (own !== undefined && own !== nowMs + SNOOZE_DEFAULT_MS)
    choices.push({ label: `Le ${frenchDay(new Date(own))}`, until: own });
  const last = item.due ? parseISODate(item.due).getTime() : Infinity;
  return choices.filter((c, i) => i === 0 || c.until <= last).sort((a, b) => a.until - b.until);
};
