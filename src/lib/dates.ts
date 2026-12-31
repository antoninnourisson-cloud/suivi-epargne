/**
 * Helpers de dates partagés par les composants.
 *
 * POURQUOI ce fichier : approximer « combien de mois me reste-t-il avant cette
 * échéance ? » par le résidu de jours `(to.getDate() - from.getDate()) / 30` donne
 * un résidu fortement négatif d'une fin de mois à un début de mois (31/08 → 01/09
 * donnerait exactement 0, donc « échéance dépassée » pour demain). On calcule donc
 * sur des jours réels.
 */

import { clockDate } from './clock';

export const MS_PER_DAY = 86_400_000;

/** Nombre moyen de jours par mois sur le cycle grégorien (365,25 / 12). */
export const AVG_DAYS_PER_MONTH = 30.4375;

/**
 * Parse une chaîne 'YYYY-MM-DD' en date locale à minuit.
 * POURQUOI : `new Date('2026-08-31')` est interprété en UTC par la spec, ce qui
 * décale la date d'un jour dans les fuseaux négatifs (et fausse les
 * comparaisons avec `new Date()` qui est, lui, local).
 */
export const parseISODate = (iso: string): Date => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

/** Ramène une date au début de sa journée locale (on compare des jours, pas des instants). */
const startOfDay = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/**
 * Formate une date en 'YYYY-MM-DD' LOCAL.
 * POURQUOI : `toISOString().split('T')[0]` renvoie le jour UTC — entre minuit et ~2h du
 * matin à Paris, c'est LA VEILLE : un ajout rapide saisi à 00h30 serait daté d'hier, un
 * changement de taux historisé le mauvais jour, etc. Toute production de clé de jour
 * destinée aux données doit passer par ici.
 */
export const formatISODay = (d: Date): string => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Le 'YYYY-MM-DD' d'aujourd'hui, en heure LOCALE (voir formatISODay). */
export const localTodayISO = (): string => formatISODay(clockDate());

/**
 * Écart en jours calendaires entiers entre deux dates (négatif si `to` est passé).
 * L'arrondi absorbe les décalages d'une heure introduits par les changements
 * d'heure (été/hiver) entre les deux minuits locaux.
 */
export const daysBetween = (from: Date, to: Date): number =>
  Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / MS_PER_DAY);

/**
 * Écart en mois (fractionnaire) entre deux dates, basé sur les jours réels.
 * Négatif si `to` est antérieur à `from`, 0 si même jour.
 */
export const monthsBetween = (from: Date, to: Date): number =>
  daysBetween(from, to) / AVG_DAYS_PER_MONTH;

/**
 * Le même jour, `months` mois plus tôt ; le dernier jour d'un mois donne le dernier jour de l'autre.
 * Entre les deux tient un versement mensuel par mois, ce que 90 jours ne garantissent pas.
 */
export const monthsEarlier = (d: Date, months: number): Date => {
  const last = (month: number) => new Date(d.getFullYear(), month + 1, 0).getDate();
  const target = d.getMonth() - months;
  return new Date(d.getFullYear(), target, d.getDate() === last(d.getMonth()) ? last(target) : Math.min(d.getDate(), last(target)));
};

/** Clé de mois 'YYYY-MM' en heure LOCALE (jamais UTC : un 1er du mois à 00h30 reste dans son mois). */
export const localMonthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
