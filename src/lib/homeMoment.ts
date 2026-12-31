// L'Accueil selon le moment du mois : la phrase sous le grand chiffre, l'ordre des blocs et
// « l'essentiel en dix secondes » de la première ouverture du jour. Fonctions pures.
import { formatEUR, formatSignedEUR, frenchDay } from './format';
import { parseISODate } from './dates';
import { dueLabel, isUrgent } from './todoDue';
import type { PayPeriodSavings, SavingsGauge } from './home';

const days = (n: number) => `${n} jour${n > 1 ? 's' : ''}`;

/** Paie attendue arrivée (ou passée) et pas encore notée. */
export const isPayPending = (period: Pick<PayPeriodSavings, 'byPay' | 'declared' | 'start'>, today: string): boolean =>
  period.byPay && !period.declared && period.start <= today;

/** Une phrase : la paie à répartir, sinon où en est l'objectif du mois. `undefined` : rien d'utile à dire. */
export const homeMoment = (
  period: Pick<PayPeriodSavings, 'byPay' | 'declared' | 'start' | 'saved'>,
  gauge: Pick<SavingsGauge, 'hasPlan' | 'plan' | 'done' | 'daysLeft' | 'until'>,
  today: string,
): string | undefined => {
  if (isPayPending(period, today)) {
    return period.start === today
      ? 'Jour de paie : 2 minutes pour la répartir.'
      : `Paie du ${frenchDay(parseISODate(period.start))} : 2 minutes pour la répartir.`;
  }
  if (!gauge.hasPlan || gauge.plan <= 0) return undefined;
  if (gauge.done) return 'Objectif du mois atteint.';
  const pct = Math.floor((Math.max(0, period.saved) / gauge.plan) * 100);
  return `${pct} % de l'objectif du mois, ${days(gauge.daysLeft)} avant ${gauge.until}.`;
};

export type HomeBlock = 'month' | 'todo' | 'ask' | 'routine' | 'review' | 'rest';

/**
 * Ordre des blocs sous le grand chiffre. La paie à répartir d'abord, puis « À faire » dès
 * qu'une échéance est à dix jours ou moins ; sinon l'ordre habituel.
 */
export const homeOrder = ({ payPending, urgent }: { payPending: boolean; urgent: boolean }): HomeBlock[] => [
  ...(payPending ? ['month' as const] : []),
  ...(urgent ? ['todo' as const] : []),
  'ask',
  'routine',
  'review',
  ...(urgent ? [] : ['todo' as const]),
  ...(payPending ? [] : ['month' as const]),
  'rest',
];

/** « 14 620 € à vous, +85 € cette semaine. Rien à faire aujourd'hui. » */
export const dailyBrief = ({
  savings,
  weekDelta,
  todos,
  today,
}: {
  savings: number;
  weekDelta: number;
  todos: { due?: string }[];
  today: string;
}): string => {
  const money = `${formatEUR(savings, 0)} à vous${Math.abs(weekDelta) >= 0.5 ? `, ${formatSignedEUR(weekDelta, 0)} cette semaine` : ''}.`;
  const urgent = todos
    .filter(t => isUrgent(t, today))
    .map(t => t.due!)
    .sort();
  const now = urgent.filter(d => d <= today).length;
  const [soonest] = urgent;
  const next =
    now > 0
      ? `${now} chose${now > 1 ? 's' : ''} à faire aujourd'hui.`
      : soonest !== undefined
        ? `Rien à faire aujourd'hui, prochaine échéance ${dueLabel(soonest, today)}.`
        : "Rien à faire aujourd'hui.";
  return `${money} ${next}`;
};
