// ================================================
// FILE: src/lib/format.ts
// Formatage des montants, identique sur tous les écrans : « 13,50 € », « 1 250 € ».
// ================================================
import { parseISODate } from './dates';
import { isRoundEuros, round2, roundTo } from './money';

const EUR_CENTS = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const EUR_ROUND = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

/**
 * Mode discret (réglage de cet appareil, hooks/useDiscreetMode) : tous les montants affichés
 * deviennent « •••• € ». Appliqué ici, au formatage, pour couvrir d'un coup les écrans, les
 * phrases générées, les graphiques et les alertes. Ces formateurs ne servent qu'à l'affichage :
 * rien de ce qui part sur Drive ou vers Gemini n'en sort, et les champs de saisie gardent
 * leurs chiffres (NumberInput a son propre format).
 */
// Espace insécable : jamais « •••• » en fin de ligne et « € » à la suivante.
export const DISCREET_AMOUNT = '•••• €';
let discreetAmounts = false;
export const setDiscreetAmounts = (on: boolean): void => {
  discreetAmounts = on;
};
export const isDiscreetAmounts = (): boolean => discreetAmounts;

/**
 * Montants en clair le temps de fabriquer un texte : une question à trancher avant d'enregistrer (« Est-ce
 * le solde que votre banque affiche ? ») n'a pas de sens avec « •••• € ». Les champs de saisie qu'elle
 * relit sont en clair eux aussi.
 */
export const withClearAmounts = <T>(build: () => T): T => {
  const before = discreetAmounts;
  discreetAmounts = false;
  try {
    return build();
  } finally {
    discreetAmounts = before;
  }
};

/** Centimes : s'il y en a, jamais, ou toujours. */
export type EurDecimals = 'auto' | 0 | 2;

/** Le signe moins, aussi large que « + » ; un trait d'union se coupe en fin de ligne. */
const MINUS = '−';

/**
 * Montant en euros, format français. La règle, pour tous les écrans :
 * - un solde de banque, un mouvement ou une saisie s'écrit au centime près ('auto') ;
 * - une synthèse, une moyenne, une projection ou un rythme s'écrit à l'euro (0) ;
 * - dans une colonne, les centimes sont partout ou nulle part (`columnDecimals`).
 * - 'auto' (défaut) : centimes affichés sur deux chiffres seulement s'il y en a
 *   (13,50 € mais 250 €) — jamais « 13,5 € » ;
 * - 2 : toujours les centimes ;
 * - 0 : arrondi à l'euro, pour les estimations et les totaux.
 */
export const formatEUR = (n: number, decimals: EurDecimals = 'auto'): string => {
  if (!Number.isFinite(n)) return '—';
  if (discreetAmounts) return DISCREET_AMOUNT;
  return `${shownSign(n, decimals) < 0 ? MINUS : ''}${unsignedEUR(Math.abs(n), decimals)}`;
};

const unsignedEUR = (n: number, decimals: EurDecimals): string => {
  // Au centime d'abord : 199 999,4999… € issu d'une somme vaut 199 999,50 €, donc 200 000 €, comme avec les centimes.
  if (decimals === 0) return EUR_ROUND.format(round2(n));
  if (decimals === 2) return EUR_CENTS.format(n);
  return isRoundEuros(n) ? EUR_ROUND.format(n) : EUR_CENTS.format(n);
};

/**
 * Sens d'un montant tel qu'il est écrit : 0,30 € arrondi à l'euro s'écrit « 0 € », ce n'est ni une hausse ni
 * une baisse. À demander avant de choisir un signe, une couleur ou un mot.
 */
export const shownSign = (n: number, decimals: EurDecimals = 'auto'): -1 | 0 | 1 => {
  const shown = decimals === 0 ? Math.round(Math.abs(round2(n))) : Math.abs(round2(n));
  return shown === 0 || Number.isNaN(shown) ? 0 : n > 0 ? 1 : -1;
};

/** Idem avec un signe explicite : « +13,50 € », « −250 € » (« +•••• € » en mode discret). */
export const formatSignedEUR = (n: number, decimals: EurDecimals = 'auto'): string =>
  `${['−', '', '+'][shownSign(n, decimals) + 1]}${formatEUR(Math.abs(n), decimals)}`;

/**
 * Arrondi à l'euro, sauf sous un euro : « il manque 0,40 € », jamais « il manque 0 € ». Pour ce qui reste
 * avant un objectif, ou une petite estimation.
 */
export const approxEUR = (n: number): string => formatEUR(n, Math.abs(n) < 1 ? 'auto' : 0);

/**
 * Décimales communes d'une colonne : les centimes partout dès qu'un montant en a, sinon nulle part. 'auto' et
 * non 0 : un montant secondaire de la même case (« attendu 12,40 € ») garde les siens au lieu d'être arrondi.
 */
export const columnDecimals = (amounts: readonly (number | null | undefined)[]): 'auto' | 2 =>
  amounts.some(n => typeof n === 'number' && Number.isFinite(n) && !isRoundEuros(n)) ? 2 : 'auto';

/**
 * Arrondi à l'euro, en texte simple (« 1 250 € », espace ordinaire avant le symbole) :
 * phrases générées par les calculs (conseils, propositions de la veille fiscale).
 */
export const plainEUR = (n: number): string => (discreetAmounts ? DISCREET_AMOUNT : `${formatNumber(n, 0)} €`);

/** Montant fixé par la loi (plafond, seuil, abattement) : public, donc lisible même en mode discret. */
export const legalEUR = (n: number): string => withClearAmounts(() => formatEUR(n));

/** Valeur éditable dans un champ texte, à la française : « 410,80 », « 250 ». */
export const toInputAmount = (n: number): string =>
  isRoundEuros(n) ? String(Math.round(n)) : round2(n).toFixed(2).replace('.', ',');

/** Majuscule en tête : « octobre 2026 » → « Octobre 2026 ». */
export const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Un format par nombre de décimales, créé à son premier emploi. */
const NUMBERS = new Map<string, Intl.NumberFormat>();
/** Nombre sans unité, à la française : « 1 250,5 ». `min` : décimales toujours écrites, même nulles. */
export const formatNumber = (n: number, max = 2, min = 0): string => {
  const key = `${min}-${max}`;
  let format = NUMBERS.get(key);
  if (!format) {
    format = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: min, maximumFractionDigits: max });
    NUMBERS.set(key, format);
  }
  // Arrondi à zéro, un nombre négatif perd son signe : « 0 », jamais « -0 ».
  const text = format.format(n);
  return /[1-9]/.test(text) ? text : text.replace('-', '');
};

/** Taux en pourcentage, à la française : « 2,5 % ». */
export const formatRate = (pct: number, digits = 2): string =>
  `${formatNumber(pct, digits).replace('-', MINUS)}\u00A0%`;

/**
 * Progression vers un seuil, en pourcentage entier : 99,6 % s'écrit 99 tant que le seuil n'est pas atteint.
 */
export const progressPct = (fraction: number): number =>
  fraction >= 1 ? 100 : Math.max(0, Math.min(99, Math.floor(roundTo(fraction * 100, 6))));

/** Fraction en pourcentage, au dixième : 0,186 → « 18,6 % ». */
export const formatFraction = (fraction: number): string => formatRate(Math.round(fraction * 1000) / 10);

/** « 2026-09 » → « septembre 2026 » ; toute autre valeur est rendue telle quelle. */
export const formatPeriod = (period: string): string => {
  if (!/^\d{4}-\d{2}$/.test(period.trim())) return period;
  return monthYear(period.trim());
};

// ---------------------------------------------------------------------------
// Dates : le seul endroit où une date devient du texte (le lint refuse les autres). On donne un jour civil
// 'AAAA-MM-JJ' ou un mois 'AAAA-MM', un instant technique ('2026-10-04T12:05:00.000Z') ou une Date ; un
// instant s'écrit à l'heure de l'appareil.
// ---------------------------------------------------------------------------
type DayLike = string | Date;

const toDate = (d: DayLike): Date => (typeof d !== 'string' ? d : d.length <= 10 ? parseISODate(d) : new Date(d));

// Créés une fois : `toLocaleDateString` en recrée un à chaque appel, sensible sur 60 points de courbe.
const LONG_MONTH = new Intl.DateTimeFormat('fr-FR', { month: 'long' });
const SHORT_MONTH = new Intl.DateTimeFormat('fr-FR', { month: 'short' });
const NARROW_MONTH = new Intl.DateTimeFormat('fr-FR', { month: 'narrow' });
const WEEKDAY = new Intl.DateTimeFormat('fr-FR', { weekday: 'long' });
const SHORT_WEEKDAY = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' });
const TIME = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const SLASH = new Intl.DateTimeFormat('fr-FR');

/** Une date illisible (fichier abîmé) se dit, au lieu de « Invalid Date » ou d'un écran en panne. */
const written = (value: DayLike, write: (d: Date) => string): string => {
  const d = toDate(value);
  return Number.isNaN(d.getTime()) ? 'date inconnue' : write(d);
};
/** « 1er », « 4 » : l'ordinal du premier du mois, comme en français courant. */
export const ordinalDay = (day: number): string => (day === 1 ? '1er' : String(day));

/** « 31/12/2026 ». */
export const slashDay = (value: DayLike): string => written(value, d => SLASH.format(d));

/** « 1er octobre », « 4 octobre », « dimanche 4 octobre ». */
export const frenchDay = (value: DayLike, withWeekday = false): string =>
  written(
    value,
    d => `${withWeekday ? `${WEEKDAY.format(d)} ` : ''}${ordinalDay(d.getDate())} ${LONG_MONTH.format(d)}`,
  );

/** « ven. 1er janv. » : une échéance dans une liste. */
export const weekdayShort = (value: DayLike): string =>
  written(value, d => `${SHORT_WEEKDAY.format(d)} ${shortDay(d)}`);

/** « 30 décembre 2026 », « 1er janvier 2027 ». */
export const longDay = (value: DayLike): string => written(value, d => `${frenchDay(d)} ${d.getFullYear()}`);

/** « 1er janv. », « 4 oct. », « 4 oct. 2026 » avec l'année. */
export const shortDay = (value: DayLike, withYear = false): string =>
  written(value, d => `${ordinalDay(d.getDate())} ${SHORT_MONTH.format(d)}${withYear ? ` ${d.getFullYear()}` : ''}`);

/** « 14:05 ». */
export const timeOf = (value: DayLike): string => written(value, d => TIME.format(d));

/** « 4 octobre à 14:05 », « dimanche 4 octobre à 14:05 ». */
export const dayAndTime = (value: DayLike, withWeekday = false): string =>
  written(value, d => `${frenchDay(d, withWeekday)} à ${timeOf(d)}`);

/** « octobre 2026 ». */
export const monthYear = (value: DayLike): string => written(value, d => `${LONG_MONTH.format(d)} ${d.getFullYear()}`);

/** « oct. 26 » : axes et colonnes étroites. */
export const shortMonthYear = (value: DayLike): string =>
  written(value, d => `${SHORT_MONTH.format(d)} ${String(d.getFullYear()).slice(-2)}`);

/** « octobre » pour 9 (janvier : 0). */
export const monthName = (month: number): string => LONG_MONTH.format(new Date(2026, month, 1));

/** « O » : une colonne par mois, sans la place d'en écrire plus. */
export const monthInitial = (value: DayLike): string => written(value, d => NARROW_MONTH.format(d));

/**
 * Élision devant une voyelle, pour les textes assemblés (mois, noms de comptes) :
 * « d'octobre », « de septembre », « l'Assurance vie », « du Livret A ». Le h n'élide pas
 * (h muet ou aspiré, on ne peut pas savoir : « de Hello bank »), ni le y (« de Yomoni »).
 */
const startsWithVowel = (word: string): boolean => /^[aeiouœæ]/i.test(word.trim().normalize('NFD'));
/** « d'avril », « de mai ». */
export const elideDe = (word: string): string => (startsWithVowel(word) ? `d'${word}` : `de ${word}`);
/** « l'Assurance vie », « le Livret A ». */
export const elideLe = (word: string): string => (startsWithVowel(word) ? `l'${word}` : `le ${word}`);
/** « Livret A », « Livret A et LDDS », « Livret A, LDDS et LEP ». */
export const listFr = (xs: string[]): string =>
  xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} et ${xs[xs.length - 1]}`;

/** « de l'Assurance vie », « du Livret A ». */
export const elideDu = (word: string): string => (startsWithVowel(word) ? `de l'${word}` : `du ${word}`);

/**
 * « 2026-11 » → « novembre » (« novembre 2027 » avec `withYear`) : mois d'épargne, mois de
 * paie. Toute autre valeur est rendue telle quelle.
 */
export const formatMonth = (key: string, withYear = false): string => {
  const month = key.trim();
  if (!/^\d{4}-\d{2}$/.test(month)) return key;
  return withYear ? monthYear(month) : LONG_MONTH.format(parseISODate(month));
};
