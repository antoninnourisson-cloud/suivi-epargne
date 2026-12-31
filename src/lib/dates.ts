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
  const [y = NaN, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

/**
 * Texte de la forme AAAA-MM-JJ, sans regarder si ce jour existe. Pour relire ce qui est déjà dans le fichier :
 * une date mal tapée ne doit pas faire disparaître une paie. Une saisie se contrôle avec `isISODay`.
 */
export const isDayShaped = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Nombre de jours du mois `m` (1 à 12). Sans objet Date : relire un fichier contrôle des milliers de jours. */
const daysInMonth = (y: number, m: number): number => {
  if (m === 2) return y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 29 : 28;
  return m === 4 || m === 6 || m === 9 || m === 11 ? 30 : 31;
};

const existsBetween =
  (firstYear: number, lastYear: number) =>
  (v: unknown): v is string => {
    if (!isDayShaped(v)) return false;
    const y = Number(v.slice(0, 4)),
      m = Number(v.slice(5, 7)),
      d = Number(v.slice(8));
    if (y < firstYear || y > lastYear || m < 1 || m > 12 || d < 1) return false;
    return d <= daysInMonth(y, m);
  };
/** Jour AAAA-MM-JJ qui existe au calendrier (années 2000 à 2100). */
export const isISODay = existsBetween(2000, 2100);
/** Le même, pour ce qui peut être bien plus ancien : l'ouverture d'un compte, un ancien taux. */
export const isOldISODay = existsBetween(1900, 2100);
/** Le même, sans limite d'années : relire une date déjà enregistrée sans rien écarter d'autre qu'un jour impossible. */
export const isRealDay = existsBetween(100, 9999);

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

let parisParts: Intl.DateTimeFormat | undefined;
/**
 * Jour civil 'YYYY-MM-DD' à Paris d'un instant technique (enregistrement, synchronisation) : l'app et
 * le serveur, dont l'horloge est en temps universel, donnent ainsi le même. `undefined` : instant illisible.
 */
export const parisDayOf = (instant: string | Date): string | undefined => {
  const d = new Date(instant);
  if (Number.isNaN(d.getTime())) return undefined;
  parisParts ??= new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = parisParts.formatToParts(d);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
};

/** Jour en temps universel : seulement pour ranger des clés techniques (quotas, sauvegardes), jamais une date affichée. */
// eslint-disable-next-line no-restricted-syntax -- la seule coupe d'un instant universel permise
export const utcDayKey = (d: Date): string => d.toISOString().slice(0, 10);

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
 * Le même jour, `months` mois plus tôt ; le dernier jour d'un mois donne le dernier jour de l'autre.
 * Entre les deux tient un versement mensuel par mois, ce que 90 jours ne garantissent pas.
 */
export const monthsEarlier = (d: Date, months: number): Date => {
  const last = (month: number) => new Date(d.getFullYear(), month + 1, 0).getDate();
  const target = d.getMonth() - months;
  return new Date(
    d.getFullYear(),
    target,
    d.getDate() === last(d.getMonth()) ? last(target) : Math.min(d.getDate(), last(target)),
  );
};

/** Clé de mois 'YYYY-MM' en heure LOCALE (jamais UTC : un 1er du mois à 00h30 reste dans son mois). */
export const localMonthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/** Mois `key` décalé de `delta` mois ('2026-12', +1 → '2027-01'). */
export const shiftMonth = (key: string, delta: number): string => {
  const d = parseISODate(key);
  return localMonthKey(new Date(d.getFullYear(), d.getMonth() + delta, 1));
};

/** Jour civil décalé de `days` jours, changements d'heure compris. */
export const addDays = (iso: string, days: number): string => {
  const d = parseISODate(iso);
  return formatISODay(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days));
};
