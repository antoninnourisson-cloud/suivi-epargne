// Les deux parts d'un compte : la vôtre et celle de vos parents. Le total est ce que la banque
// affiche ; il vaut toujours la somme des deux. La part des parents n'est JAMAIS déduite d'une
// autre saisie : elle ne change que par son propre champ (fiche d'un compte, Actualiser).
import { fromCents, minus, plus, toCents } from './cents';

/** Votre part, déduite du total de la banque (négative si le total est inférieur à la part des parents : à refuser). */
export const ownShare = (total: number, parental: number): number =>
  fromCents(minus(toCents(total), toCents(parental)));

/** Total affiché par la banque. */
export const bankTotal = (a: { ownedAmount: number; parentalCapital: number }): number =>
  fromCents(plus(toCents(a.ownedAmount), toCents(a.parentalCapital)));
