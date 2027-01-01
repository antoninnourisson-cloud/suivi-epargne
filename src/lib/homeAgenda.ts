// Prélèvements à venir et « Bientôt », les prochaines échéances de l'Accueil.
// (Extrait de home.ts, code déplacé tel quel ; home.ts le ré-exporte.)
import { type Subscription } from '../types';
import type { AgendaEvent } from './agenda';
import { isSubscriptionRunning, nextSubscriptionDate } from './finance';
import { daysBetween, formatISODay } from './dates';
import { sumEuros } from './money';

export interface UpcomingDebit {
  s: Subscription;
  date: Date;
  inDays: number;
}

/** Prélèvements actifs des `days` prochains jours (aujourd'hui compris), du plus proche au plus lointain. */
export const upcomingDebits = (subscriptions: Subscription[], now: Date, days = 7): UpcomingDebit[] => {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return subscriptions
    .filter(s => isSubscriptionRunning(s, today))
    .flatMap(s => {
      const date = nextSubscriptionDate(s, today);
      return date ? [{ s, date, inDays: daysBetween(today, date) }] : [];
    })
    .filter(x => x.inDays <= days)
    .sort((a, b) => a.date.getTime() - b.date.getTime());
};

/** Total de ces prélèvements, au centime. */
export const debitsTotal = (debits: readonly UpcomingDebit[]): number => sumEuros(debits.map(d => d.s.amount));

/**
 * « Bientôt » de l'Accueil : les `count` premiers événements de l'agenda, sans
 * les prélèvements déjà listés dans « Prélèvements des 7 prochains jours » (même abonnement,
 * même jour), ni la paie quand une autre carte l'annonce déjà (`withoutPay`), ni un retrait prévu
 * pour aujourd'hui (`todayISO`) : « À faire » propose de l'enregistrer. Une échéance
 * n'apparaît qu'une fois sur l'écran.
 */
export const homeAgenda = (
  events: AgendaEvent[],
  debits: UpcomingDebit[],
  { count = 3, withoutPay = false, todayISO }: { count?: number; withoutPay?: boolean; todayISO?: string } = {},
): AgendaEvent[] => {
  const listed = new Set(debits.map(d => `${d.s.name}|${formatISODay(d.date)}`));
  return events
    .filter(e => !(e.kind === 'subscription' && listed.has(`${e.title}|${e.date}`)))
    .filter(e => !(withoutPay && e.kind === 'payday'))
    .filter(e => !(e.kind === 'withdrawal' && e.date === todayISO))
    .slice(0, count);
};
