// Petits outils pour les montants : arrondi au centime, sens d'un mouvement, tolérance.
// Un seul endroit plutôt qu'une vingtaine de copies de `Math.round(x * 100) / 100`.
import type { AccountMovement } from '../types';

/** Jusqu'ici, 15 chiffres significatifs gardent au moins deux décimales de l'unité. */
const SURE = 1e12;

/**
 * Arrondi à `decimals` décimales, au plus proche, les demi-unités s'éloignant de zéro (comme à la
 * main) : au centime, 1,005 → 1,01 et −1,005 → −1,01.
 * `Math.round(n * 100) / 100` se trompe sur les demi-centimes, que le binaire ne sait pas
 * représenter exactement (1,005 × 100 = 100,49999… → 1,00), et n'est pas symétrique
 * (Math.round(−100,5) = −100). Le produit est donc ramené à 15 chiffres significatifs
 * (la précision d'un double) avant l'arrondi, ce qui efface ce bruit sans changer les autres
 * nombres. Jamais de « −0 » (affiché « −0,00 € »).
 * Ce passage par un texte ne sert qu'aux alentours d'une demi-unité : ailleurs, le bruit effacé (moins
 * d'un centième d'unité sous `SURE`) ne change pas l'arrondi. L'app arrondit des dizaines de milliers
 * de montants par écran, presque tous déjà au centime.
 */
export const roundTo = (n: number, decimals: number): number => {
  if (!Number.isFinite(n)) return n;
  const factor = 10 ** decimals;
  const exact = Math.abs(n) * factor;
  const nearest = Math.round(exact);
  const clear = exact < SURE && Math.abs(exact - nearest) < 0.25;
  const units = clear ? nearest : Math.round(Number(exact.toPrecision(15)));
  return units === 0 ? 0 : (Math.sign(n) * units) / factor;
};

/** Arrondi au centime (roundTo). */
export const round2 = (n: number): number => roundTo(n, 2);

/** Montant sans centimes, à l'arrondi près : 250 ou 250,001, pas 250,5. */
export const isRoundEuros = (n: number): boolean => Number.isInteger(round2(n));

/** Somme de montants en euros, faite en centimes entiers : exacte, quel que soit leur nombre. */
export const sumEuros = (amounts: readonly number[]): number =>
  amounts.reduce((cents, n) => cents + Math.round(round2(n) * 100), 0) / 100;

/** Écart sous lequel deux montants sont considérés égaux (un demi-centime). */
export const EPS = 0.005;

/** Montant signé d'un mouvement : positif pour une entrée, négatif pour une sortie. */
export const signedAmount = (m: Pick<AccountMovement, 'type' | 'amount'>) => (m.type === 'IN' ? m.amount : -m.amount);
