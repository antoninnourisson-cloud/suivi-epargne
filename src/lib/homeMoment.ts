// L'Accueil selon le moment du mois : la paie qui attend, et « l'essentiel en dix secondes » de la
// première ouverture du jour. Fonctions pures.
import { formatEUR, formatSignedEUR } from './format';
import { dueLabel, isUrgent } from './todoDue';
import type { PayPeriodSavings } from './home';

/** Paie attendue arrivée (ou passée) et pas encore notée. */
export const isPayPending = (period: Pick<PayPeriodSavings, 'byPay' | 'declared' | 'start'>, today: string): boolean =>
  period.byPay && !period.declared && period.start <= today;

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
