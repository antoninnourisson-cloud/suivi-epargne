// Ce que les champs de la clôture affichent : textes, seuils d'affichage et lecture d'un montant tapé.
import { formatEUR } from '../../../lib/format';
import { parseFrenchNumber } from '../../../lib/numbers';
import type { ClosingSheetModel, ClosingValueLine } from '../../../lib/yearClosingSheet';

export const eur0 = (n: number) => formatEUR(n, 0);
export const eur2 = (n: number) => formatEUR(n, 2);
export const rateText = (n: number) => String(n).replace('.', ',');

/**
 * Lecture du texte d'un champ de montant : `current`, la valeur montrée ; `unreadable`, le texte tapé
 * qu'on ne sait pas lire (un montant tapé négatif en est un).
 */
export const moneyFieldValue = (text: string, typed: boolean): { current: number; unreadable: string | undefined } => {
  const parsed = parseFrenchNumber(text);
  const readable = parsed !== null && (parsed >= 0 || !typed);
  const current = readable ? parsed : Number.NaN;
  return { current, unreadable: readable || text.trim() === '' ? undefined : text };
};

/** Aide sous un solde proposé par Pécule, quand il tombe en négatif. */
export const proposedSupporting = (typed: string | undefined, proposed: number): string | undefined =>
  typed === undefined && proposed < 0
    ? "D'après Pécule, le compte serait en négatif : un versement n'a sans doute pas été noté. Tapez le montant de votre relevé."
    : undefined;

export const keepsToday = (day: string) => `Solde relu à la banque le ${day} : celui d'aujourd'hui ne changera pas.`;

/** Des retraits à montrer à part : au moins un centime. */
export const hasWithdrawals = (line: ClosingValueLine) => (line.withdrawalsOfYear ?? 0) >= 0.005;

/** Les intérêts du capital des parents se disent à partir d'un euro. */
export const showsParentalInterest = (parentalInterest: number) => parentalInterest >= 1;

/** « Garder cet objectif » : seulement sans objectif enregistré, et avec une proposition d'au moins un euro. */
export const offersSuggestedGoal = ({ current, suggested }: ClosingSheetModel['goal']) =>
  current === undefined && suggested >= 1;

/** D'où vient l'objectif proposé, ou comment retirer celui qui est enregistré. */
export const goalSupporting = (goal: ClosingSheetModel['goal'], year: number): string => {
  const { current, saved, monthly, loan, suggested } = goal;
  return current === undefined
    ? `${
        monthly !== undefined
          ? `Proposé d'après le rythme prévu par votre plan : ${eur0(monthly)} par mois,${loan ? ` moins ${eur0(loan)} de prêt étudiant,` : ''} soit ${eur0(suggested)} sur l'année. `
          : "Proposé d'après ce que vous avez mis de côté. "
      }En ${year} : ${eur0(saved)} mis de côté. Une fois enregistré, il s'affiche sur l'Accueil.`
    : `En ${year} : ${eur0(saved)} mis de côté. Saisissez 0 pour retirer l'objectif.`;
};
