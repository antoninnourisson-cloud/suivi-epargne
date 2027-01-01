// Montants en centimes entiers. Le fichier de données garde des euros à deux décimales : on convertit à
// l'entrée d'un calcul (`toCents`) et à sa sortie (`fromCents`), nulle part ailleurs.
// `Cents` n'est pas un `number` pour le compilateur : ajouter des euros à des centimes, enregistrer des
// centimes à la place d'euros ou les afficher tels quels ne compile pas. On compare deux montants entre
// eux, ou à `ZERO` ; jamais `if (montant)` : le compilateur le croit toujours vrai, zéro serait faux.
import type { AccountMovement } from '../types';
import { round2 } from './money';

declare const unit: unique symbol;
export interface Cents {
  readonly [unit]: 'centimes';
}

/** Entier, ou un nombre illisible (NaN, infini) laissé tel quel : c'est à la commande de le refuser. */
const isWhole = (n: number | Cents): n is Cents => Number.isSafeInteger(n) || !Number.isFinite(n);

const whole = (n: number | Cents): Cents => {
  if (!isWhole(n)) throw new RangeError(`Montant en centimes non entier : ${n}`);
  return n;
};

const raw = (c: number | Cents): number => {
  if (typeof c !== 'number') throw new TypeError('Montant en centimes attendu');
  return c;
};

export const ZERO: Cents = whole(0);

/** Euros → centimes, au plus proche (la règle de `round2`). */
export const toCents = (euros: number): Cents => whole(Math.round(round2(euros) * 100));

/** Centimes → euros à deux décimales. Jamais de « −0 ». */
export const fromCents = (c: Cents): number => (raw(c) === 0 ? 0 : raw(c) / 100);

export const isReadable = (c: Cents): boolean => Number.isFinite(raw(c));

export const plus = (...amounts: Cents[]): Cents => whole(amounts.reduce((sum, c) => sum + raw(c), 0));
export const minus = (from: Cents, ...amounts: Cents[]): Cents =>
  whole(amounts.reduce((left, c) => left - raw(c), raw(from)));
export const opposite = (c: Cents): Cents => minus(ZERO, c);
export const smallest = (...amounts: Cents[]): Cents => whole(Math.min(...amounts.map(raw)));
export const largest = (...amounts: Cents[]): Cents => whole(Math.max(...amounts.map(raw)));
/** Le montant, ou zéro s'il est négatif. */
export const atLeastZero = (c: Cents): Cents => largest(ZERO, c);
/** Le montant sans son signe. */
export const size = (c: Cents): Cents => whole(Math.abs(raw(c)));

/** Montant signé d'un mouvement : positif pour une entrée, négatif pour une sortie. */
export const signedCents = (m: Pick<AccountMovement, 'type' | 'amount'>): Cents =>
  m.type === 'IN' ? toCents(m.amount) : opposite(toCents(m.amount));

/** `amount` × `factor` ÷ `divisor`, au centime le plus proche : un taux, un nombre de mois. */
export const scaled = (amount: Cents, factor: number, divisor = 1): Cents =>
  toCents((raw(amount) * factor) / divisor / 100);

/** Mille milliards d'euros, en centimes : au-delà, une proportion ne dit plus rien d'un compte. */
const MAX_PROPORTION = 1e14;

/**
 * `amount` × `part` ÷ `total`, au centime le plus proche : ce qu'un retrait emporte des versements, par exemple.
 * `undefined` : pas de réponse, le total est nul ou négatif, ou si petit (un centime resté sur un compte
 * presque vidé) que le résultat dépasserait mille milliards d'euros, puis ce qu'un nombre garde exactement.
 */
export const proportion = (amount: Cents, part: Cents, total: Cents): Cents | undefined => {
  if (!(raw(total) > 0)) return undefined; // illisible compris
  const exact = (raw(amount) * raw(part)) / raw(total);
  return Math.abs(exact) > MAX_PROPORTION ? undefined : toCents(exact / 100);
};

/**
 * Répartit `total` selon des poids, au centime : les parts totalisent exactement `total`. Chaque part est
 * coupée au centime inférieur, puis les centimes restants vont un par un aux parts les plus entamées par
 * cette coupe (à égalité, la plus grosse, puis la première) : 100 € en trois tiers = 33,34 + 33,33 + 33,33.
 * Aucune part ne s'écarte d'un centime de sa valeur exacte, ni ne change de signe.
 * Un poids négatif compte pour zéro ; sans aucun poids, rien n'est réparti (que des zéros).
 */
export const shareOut = (total: Cents, weights: readonly number[]): Cents[] => {
  const clean = weights.map(w => Math.max(0, w));
  const sum = clean.reduce((t, w) => t + w, 0);
  if (!(sum > 0)) return clean.map(() => ZERO);
  const amount = raw(size(total));
  const shares = clean.map((weight, index) => {
    const exact = (amount * weight) / sum;
    const cents = Math.floor(exact);
    // Au millionième : deux tiers égaux ne se départagent pas sur le bruit du calcul binaire.
    return { index, weight, cents, lost: Math.round((exact - cents) * 1e6) };
  });
  const left = amount - shares.reduce((t, s) => t + s.cents, 0);
  [...shares]
    .sort((a, b) => b.lost - a.lost || b.weight - a.weight || a.index - b.index)
    .slice(0, left)
    .forEach(s => (s.cents += 1));
  return shares.map(s => (raw(total) < 0 ? opposite(whole(s.cents)) : whole(s.cents)));
};
